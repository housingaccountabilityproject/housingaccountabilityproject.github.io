import { execPDF } from '../../scripts/pdf-tools.mjs';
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
  for (const [path,field,title] of [
    ['/housing-projects.html','#catalog-search','Tucson House Renovation'],
    ['/phoenix/projects.html','#connection-query','The Moreland'],
  ]) {
    await run(path, async () => {
      for (const width of [320,390,1280]) {
        await page.setViewportSize({width,height:850});
        await open(path);
        const nav=page.getByRole('navigation',{name:'Project jump list'});
        await nav.locator('summary').press('Enter');
        await fits();
        const targets=await nav.locator('a').evaluateAll(links=>links.map(a=>({
          href:a.hash, exists:!!document.getElementById(decodeURIComponent(a.hash.slice(1))),
        })));
        assert(targets.length && targets.every(t=>t.exists));
        const link=nav.getByRole('link',{name:title,exact:true});
        const hash=await link.getAttribute('href');
        await page.locator(field).fill('zz-hap-no-project-18207');
        assert.equal(await page.locator(hash).isVisible(),false);
        await link.press('Enter');
        await page.waitForURL(origin+path+hash);
        await page.locator(hash).waitFor({state:'visible'});
        assert.match(await page.locator('.list-link-notice').innerText(),/Filters cleared/);
        assert.equal(await page.locator(field).evaluate(el=>el.value),'');
        if (width!==1280) continue;
        await page.locator(field).fill(title);
        await page.locator('#preview-print').click();
        const filename=join(output,path.startsWith('/phoenix')?'phoenix-projects.pdf':'tucson-projects.pdf');
        await page.pdf({path:filename, format:'Letter', tagged:true});
        const pdf=clean(execPDF('pdftotext',[filename,'-'],{encoding:'utf8'}));
        assert(pdf.includes(title),title);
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
