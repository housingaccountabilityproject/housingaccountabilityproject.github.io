import { execPDF } from '../../scripts/pdf-tools.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { verifyPhoenixFundingScopeInCi } from './phoenix-funding-scope.mjs';

const manorDestination = 'https://housingaccountabilityproject.org/phoenix/records.html#PHX-WEB-028';
const expectedManorMatches = [
  {key:'phoenix:PHX-WEB-028', destination:manorDestination, crossReference:false},
  {key:'phoenix:source-PHX-R4-001', destination:'https://housingaccountabilityproject.org/phoenix/records.html#source-PHX-R4-001', crossReference:true},
  {key:'phoenix:source-PHX-R4-002', destination:'https://housingaccountabilityproject.org/phoenix/records.html#source-PHX-R4-002', crossReference:true},
  {key:'phoenix:project-counts-and-shelter-funding', destination:'https://housingaccountabilityproject.org/phoenix/index.html#project-counts-and-shelter-funding', crossReference:true},
];
const phoenixFundingYearExcerpts = [
  {id:'PHX-WEB-039', text:'Council report: 2021 HOME funds and a forward allocation of 2022 HOME funds were available to the call-for-interest round; Garfield II’s HOME year/draw is unestablished. Auditor General lists a separate 2022 federal LIHTC award; not HOME spending or equity received.', href:'https://housingaccountabilityproject.org/phoenix/records.html#PHX-WEB-039'},
  {id:'PHX-WEB-040', text:'Council: FY2022 HOME funds and a forward allocation of FY2023 HOME funds were available to the round; Falcon Park’s actual HOME year, draw and agreement term remain unestablished. Auditor General lists a separate 2022 4% LIHTC award; not project spending.', href:'https://housingaccountabilityproject.org/phoenix/records.html#PHX-WEB-040'},
  {id:'PHX-WEB-043', text:'Council item 44: 2021 HOME funds and a forward allocation of 2022 HOME funds were available to the call-for-interest round; this does not establish which pool funded Ascent/Pueblo or its draw, split, or payment.', href:'https://housingaccountabilityproject.org/phoenix/records.html#PHX-WEB-043'},
  {id:'PHX-WEB-049', text:'Council item 41: 2021 HOME funds and a forward allocation of 2022 HOME funds were available to the call-for-interest round for Bret Tarver Terrace / UMOM Housing 9 LLC. Crosswalk ties it to La Esperanza Terrace; actual use, draw, split, and payment remain unestablished.', href:'https://housingaccountabilityproject.org/phoenix/records.html#PHX-WEB-049'},
];

function assertPhoenixManorMatches(rows) {
  assert.equal(rows.length, expectedManorMatches.length, 'PHX-WEB-028 query has four distinct canonical or cross-reference results');
  const keys = rows.map(row => row.key);
  assert.equal(new Set(keys).size, expectedManorMatches.length, 'PHX-WEB-028 results have unique record keys');
  assert.deepEqual([...keys].sort(), expectedManorMatches.map(row => row.key).sort(), 'PHX-WEB-028 returns the approved canonical record and three linked cross-references');
  const canonical = rows.filter(row => row.key === 'phoenix:PHX-WEB-028');
  assert.equal(canonical.length, 1, 'exactly one canonical Manor result');
  assert.equal(canonical[0].destination, manorDestination, 'canonical Manor result destination');
  for (const expected of expectedManorMatches) {
    const row = rows.find(item => item.key === expected.key);
    assert.equal(row.destination, expected.destination, `${expected.key} canonical result destination`);
    if (expected.crossReference)
      assert(row.links.includes(manorDestination), `${expected.key} is a linked cross-reference to the canonical Manor finding`);
  }
}

if (process.argv[2] === '--assertion-self-test') {
  const valid = expectedManorMatches.map(row => ({
    key:row.key,
    destination:row.destination,
    links:row.crossReference ? [manorDestination] : [],
  }));
  assert.doesNotThrow(() => assertPhoenixManorMatches(valid));
  const wrongDestination = structuredClone(valid);
  wrongDestination.find(row => row.key === 'phoenix:PHX-WEB-028').destination = 'https://housingaccountabilityproject.org/phoenix/records.html#wrong';
  assert.throws(() => assertPhoenixManorMatches(wrongDestination), /canonical Manor result destination/);
  const duplicate = structuredClone(valid);
  duplicate[1] = structuredClone(duplicate[0]);
  assert.throws(() => assertPhoenixManorMatches(duplicate), /unique record keys/);
  console.log('Phoenix Manor exact-key, destination, cross-reference and duplicate controls passed.');
  process.exit(0);
}

verifyPhoenixFundingScopeInCi();

const [built, output] = process.argv.slice(2);
assert(built && output);
mkdirSync(output, { recursive:true });
const server = spawn('python3', ['-u','-m','http.server','0','--bind','127.0.0.1','--directory',built],
  {stdio:['ignore','pipe','inherit']});
let browser;
const cases = {};
const clean = s => s.replace(/\s+/g,' ').trim();
try {
  const [line] = await once(server.stdout,'data');
  const port = String(line).match(/port (\d+)/)?.[1];
  assert(port,String(line));
  const origin = 'http://127.0.0.1:' + port;
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const open = async path => assert((await page.goto(origin + path)).ok(), path);
  const fits = async () => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'Page overflows horizontally');
  };
  const run = async (id, check) => {
    cases[id] = 'FAIL';
    await check();
    cases[id] = 'PASS';
  };
  const full = process.argv[4] === 'all';
  const categories = ['funding','sources','questions','updates'];
  const query = page.locator('#query');
  const select = key => page.locator(`[data-category="${key}"]`);
  const keys = () => page.locator('#results article').evaluateAll(rows => rows.map(r=>r.dataset.recordKey));
  const count = () => page.locator('#count').innerText().then(s=>Number(s.match(/^\d+/)?.[0]));
  for (const [scope,path,term] of [
    ['tucson','/search.html','Tucson House'],
    ['phoenix','/phoenix/search.html','Moreland'],
  ]) {
    await run(scope, async () => {
      await page.setViewportSize({width:1280,height:850});
      await open(path);
      await query.fill(term);
      await query.press('Enter');
      const evidence = await page.evaluate(() => Object.fromEntries(
        window.HAP_CATEGORY_SEARCH_DATA.records.map(row => [row.key, {id: row.id, links:row.originals.map(x=>x.url)}])));
      const expected = await page.evaluate(({scope,term,categories})=>Object.fromEntries(categories.map(category=>[
        category,window.HAPPreviewCore.search(window.HAP_CATEGORY_SEARCH_DATA.records,
          {scope,query:term,category,year:'',sourceType:'',subject:''}).map(r=>r.key),
      ])),{scope,term,categories});
      assert.equal(await count(),expected.sources.length);
      await select('funding').press('Enter');
      assert.equal(await query.evaluate(el=>el.value),term);
      assert.equal(await count(),expected.funding.length);
      assert.deepEqual(await keys(),expected.funding.slice(0,6));
      await page.goBack();
      assert.equal(await select('sources').getAttribute('aria-pressed'),'true');
      assert.equal(await query.evaluate(el=>el.value),term);
      await page.goForward();
      assert.equal(await select('funding').getAttribute('aria-pressed'),'true');
      assert.equal(await query.evaluate(el=>el.value),term);
      if (full) {
        const combined = [...new Set(categories.flatMap(key=>expected[key]))];
        for (const key of categories)
          assert.equal(await select(key).locator('.category-count').textContent(),`(${expected[key].length})`);
        await select('all').press('Space');
        assert.equal(await count(),combined.length);
        assert.deepEqual(await keys(),combined.slice(0,6));
        assert.equal(await page.locator('#category-filter').isVisible(),false);
        for (const [mode,control] of [['compact','#print-compact'],['full','#print']]) {
          await page.locator('#print-record-scope').selectOption(mode==='compact'?'all':'current');
          await page.locator(control).click();
          const wanted = mode==='compact' ? combined : combined.slice(0,6);
          const printed=await page.locator('#print-sheet article').evaluateAll(rows=>rows.map(r=>r.dataset.recordKey));
          assert.deepEqual(printed,wanted);
          const out=join(output,`${scope}-all-${mode}.pdf`);
          await page.pdf({path:out,format:'Letter',tagged:true});
          const pdf=clean(execPDF('pdftotext',[out,'-'],{encoding:'utf8'}));
          for (const key of wanted) assert(pdf.includes('Record ID: '+evidence[key].id),key);
          const urls=execPDF('pdfinfo',['-url',out],{encoding:'utf8'});
          assert(wanted.some(key=>evidence[key].links.some(link=>urls.includes(link))), 'PDF contains a clickable citation from a selected record');
          await page.getByRole('button',{name:/Back to search/}).click();
          assert.equal(await select('all').getAttribute('aria-pressed'),'true');
          assert.equal(await query.evaluate(el=>el.value),term);
        }
      }
      await query.fill('zz-hap-no-result-80137');
      assert.equal(await count(),0);
      assert.equal(await page.locator('#print').isEnabled(),false);
      await page.locator('#empty-reset').press('Enter');
      assert.equal(await query.evaluate(el=>el.value),'');
      assert(await count()>0);
      for (const width of [320,390]) {
        await page.setViewportSize({width,height:850});
        await fits();
      }
      await page.screenshot({path:join(output,`${scope}-search-phone.png`)});
    });
  }
  await run('phoenix-funding-year-filter', async () => {
    await page.setViewportSize({width:1280,height:850});
    await open('/phoenix/search.html');
    await select('funding').press('Enter');
    const year=page.locator('#category-filter');
    const checkYears=async(value,expected)=>{
      await year.selectOption(value);
      await page.locator('#query').fill('');
      await page.locator('#query').press('Enter');
      assert.equal(await count(),expected.length,'Phoenix Funding year '+value+' result count');
      assert.deepEqual(await keys(),expected.map(id=>'phoenix:'+id),'Phoenix Funding year '+value+' identities');
    };
    await checkYears('2021',['PHX-WEB-039','PHX-WEB-043','PHX-WEB-049']);
    await checkYears('2022',['PHX-WEB-039','PHX-WEB-040','PHX-WEB-043','PHX-WEB-049']);
    await checkYears('2023',['PHX-WEB-040']);
    await year.selectOption('__unindexed');
    for(const id of ['PHX-WEB-039','PHX-WEB-040','PHX-WEB-043','PHX-WEB-049']){
      await page.locator('#query').fill(id);await page.locator('#query').press('Enter');
      assert.equal(await count(),1,id+' retains an Unknown / not established component');
      assert.deepEqual(await keys(),['phoenix:'+id]);
    }
  });
  await run('phoenix-manor-funding-year-exclusion', async () => {
    await page.setViewportSize({width:1280,height:850});
    await open('/phoenix/search.html');
    await select('funding').press('Enter');
    await page.locator('#category-filter').selectOption('2023');
    await page.locator('#query').fill('PHX-WEB-028');await page.locator('#query').press('Enter');
    assert.equal(await count(),0,'Phoenix Manor remains outside Funding-year results');
    assert.deepEqual(await keys(),[],'Phoenix Manor card-only year has no Funding-year result');
  });
  await run('phoenix-manor-search', async () => {
    await page.setViewportSize({width:1280,height:850});
    await open('/phoenix/search.html');
    await select('all').press('Enter');
    await page.locator('#query').fill('PHX-WEB-028');await page.locator('#query').press('Enter');
    assert.equal(await count(),4,'Manor query returns the canonical finding and three valid cross-references');
    const matches=await page.locator('#results article').evaluateAll(rows=>rows.map(row=>({
      key:row.dataset.recordKey,
      destination:row.querySelector('.record-id')?.href,
      links:[...row.querySelectorAll('a[href]')].map(link=>link.href),
    })));
    assertPhoenixManorMatches(matches);
  });
  await run('phoenix-funding-year-2022-pdf', async () => {
    await page.setViewportSize({width:1280,height:850});
    await open('/phoenix/search.html');
    await select('funding').press('Enter');
    const year=page.locator('#category-filter');
    await year.selectOption('2022');await page.locator('#query').fill('');await page.locator('#query').press('Enter');
    await page.locator('#print-record-scope').selectOption('all');
    await page.locator('#print').press('Enter');
    const printed=await page.locator('#print-sheet [data-record-key]').evaluateAll(ns=>ns.map(n=>n.dataset.recordKey));
    assert.deepEqual(printed,['phoenix:PHX-WEB-039','phoenix:PHX-WEB-040','phoenix:PHX-WEB-043','phoenix:PHX-WEB-049']);
    const pdfPath=join(output,'phoenix-funding-years-2022.pdf');
    await page.pdf({path:pdfPath,format:'Letter',tagged:true});
    const pdf=clean(execPDF('pdftotext',[pdfPath,'-'],{encoding:'utf8'}));
    for(const id of ['PHX-WEB-039','PHX-WEB-040','PHX-WEB-043','PHX-WEB-049'])assert(pdf.includes('Record ID: '+id),id+' appears in year-filter PDF');
    assert(pdf.includes('available to the round'),'PDF preserves HOME pool meaning');
    assert(pdf.includes('Unknown / not established'),'PDF preserves unresolved period qualification');
    const urls=execPDF('pdfinfo',['-url',pdfPath],{encoding:'utf8'});
    for(const row of phoenixFundingYearExcerpts){
      assert(pdf.includes('Record ID: '+row.id),row.id+' appears in year-filter PDF');
      assert(urls.includes(row.href),row.id+' canonical record citation survives in year-filter PDF');
    }
    for(const source of [
      'https://www.phoenix.gov/content/dam/phoenix/cityclerksite/city-council-meeting-files/2022/4-20-22%20formal%20agenda-final.pdf',
      'https://www.azauditor.gov/sites/default/files/2026-10/26-118_Report.pdf',
      'https://apps-secure.phoenix.gov/PublicRecordsSearch/Home/RenderPDF/?id=RnIuIUxWu3gC+y24QC33xU9p554LwwlZ1up4UmUqqsg%3D',
    ]) assert(urls.includes(source),'year-filter PDF retains reviewed citation '+source);
  });
  for(const width of [320,390]){
    await run(`phoenix-funding-year-excerpts-${width}`,async()=>{
      await page.setViewportSize({width,height:850});
      await open('/phoenix/search.html');
      await select('all').press('Enter');
      const failures=[];
      for(const expected of phoenixFundingYearExcerpts){
        try{
          await page.locator('#query').fill(expected.id);await page.locator('#query').press('Enter');
          assert.equal(await count(),1,expected.id+' exact source-backed result');
          assert.deepEqual(await keys(),['phoenix:'+expected.id],expected.id+' unique search identity');
          const row=page.locator(`#results [data-record-key="phoenix:${expected.id}"]`);
          assert.equal(await row.locator('.record-id').getAttribute('href'),expected.href,expected.id+' canonical destination');
          const summary=row.locator('.summary');
          assert(await summary.isVisible(),expected.id+' funding statement is visible without opening details');
          assert.equal(clean(await summary.innerText()),'Amount & what it represents: A monetary amount is not established in this record. '+expected.text,expected.id+' exact reviewed funding-year excerpt and qualification');
          const geometry=await summary.evaluate(el=>({scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth}));
          assert(geometry.scrollHeight<=geometry.clientHeight+1,expected.id+' excerpt is not vertically clipped at '+width+'px');
          assert(geometry.scrollWidth<=geometry.clientWidth+1,expected.id+' excerpt is not horizontally clipped at '+width+'px');
          assert.equal(await row.locator('details[open]').count(),0,expected.id+' qualification does not require opening details');
          await fits();
        }catch(error){failures.push(`${expected.id}: ${error.stack||error}`);}
      }
      assert.deepEqual(failures,[],`all four reviewed excerpts at ${width}px`);
    });
  }
  for (const [region, path, queryText, record, target, original] of [
    ['tucson', '/search.html', 'SRC-109', 'tucson:evidence.html#src-109',
      'https://housingaccountabilityproject.org/evidence.html#src-109',
      'https://pro.tucsonaz.gov/permitdetails/TC-CFO-1026-00207/'],
    ['phoenix', '/phoenix/search.html', 'MC-HAMC-WEB-001', 'phoenix:MC-HAMC-WEB-001',
      'https://housingaccountabilityproject.org/phoenix/records.html#MC-HAMC-WEB-001',
      'https://maricopahousing.org/wp-content/uploads/2026/10/Public-Notice-Arizona-Republic-10.15.2026.pdf#page=1'],
  ]) {
    await run(`canonical-${region}`, async () => {
      await page.setViewportSize({width: 390, height: 850});
      await open(path);
      if (region === 'tucson') {
        const guide = page.getByRole('link', {name: 'Read the Tucson and Pima County evidence guide'});
        assert(await guide.isVisible());
        assert.equal(await guide.getAttribute('href'), 'evidence.html#source-excerpts');
      }
      const coverage = await page.locator('#coverage-audit').textContent();
      assert(coverage.includes('256 unique records and 259 regional placements'));
      assert(coverage.includes('231 records have at least one indexed year, and 25 have none.'));
      assert(coverage.includes('404 overlapping text chunks across 15 pages'));
      await query.fill(queryText);
      await query.press('Enter');
      const row = page.locator(`#results [data-record-key="${record}"]`);
      assert.equal(await row.locator('.record-id').getAttribute('href'), target);
      assert.equal(await row.getByRole('link', {name: 'Original source ↗'}).getAttribute('href'), original);

      await page.locator('#print').press('Enter');
      const printRow = page.locator(`#print-sheet [data-record-key="${record}"]`);
      for (const url of [target, original])
        assert(await printRow.locator(`a[href="${url}"]`).count(), url);
      const pdf = join(output, `${region}-canonical.pdf`);
      await page.pdf({path: pdf, format: 'Letter', tagged: true});
      assert(clean(execPDF('pdftotext', [pdf, '-'], {encoding: 'utf8'})).includes(`Record ID: ${queryText}`));
      const links = execPDF('pdfinfo', ['-url', pdf], {encoding: 'utf8'});
      for (const url of [target, original]) assert(links.includes(url), url);

      const destination = new URL(target);
      const response = await page.request.get(origin + destination.pathname);
      assert(response.ok(), target);
      assert((await response.text()).includes(`id="${destination.hash.slice(1)}"`), target);
    });
  }
  for (const [region, path] of [['tucson','/search.html'], ['phoenix','/phoenix/search.html']]) {
    await run(`shared-arizona-report-${region}`, async () => {
      await page.setViewportSize({width:390,height:850});
      await open(path);
      await select('updates').press('Enter');
      await query.fill('"Arizona housing research update"');
      await query.press('Enter');
      assert.equal(await count(),1);
      assert.deepEqual(await keys(),['tucson:arizona-housing-research-2026-11-14']);
      const reportUrl='https://housingaccountabilityproject.org/updates/2026-11-14-arizona-housing-research.html';
      assert.equal(await page.locator('#results .record-id').getAttribute('href'),reportUrl);
      assert((await page.locator('#results').textContent()).includes('November 14, 2026'));
      await page.locator('#print').press('Enter');
      assert.equal(await page.locator('#print-sheet article').count(),1);
      const pdf=join(output,`${region}-shared-arizona-report.pdf`);
      await page.pdf({path:pdf,format:'A4',tagged:true});
      assert(execPDF('pdfinfo',['-url',pdf],{encoding:'utf8'}).includes(reportUrl));
      const response=await page.request.get(origin+new URL(reportUrl).pathname);
      assert(response.ok());
      const html=await response.text();
      for (const locator of [163,176,180]) assert(html.includes(`#page=${locator}"`));
    });
  }
} finally {
  writeFileSync(join(output,'results.json'), JSON.stringify({
    revision: process.env.GITHUB_SHA, chromium: browser?.version(), cases,
  }, null, 2));
  await browser?.close();
  server.kill();
}
