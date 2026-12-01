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
  for (const [path,names] of [
    ['/housing-help.html',[/Tucson Pima Coordinated Entry/,/Pima County Emergency Services Program/]],
    ['/phoenix/housing-help.html',[/Rent, utility and crisis assistance/,/Facing eviction/]],
  ]) {
    await run(path, async () => {
      for (const width of [320,390,1280]) {
        await page.setViewportSize({width,height:850});
        await open(path);
        await page.getByRole('link',{name:'Rent or utility help',exact:true}).press('Enter');
        await page.waitForURL(origin+path+'#help-rent');
        await fits();
        for (const name of names) {
          const card=page.locator('main article').filter({has:page.getByRole('heading',{name})}).first();
          assert.match(await card.innerText(),/Who it serves/);
          assert.match(await card.innerText(),/Next step/);
          assert.equal(await card.locator('time').getAttribute('datetime'),'2026-12-01');
        }
        if (path.includes('phoenix')) {
          assert.match(await page.locator('#hamc-waitlist-notice').innerText(),/8 a\.m\. MST on December 1, 2026/);
        }
      }
    });
  }
} finally {
  writeFileSync(join(output,'results.json'), JSON.stringify({
    revision: process.env.GITHUB_SHA, chromium: browser?.version(), cases,
  }, null, 2));
  await browser?.close();
  server.kill();
}
