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
} finally {
  writeFileSync(join(output,'results.json'), JSON.stringify({
    revision: process.env.GITHUB_SHA, chromium: browser?.version(), cases,
  }, null, 2));
  await browser?.close();
  server.kill();
}
