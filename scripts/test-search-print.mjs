import {execPDF} from './pdf-tools.mjs';
import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {verifyWordingSearch} from '../.github/reader-qa/wording-transition.mjs';
import {existsSync, mkdirSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const base = process.env.PRINT_TEST_BASE_URL || 'http://127.0.0.1:8766';
const output = process.env.PRINT_TEST_OUTPUT || '/tmp/hap-search-print';
mkdirSync(output, {recursive: true});
const server = process.env.PRINT_TEST_BASE_URL ? null : spawn('python3', ['-m', 'http.server', '8766', '--bind', '127.0.0.1'], {cwd: root, stdio: 'ignore'});
let browser;
try {
  for (let attempt = 0; attempt < 40; attempt++) {
    try { assert((await fetch(base + '/search.html')).ok); break; }
    catch (error) { if (attempt === 39) throw error; await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  const executablePath = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  browser = await chromium.launch({headless: true, ...(executablePath ? {executablePath} : {})});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
  // Substitute the OS dialog only; exercise the real button and beforeprint handler.
  async function clickPrint() {
    await page.evaluate(() => { window.print = () => { window.dispatchEvent(new Event('beforeprint')); }; });
    await page.getByRole('button', {name: 'Print search results', exact: true}).click();
    await page.emulateMedia({media: 'print'});
  }
  async function finishPrint() {
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await page.emulateMedia({media: 'screen'});
    assert.equal(await page.locator('#search-print-output').count(), 0);
    assert(!await page.locator('body').evaluate(el => el.classList.contains('printing-search-results')));
  }
  async function savePDF(name) {
    const path = `${output}/${name}.pdf`;
    await page.pdf({path, format: 'Letter', printBackground: false, tagged: true});
    // The print engine fires afterprint when PDF rendering completes.
    return execPDF('pdftotext', [path, '-'], {encoding: 'utf8'}).replace(/\s+/g, ' ');
  }

  const site = 'https://housingaccountabilityproject.org';
  const correction = '/research-updates.html#cdbg-review-2026-11-06';
  const finding = '/findings.html#f-007';
  const oldHeading = 'Why Two CDBG Reporting Differences Appear';
  const historyLabel = oldHeading+' — Earlier Wording, Superseded November 6, 2026';
  const historyLink = site+finding+':~:text='+encodeURIComponent(oldHeading);
  const caper = 'https://www.tucsonaz.gov/files/sharedassets/public/v/1/hcd/documents/reports/caper/2024-consolidated-annual-performance-and-evaluation-report-caper.pdf';
  const citations = [site + correction, caper + '#page=13', caper + '#page=149',
    'https://www.whitehouse.gov/wp-content/uploads/2025/05/Part-4-Department-of-Housing-and-Urban-Development-HUD.pdf#page=61',
    site + '/evidence.html#q-007', site + finding, historyLink];
  const indexedCaution = 'The original section separates historical wording from later corrections.';
  const caution = 'Original section distinguishes historical wording from later corrections.';
  const report = '/reports/tucson-housing-funding-outcomes-2026.html#expenditure-comparison-requiring-explanation';
  const raw = readFileSync(new URL('../assets/unified-search-data.js', import.meta.url));
  const passage = bytes => JSON.parse(bytes.toString().split('window.HAP_PUBLIC_PASSAGES=')[1].split(';\n')[0])
    .cards.find(r => r.key === 'tucson:passage:' + report.slice(1));
  assert(passage(verifyWordingSearch(raw)).limit.includes(indexedCaution));
  // Verify the unchanged search text independently of the exact display limits below.
  const passages = JSON.parse(raw.toString().split('window.HAP_PUBLIC_PASSAGES=')[1].split(';\n')[0]).cards;
  for (const path of [finding, '/evidence.html#methods']) {
    const key = 'tucson:passage:' + path.slice(1);
    assert.deepEqual(passages.filter(r => r.key === key).map(r => r.limit), [indexedCaution], key);
  }
  const currentReport = passage(raw);
  assert.equal(currentReport.limit, 'Dated overview. See cited records for original reporting periods. Original section separates historical wording from later corrections.');
  const reportLimit = 'Dated overview. See cited records for reporting periods. Original section separates historical wording from later corrections.';
  const reportFacts = [reportLimit, currentReport.desc, currentReport.period, currentReport.stage];
  const qualification = 'The earlier comparison was withdrawn. The difference does not establish missing funds.';
  const sheet = page.locator('#print-sheet');
  const printed = sheet.locator('article');
  const results = page.locator('#groups article');
  const query = page.getByLabel('Search by keyword, amount, address, or ID', {exact: true});
  const count = async () => Number((await page.locator('#count').innerText()).match(/^(\d+) of /)[1]);
  const printEvent = type => page.evaluate(type => window.dispatchEvent(new Event(type)), type);
  async function closePreview() {
    await page.locator('#close-print').press('Enter');
    assert(await sheet.isHidden());
    assert.equal(await printed.count(), 0);
    assert(!await page.locator('body').evaluate(el => el.classList.contains('printing-preview')));
  }
  async function checkFinding(record) {
    assert.equal(await record.count(), 1);
    const text = await record.innerText();
    for (const fact of ['F-007', 'formula CDBG · PY2024', qualification, caution]) assert(text.includes(fact), fact);
    const links = await record.locator('a[href]').evaluateAll(nodes=>nodes.map(a=>a.href));
    for (const target of citations) assert(links.includes(target),target);
    assert.equal(await record.getByRole('link',{name:historyLabel,exact:true}).getAttribute('href'),historyLink);
  }

  await page.goto(base + '/search.html');
  await page.locator('#region').selectOption('Tucson & Pima County');
  const initial = await count();
  await query.fill('CDBG');
  await page.getByRole('button', {name: 'Search', exact: true}).click();
  const expected = await count();
  assert(expected > 20 && expected < initial);
  assert.equal(await results.count(), 6);
  const statusBefore = await page.locator('#count').innerText();
  await page.locator('#print-full').click();
  assert.equal(await printed.count(), expected);
  assert.equal(await results.count(), 6);
  assert(await page.getByRole('button', {name: 'Return to results'}).isVisible());
  await closePreview();
  assert.equal(await results.count(), 6);

  // Unified Search applies edits immediately. An edit without Enter must update
  // both the print content and the optional query label, never mix two queries.
  await query.fill('no-match-938476');
  assert.equal(await count(), 0);
  for (const mode of ['compact','full']) assert(await page.locator('#print-'+mode).isDisabled());
  await printEvent('beforeprint');
  assert.equal(await printed.count(), 0);
  await printEvent('afterprint');
  await query.fill('F-007');
  await page.locator('#include-search-terms').check();
  await page.locator('#print-compact').press('Enter');
  assert.equal(await printed.count(), 1);
  assert((await sheet.innerText()).includes('Search: “F-007”'));
  assert(!(await sheet.innerText()).includes('Search: “CDBG”'));
  await checkFinding(printed);
  await closePreview();
  await page.locator('#include-search-terms').uncheck();
  await query.fill('CDBG');
  await page.locator('#print-full').press('Enter');
  await page.evaluate(() => { window.print = () => window.dispatchEvent(new Event('beforeprint')); });
  await page.locator('#print-now').press('Enter');
  await page.emulateMedia({media:'print'});
  assert.equal(await printed.count(), expected);
  assert((await sheet.textContent()).includes('Search terms are omitted.'));
  assert(!(await sheet.textContent()).includes('Search: “CDBG”'));
  for (const target of [finding, '/evidence.html#methods', report]) {
    const historical = sheet.locator('article[data-record-key="tucson:passage:'+target.slice(1)+'"]');
    assert.equal(await historical.count(), 1, target);
    const text = await historical.innerText();
    for (const fact of target === report ? reportFacts : [caution]) assert(text.includes(fact), target+' '+fact);
    if (target === report) assert(await historical.locator('a[href]').evaluateAll((a,url)=>a.some(x=>x.href===url),site+report));
  }
  assert(await page.locator('#search').isHidden());
  assert.equal(await results.count(), 6);
  const tucsonPDF = await savePDF('tucson-search-results');
  assert(tucsonPDF.includes(expected+' matching records · '+expected+' printed · Tucson & Pima County'));
  for (const fact of [...reportFacts, caution, qualification, historyLabel, 'Record ID: F-007', 'Search terms are omitted.']) assert(tucsonPDF.includes(fact),fact);
  assert(!tucsonPDF.includes('Search: “CDBG”'));
  const urls = execPDF('pdfinfo',['-url',output+'/tucson-search-results.pdf'],{encoding:'utf8'});
  for (const target of [...citations,site+report]) assert(urls.includes(target),target);
  assert(!urls.includes(base) && !tucsonPDF.includes(base),'Print uses public references');
  await page.emulateMedia({media:'screen'});
  await closePreview();
  assert.equal(await page.locator('#count').innerText(), statusBefore);
  assert.equal(await results.count(), 6);
  await page.locator('#next').click();
  assert.match(await page.locator('#page-count').innerText(),/^Page 2/);
  assert.equal(await results.count(),6);
  await page.locator('#clear').click();
  assert.equal(await query.inputValue(),'');
  assert.equal(await count(),initial);
  assert.match(await page.locator('#page-count').innerText(),/^Page 1/);
  // A cleared query browses the full region, so direct print must drop CDBG's subset.
  await printEvent('beforeprint');
  assert.equal(await printed.count(),initial);
  await printEvent('afterprint');
  assert.equal(await printed.count(),0);
  await page.locator('#type').selectOption('Findings');
  const categoryMatches = await count();
  assert(categoryMatches>6 && categoryMatches<initial);
  await page.locator('#print-full').click();
  assert.equal(await printed.count(), categoryMatches);
  assert((await sheet.innerText()).includes('Filters: Findings'));
  await closePreview();
  console.log('PASS Tucson',expected,'CDBG matches, PDF citations and cautions, query integrity and pagination.');

  await page.goto(base + '/phoenix/records.html');
  await page.getByRole('button', {name: 'Funding', exact: true}).click();
  await page.locator('#record-kind').selectOption('expenditure', {force:true});
  const sourceDetails = page.locator('#PHX-CFP-WEB-004 details').first();
  assert.equal(await sourceDetails.getAttribute('open'), null);
  await clickPrint();
  assert.equal(await page.locator('#search-print-output > article').count(), 1);
  assert.equal(await page.locator('#search-print-output details:not([open])').count(), 0);
  assert((await page.locator('#search-print-output').textContent()).includes('Record type: Annual expenditure'));
  assert((await page.locator('#search-print-output').textContent()).includes('SEFA printed page 1'));
  assert(await page.locator('#record-filters').isHidden());
  assert.equal(await page.locator('#search-print-output #record-query').count(), 0);
  const phoenixPDF = await savePDF('phoenix-search-results');
  assert(phoenixPDF.includes('7,218,862'));
  assert(phoenixPDF.includes('SEFA printed page 1'));
  assert(phoenixPDF.includes('PHX-CITY-027'));
  assert(phoenixPDF.includes('not a cash-flow'));
  assert(!phoenixPDF.includes('2,813,904'));
  await finishPrint();
  assert.equal(await page.locator('#record-kind').inputValue(), 'expenditure');
  assert.equal(await page.locator('.record-card:visible').count(), 1);
  assert.equal(await sourceDetails.getAttribute('open'), null);
  await page.getByRole('button', {name: 'Clear filters', exact: true}).click();
  await page.getByRole('button', {name: 'Funding', exact: true}).click();
  await page.getByRole('searchbox').fill('PHX-WEB-029');
  const laVictoriaCard=page.locator('#PHX-WEB-029');
  assert.equal(await page.locator('.record-card:visible').count(),1);
  const laVictoriaText=(await laVictoriaCard.textContent()).replace(/\s+/g,' ');
  for(const fact of ['2023 Low-Income Housing Tax Credit awards','$25,000,000','$6,959,200','nominal tax-credit amounts, not equity, cash received, or spending','104-versus-109 rental discrepancy','19 for-sale townhomes are a separate component'])assert(laVictoriaText.includes(fact),fact);
  const laVictoriaLinks=await laVictoriaCard.locator('a[href]').evaluateAll(nodes=>nodes.map(a=>a.href));
  assert(laVictoriaLinks.includes('https://www.azauditor.gov/sites/default/files/2026-10/26-118_Report.pdf#page=89'));
  assert(laVictoriaLinks.includes('https://www.azauditor.gov/sites/default/files/2026-10/26-118_Report.pdf#page=99'));
  await clickPrint();
  assert.equal(await page.locator('#search-print-output > article').count(),1);
  assert((await page.locator('#search-print-output').textContent()).includes('$25,000,000'));
  assert((await page.locator('#search-print-output').textContent()).includes('$6,959,200'));
  const laVictoriaPDF=await savePDF('la-victoria-record');
  for(const fact of ['2023 Low-Income Housing Tax Credit awards','$25,000,000','$6,959,200','nominal tax-credit amounts','104-versus-109 rental discrepancy','19 for-sale townhomes are a separate component'])assert(laVictoriaPDF.includes(fact),fact);
  const laVictoriaPdfPath=`${output}/la-victoria-record.pdf`;
  const laVictoriaPdfLinks=execPDF('pdfinfo',['-url',laVictoriaPdfPath],{encoding:'utf8'});
  assert(laVictoriaPdfLinks.includes('https://www.azauditor.gov/sites/default/files/2026-10/26-118_Report.pdf#page=89'));
  assert(laVictoriaPdfLinks.includes('https://www.azauditor.gov/sites/default/files/2026-10/26-118_Report.pdf#page=99'));
  await finishPrint();
  await page.getByRole('button', {name: 'Sources', exact: true}).click();
  await page.locator('#source-agency').selectOption('hud');
  await page.locator('#source-program').selectOption('capital-fund');
  await page.locator('#source-format').selectOption('award-schedule');
  await page.locator('#source-year').selectOption('2026');
  await page.getByRole('searchbox').fill('PHX-CFP-011');
  await clickPrint();
  assert.equal(await page.locator('#search-print-output > article').count(), 1);
  assert((await page.locator('#search-print-output').textContent()).includes('Grants!A218:D218'));
  assert((await page.locator('#search-print-output').textContent()).includes('Document type: Award schedule / workbook'));
  assert((await page.locator('#search-print-output').textContent()).includes('Reporting / event year: 2026'));
  const filteredSourcePDF = await savePDF('phoenix-source-filters');
  assert(filteredSourcePDF.includes('Agency / publisher: HUD'));
  assert(filteredSourcePDF.includes('Reporting / event year: 2026'));
  assert(filteredSourcePDF.includes('Grants!A218:D218'));
  assert(filteredSourcePDF.includes('2026-11-10'),'Print uses the canonical evidence-index snapshot');
  await finishPrint();
  assert.equal(await page.locator('#source-year').inputValue(), '2026');
  await page.getByRole('searchbox').fill('no-match-938476');
  assert(await page.getByRole('button', {name: 'Print search results'}).isDisabled());
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  assert.equal(await page.locator('#search-print-output article').count(), 0);
  await finishPrint();
  console.log('PASS Phoenix: filtered funding and source reports retain source locators and caveats; no unmatched entries; screen filters and disclosures restored.');

  for (const [path, query, id] of [
    ['projects.html', 'Moreland', 'project-moreland'],
    ['questions.html', 'current deed', 'need-question-bell-03'],
    ['comparisons.html', 'ARPA', 'comparison-bell-arpa']
  ]) {
    await page.goto(base + '/phoenix/' + path);
    await page.getByRole('searchbox').fill(query);
    const expected = await page.locator('[data-connection-entry]:visible').count();
    assert(expected > 0);
    await clickPrint();
    assert.equal(await page.locator('#search-print-output > article').count(), expected);
    assert(!(await page.locator('#search-print-output').textContent()).includes(`Search: ${query}`),'Connection print does not expose typed terms by default');
    assert.equal(await page.locator('#search-print-output details:not([open])').count(), 0);
    if (path === 'comparisons.html') {
      const pdf = await savePDF('phoenix-source-comparison');
      for (const value of ['11 units', '16 ARPA units', '65% AMI', '40% AMI', '20 years']) assert(pdf.includes(value), value);
      assert(pdf.includes('An executed amendment has not been verified'));
    }
    await finishPrint();
    assert(await page.locator('#' + id).isVisible());
  }
  // Keyboard/system print invokes the same complete report without clicking a button.
  await page.goto(base + '/search.html');
  await query.fill('F-007');
  await query.press('Enter');
  assert.equal(await count(),1);
  assert.equal(await results.count(),1);
  await printEvent('beforeprint');
  await checkFinding(printed);
  await printEvent('afterprint');
  assert.equal(await printed.count(),0);
  assert.equal(await query.inputValue(),'F-007');
  await results.locator('[data-open]').press('Enter');
  await checkFinding(page.locator('#detail article'));
  // Resolve the two canonical HAP links locally, preserving the exact anchors.
  await page.goto(base + finding);
  assert((await page.locator('#f-007 .note').innerText()).includes('Correction, November 6, 2026'));
  const history = page.locator('#f-007 details').filter({hasText:oldHeading});
  const summary = history.locator('summary');
  assert.equal(await summary.innerText(),'Earlier Wording, Superseded November 6, 2026');
  if(await history.getAttribute('open')===null)await summary.press('Enter');
  assert(await history.getByRole('heading',{name:oldHeading,exact:true}).isVisible());
  await page.locator('#f-007 .note a').press('Enter');
  await page.waitForURL(base + correction);
  const review=page.locator('#cdbg-review-2026-11-06');
  assert(await review.isVisible());
  assert((await review.innerText()).includes('Summary revised: November 6, 2026'));
  assert.deepEqual(errors, []);
  console.log(`PASS: Phoenix project/question reports and browser print events. PDF artifacts: ${output}`);
} finally {
  await browser?.close();
  server?.kill();
}
