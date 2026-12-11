// One regression: inventory + synthetic growth, then bounded browser checks.
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {execPDF} from './pdf-tools.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = '/tmp/hap-research-updates';
mkdirSync(output, {recursive: true});
execFileSync('python3', ['scripts/build-research-updates.py', '--check', '--fixture-test'], {cwd: root, stdio: 'inherit'});
const base = 'http://127.0.0.1:8797';
const server = spawn('python3', ['-m', 'http.server', '8797', '--bind', '127.0.0.1'], {cwd: root, stdio: 'ignore'});
const source = 'research-updates.html';
const current = 'pchip-qa-2026-11-24';
const newest = 'pima-rural-csbg-faq-2026-12-02';
const bond = 'pima-mortgage-revenue-bonds-2026-11-24';
const older = 'county-housing-fy27-q1-2026-11-06';
const olderAnchor = 'one-pima-fy27-q1-version-comparison';
let browser;
const checks = [];
try {
  for (let attempt = 0; attempt < 50; attempt++) {
    try { assert((await fetch(base + '/' + source)).ok); break; }
    catch (error) { if (attempt === 49) throw error; await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  browser = await chromium.launch({headless: true,
    ...((process.env.CHROMIUM_PATH || existsSync('/usr/bin/chromium'))
      ? {executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium'} : {})});
  const context = await browser.newContext({viewport: {width: 390, height: 844}, timezoneId: 'America/Phoenix'});
  await context.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  // 1. Phone layout: the front has six cards; the Tucson archive lists the full journal.
  for (const width of [320, 390]) {
    await page.setViewportSize({width, height: 844});
    for (const path of [source, 'archive-tucson.html']) {
      await page.goto(base + '/' + path);
      const menus = await page.locator('[data-update-summary]:visible').count();
      if (path === 'archive-tucson.html') assert(menus > 6, 'All research updates on one page');
      else assert.equal(menus, 6, path);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), path + ' fits phone');
      if (path === source) assert.equal(await page.locator('.updates-content article:visible').count(), 0);
      await page.screenshot({path: `${output}/${path.replace('.html', '')}-${width}.png`, fullPage: true});
    }
  }
  checks.push('phone layout at 320/390 px');

  // 2. Keyboard: Tab reaches visible links, Enter opens the article, focus follows it.
  await page.goto(base + '/' + source);
  const first = page.locator('[data-update-summary]').first().locator('h2 a');
  assert.equal(await first.getAttribute('href'), source + '#' + newest);
  assert.equal(await page.locator('[data-update-summary]').nth(1).getAttribute('data-update-summary'), bond);
  for (let key = 0; key < 80; key++) {
    if (await first.evaluate(node => node === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  assert(await first.evaluate(node => node === document.activeElement), 'Summary reached with Tab');
  assert(await first.evaluate(node => getComputedStyle(node).outlineStyle !== 'none'), 'Visible focus');
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => location.hash === '#' + id && document.activeElement.id === id, newest);
  assert.equal(await page.evaluate(() => document.activeElement.id), newest);
  assert(await page.locator('#' + newest).isVisible());
  await page.locator('#updates-reading-tools a').first().press('Enter');
  await page.locator('#updates-recent').waitFor({state: 'visible'});
  assert.equal(await page.locator('[data-update-summary]:visible').count(), 6);
  checks.push('keyboard navigation and focus');

  // Preserve the historic bond URL independently of the newest-card test.
  await page.goto(base + '/' + source + '#' + bond);
  const bondArticle = page.locator('#' + bond);
  await page.waitForFunction(id => location.hash === '#' + id && document.activeElement.id === id, bond);
  assert(await bondArticle.isVisible());
  assert.match(await bondArticle.innerText(), /mortgage revenue bonds/i);
  assert.equal(await page.locator('[data-update-summary]:visible').count(), 0);
  checks.push('existing bond article direct link');

  // 3. Current deep link: approved P-CHIP body, deadline, dated and original sources, single search entry.
  await page.goto(base + '/' + source + '#' + current);
  const currentArticle = page.locator('#' + current);
  assert(await currentArticle.isVisible());
  assert.equal(await page.locator('[data-update-summary]:visible').count(), 0);
  assert((await currentArticle.innerText()).includes('December 10, 2026, at 11:59 p.m. MST'));
  const inventory = JSON.parse(readFileSync(root + '_data/research_updates_inventory.json'));
  const saved = inventory.entries.find(entry => entry.id === current);
  const deadlineSources = [
    'https://tucsonaz.gov/files/sharedassets/public/v/1/hcd/hub-sites/pchip/pchip-fy28/fy28_pchip_hcdgrants_qa_dec_1_26-1.pdf',
    'https://www.tucsonaz.gov/files/sharedassets/public/v/2/hcd/hub-sites/pchip/pchip-fy28/fy28-cot-p-chip-cdbg-rfp.pdf#page=28',
    'https://www.tucsonaz.gov/files/sharedassets/public/v/1/hcd/hub-sites/pchip/pchip-fy28/fy28-cot-p-chip-esg-rfp.pdf#page=34',
  ];
  assert.deepEqual(await currentArticle.locator('a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))),
    [...deadlineSources, ...saved.source_links]);
  const index = JSON.parse(readFileSync(root + 'assets/search-index.js', 'utf8').split('window.HAP_SEARCH_INDEX=')[1].replace(/;\s*$/, ''));
  assert.equal(index.records.filter(record => record.url === source + '#' + current).length, 1);
  checks.push('current P-CHIP deep link');

  // 4. Older deep link; repeat the archive path with JavaScript disabled.
  await page.goto(base + '/' + source + '#' + olderAnchor);
  await page.waitForFunction(id => location.hash === '#' + id && document.activeElement.id === id, olderAnchor);
  assert(await page.locator('#' + older).isVisible());
  assert(await page.locator('#' + olderAnchor).isVisible(), 'Non-article legacy destination');
  assert.equal(await page.locator('.updates-content article:visible').count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement.id), olderAnchor);
  const nojs = await browser.newContext({javaScriptEnabled: false, viewport: {width: 390, height: 844}});
  await nojs.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
  const fallback = await nojs.newPage();
  for (let number = 1; number <= 6; number++) {
    const legacy = 'research-updates-archive' + (number === 1 ? '' : '-' + number) + '.html';
    const response = await fallback.request.get(base + '/' + legacy);
    assert(response.ok(), legacy);
    const body = await response.text();
    assert(body.includes('href="archive-tucson.html#archived-updates"'), 'Usable fallback: ' + legacy);
    await fallback.goto(base + '/' + legacy);
    await fallback.waitForURL(base + '/archive-tucson.html#archived-updates');
    assert(await fallback.locator('#archived-updates').isVisible());
  }
  await fallback.goto(base + '/' + source);
  await fallback.getByRole('link', {name: 'Browse all research updates', exact: true}).click();
  assert(fallback.url().endsWith('/archive-tucson.html#archived-updates'));
  const archiveItem = fallback.locator(`[data-update-summary="${older}"]`);
  await archiveItem.locator('summary').click();
  await archiveItem.getByRole('link', {name: 'Read full article & sources', exact: true}).click();
  assert(fallback.url().endsWith('#' + older));
  assert(await fallback.locator('#' + older).isVisible(), 'Old article opens without JavaScript');
  await fallback.goto(base + '/' + source + '#' + olderAnchor);
  assert(await fallback.locator('#' + olderAnchor).isVisible(), 'Old non-article anchor opens without JavaScript');
  assert(await fallback.locator('#' + older).isVisible(), 'Non-article anchor reveals its exact containing article without JavaScript');
  await nojs.close();
  checks.push('older article and non-article deep links, plus all six archive redirects without JavaScript');

  // 5. One full-article PDF: every substantive paragraph and source, no other article.
  const olderArticle = page.locator('#' + older);
  const paragraphs = await olderArticle.locator('h2,h3,h4,p,li,caption').evaluateAll(nodes => nodes.map(node => node.textContent));
  const tables = await olderArticle.locator('table').evaluateAll(nodes => nodes.map(table =>
    [...table.rows].map(row => [...row.cells].map(cell => cell.textContent))));
  const allSources = await olderArticle.locator('a[href]').evaluateAll(nodes => nodes.map(node =>
    new URL(node.getAttribute('href'), document.querySelector('link[rel="canonical"]').href).href).filter(url => url.startsWith('https://')));
  const originalDisclosure = await olderArticle.locator('details').evaluateAll(nodes => nodes.map(node => node.open));
  const pdf = output + '/full-article-with-sources.pdf';
  await page.pdf({path: pdf, format: 'Letter', printBackground: false, displayHeaderFooter: false});
  const audit = JSON.parse(execPDF('audit', [pdf], {encoding: 'utf8', maxBuffer: 20 * 1024 * 1024}));
  const pdfText = audit.pages.map(sheet => sheet.text).join(' ').replace(/\s+/g, ' ');
  const normalize = text => text.normalize('NFKC').replace(/\s/g, '');
  for (const paragraph of paragraphs.filter(text => text.trim().length > 35)) {
    assert(normalize(pdfText).includes(normalize(paragraph)), 'Full article paragraph retained: ' + paragraph.slice(0, 70));
  }
  // Wrapped table labels interleave with adjacent values in whole-page text.
  // Read each actual PDF column by word coordinates and require every cell in order.
  for (const rows of tables) {
    let located = false;
    for (const sheet of audit.pages) {
      const first = sheet.words.find(word => normalize(word[4]) === normalize(rows[0][0]));
      if (!first) continue;
      const headers = rows[0].map(label => sheet.words.find(word =>
        normalize(word[4]) === normalize(label) && Math.abs(word[1] - first[1]) < 2));
      if (headers.some(word => !word)) continue;
      for (let column = 0; column < headers.length; column++) {
        const words = sheet.words.filter(word => word[1] >= first[1] - 1 &&
          word[0] >= headers[column][0] - 2 &&
          (column === headers.length - 1 || word[0] < headers[column + 1][0] - 2));
        const actual = normalize(words.map(word => word[4]).join(' '));
        const expected = normalize(rows.map(row => row[column]).join(' '));
        assert(actual.startsWith(expected), 'Complete table cells and order in PDF column ' + (column + 1));
      }
      located = true;
      break;
    }
    assert(located, 'Table headers and all columns are present in the PDF');
  }
  const links = audit.pages.flatMap(sheet => sheet.links).map(link => link.uri).filter(Boolean);
  for (const url of allSources) assert(links.includes(url), 'Clickable source in PDF: ' + url);
  assert(!pdfText.includes('P-CHIP applicants:'), 'Only the selected full article prints');
  assert(audit.pages.every(sheet => sheet.text.trim().length > 25), 'No blank print sheets');
  assert.deepEqual(await olderArticle.locator('details').evaluateAll(nodes => nodes.map(node => node.open)), originalDisclosure, 'Disclosures restored after print');
  checks.push('one full article print with all source links');
  assert.deepEqual(errors, []);
  writeFileSync(output + '/results.json', JSON.stringify({checks, browser: browser.version(), pdfPages: audit.pages.length}, null, 2) + '\n');
  console.log('PASS Research Updates: ' + checks.join('; '));
} finally {
  await browser?.close();
  server.kill();
}
