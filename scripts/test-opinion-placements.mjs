import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, realpathSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright';

assert(process.env.RUNNER_TEMP, 'RUNNER_TEMP is required for the audited Pages build');
const root = realpathSync(join(process.env.RUNNER_TEMP, 'hap-q016-pages-output'));
assert(existsSync(join(root, 'research-updates.html')) && existsSync(join(root, 'about.html')));
assert(existsSync('/tmp/hap-release-audit/production-privacy.json'), 'Production audit must finish before browser QA');
const base = 'http://127.0.0.1:8798';
const url = 'https://tucson.com/opinion/column/article_23b038c4-d708-449e-bf8e-afdaec6548ba.html';
// The signed County agreement is the sixth source, separate from the opinion.
const evidence = [
  ["County approval · File ID 20982, November 10, 2026", "https://pima.legistar.com/LegislationDetail.aspx?GUID=AF256A0D-00E3-45A2-99FD-1BD65A18974E&ID=8309181"],
  ["County agreement · PDF pp. 5–6: contract PO2600030846, term and cap; p. 9: execution page", "https://pima.legistar.com/View.ashx?GUID=683179DD-6CD1-4A98-A7F4-D3B19C44438E&ID=16114451&M=F#page=5"],
  ["City approval and agreement materials · November 17, 2026", "https://content.govdelivery.com/accounts/AZTUCSON/bulletins/4331aa1"],
  ["City Resolution 24215 · adopted November 17, 2026", "https://tucsonaz.hylandcloud.com/221agendaonline/Documents/ViewDocument/RESOLUTION%2024215.pdf?documentType=Agenda&isSection=false&itemId=80869&meetingId=1964&publishId=207511#page=1"],
  ["City agreement · PDF pp. 1–2: the same County contract and cap; p. 5: execution page", "https://tucsonaz.hylandcloud.com/221agendaonline/Documents/ViewDocument/EXHIBIT%20A%20TO%20RESOLUTION%2024215.pdf?documentType=Agenda&isSection=false&itemId=80869&meetingId=1964&publishId=207512#page=1"],
  ["Signed agreement · Enter PO2600030846 in WD No and open amendment 0. See PDF pp. 2, 7 and 9–10.", "https://onbase.pima.gov/publicaccess/PO_NextGen_Single/etc/cq/index.html?cqid=429"],
];
const server = spawn('python3', ['-m', 'http.server', '8798', '--bind', '127.0.0.1'], {cwd: root, stdio: 'ignore'});
let browser;
try {
  for (let attempt = 0; attempt < 50; attempt++) {
    try { assert((await fetch(base + '/about.html')).ok); break; }
    catch (error) { if (attempt === 49) throw error; await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  browser = await chromium.launch({headless: true,
    ...((process.env.CHROMIUM_PATH || existsSync('/usr/bin/chromium'))
      ? {executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium'} : {})});
  const context = await browser.newContext({viewport: {width: 320, height: 844}});
  await context.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
  const page = await context.newPage();
  for (const width of [320, 390]) {
    await page.setViewportSize({width, height: 844});
    await page.goto(base + '/research-updates.html#desert-cove-approvals-2026-11-19');
    const article = page.locator('#desert-cove-approvals-2026-11-19');
    assert.equal(await article.count(), 1);
    assert.deepEqual(await article.locator('ul a').evaluateAll(links =>
      links.map(a => [a.innerText, a.getAttribute('href')])), evidence, 'Desert Cove evidence labels, targets and order');
    const opinion = article.getByRole('link', {name: 'Read William Connell’s guest opinion at the Arizona Daily Star'});
    assert.equal(await opinion.count(), 1);
    assert.equal(await opinion.getAttribute('href'), url);
    assert.equal(await article.locator('ul ~ p').last().locator('a').getAttribute('href'), url);
    await opinion.scrollIntoViewIfNeeded();
    let box = await opinion.boundingBox();
    assert(box && box.x >= -1 && box.x + box.width <= width + 1);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(base + '/about.html');
    const card = page.locator('aside.card').filter({has: page.getByRole('heading', {name: 'William Connell'})});
    assert.equal(await card.getByText('Published writing').count(), 1);
    const writing = card.getByRole('link', {name: 'Guest opinion in the Arizona Daily Star'});
    assert.equal(await writing.count(), 1);
    assert.equal(await writing.getAttribute('href'), url);
    await writing.scrollIntoViewIfNeeded();
    box = await writing.boundingBox();
    assert(box && box.x >= -1 && box.x + box.width <= width + 1);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    console.log(`PASS opinion links, Desert Cove bookmark and evidence links at ${width}px`);
  }
  await context.close();
} finally {
  await browser?.close();
  server.kill();
}
