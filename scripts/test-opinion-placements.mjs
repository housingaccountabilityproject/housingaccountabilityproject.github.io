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
    assert.equal(await article.locator('ul a').count(), 5, 'Original evidence links');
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
