import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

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
  await run('tracker', async () => {
    for (const width of [320,390,1280]) {
      await page.setViewportSize({width,height:850});
      await open('/hud-coc-funding-court-tracker.html');
      await fits();
      const box=page.locator('#latest-record-check');
      assert(await box.isVisible());
      assert.match(await box.innerText(),/December 1, 2026/);
      for (const item of ['Filings','Court rulings','HUD instructions','Local submissions'])
        assert.equal(await box.locator('dt').filter({hasText:item}).count(),1);
      for (const gap of ['November 30 order','later implementation instructions','AZ-501','AZ-502'])
        assert((await box.innerText()).includes(gap));
      assert.match(await page.locator('#timeline').innerText(),/November 29/);
      assert.equal(await box.locator('a[href*="62569.58.0.pdf"]').count(),1);
    }
  });
} finally {
  writeFileSync(join(output,'results.json'), JSON.stringify({
    revision: process.env.GITHUB_SHA, chromium: browser?.version(), cases,
  }, null, 2));
  await browser?.close();
  server.kill();
}
