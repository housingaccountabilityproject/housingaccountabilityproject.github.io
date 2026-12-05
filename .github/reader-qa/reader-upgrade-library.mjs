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
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined});
  const page = await browser.newPage();
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const open = async path => {
    const response = await page.goto(origin + path);
    assert(response === null || response.ok(), path);
    assert.equal(new URL(page.url()).pathname + new URL(page.url()).hash, path, path);
  };
  const fits = async () => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'Page overflows horizontally');
  };
  const run = async (id, check) => {
    cases[id] = 'FAIL';
    await check();
    cases[id] = 'PASS';
  };
  for (const [region, edition, first, search] of [
    ['tucson','/tucson.html','/reports/tucson-housing-funding-outcomes-2026.html','/search.html'],
    ['phoenix','/phoenix.html','/phoenix/inaugural-report.html','/phoenix/search.html'],
  ]) {
    await run(region, async () => {
      for (const width of [320,390,1280]) {
        await page.setViewportSize({width,height:850});
        await open('/library.html#'+region);
        await fits();
        const card=page.locator('#'+region);
        const links=card.locator('nav.library-primary-links a');
        assert.deepEqual(await links.evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href'))),
          [edition.slice(1),first.slice(1),search.slice(1)]);
        assert.deepEqual(await links.evaluateAll(nodes=>nodes.map(a=>a.querySelector('small')?.textContent.trim())),
          ['Current Edition','First Report','Search Records']);
        for (const [index,target] of [edition,first,search].entries()) {
          await open('/library.html#'+region);
          await fits();
          await links.nth(index).focus();
          assert(await links.nth(index).evaluate(a=>a.matches(':focus-visible') || a===document.activeElement), 'Primary link has no visible keyboard focus');
          await links.nth(index).press('Enter');
          await page.waitForURL(origin+target);
        }
        await open('/library.html#'+region);
        assert.equal(new URL(page.url()).hash,'#'+region);
        assert.equal(await card.getAttribute('id'),region);
      }
    });
  }
  await run('javascript-disabled', async () => {
    const noJs=await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:850}});
    await noJs.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    for (const [region,target] of [['tucson','/reports/tucson-housing-funding-outcomes-2026.html'],['phoenix','/phoenix/inaugural-report.html']]) {
      const response=await noJs.goto(origin+'/library.html#'+region);
      assert(response?.ok());
      assert.equal(new URL(noJs.url()).hash,'#'+region);
      await noJs.locator('#'+region+' nav.library-primary-links a:nth-child(2)').click();
      await noJs.waitForURL(origin+target);
    }
    await noJs.close();
  });
} finally {
  writeFileSync(join(output,'results.json'), JSON.stringify({
    revision: process.env.GITHUB_SHA, chromium: browser?.version(), cases,
  }, null, 2));
  await browser?.close();
  server.kill();
}
