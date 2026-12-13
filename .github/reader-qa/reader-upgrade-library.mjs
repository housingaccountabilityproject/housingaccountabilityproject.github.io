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
  const sharedLinks = [
    ['Read the reports','Tucson Housing Funding and Outcomes','/reports/tucson-housing-funding-outcomes-2026.html'],
    ['Read the reports','Phoenix Housing Funding and Outcomes','/phoenix/inaugural-report.html'],
    ['Understand the research','Research methods','/research.html#standards'],
    ['Understand the research','Corrections & History','/research.html#corrections-history'],
    ['Understand the research','Tucson glossary','/glossary.html'],
    ['Understand the research','Phoenix glossary','/phoenix/glossary.html'],
  ];
  const extraLabels = {
    tucson: ['Research Updates','Findings','Watchlist','Earlier Regional Overview'],
    phoenix: ['Capital Fund Guide','Comparisons','Watchlist','Earlier Regional Overview'],
  };
  for (const [region, edition, first, search, funding] of [
    ['tucson','/tucson.html','/reports/tucson-housing-funding-outcomes-2026.html','/search.html','/funding-explorer.html'],
    ['phoenix','/phoenix.html','/phoenix/inaugural-report.html','/phoenix/search.html','/phoenix/records.html#view-funding'],
  ]) {
    await run(region, async () => {
      for (const width of [320,390,768,1024,1440]) {
        await page.setViewportSize({width,height:850});
        await open('/library.html#'+region);
        await fits();
        const card=page.locator('#'+region);
        const current=card.getByRole('link',{name:'Current Edition',exact:true});
        assert.equal(await current.getAttribute('href'),edition.slice(1));
        assert.deepEqual(await card.locator('.library-task-grid a span').allTextContents(),
          ['Housing Projects','Funding Records','Questions & Records','Browse the Evidence']);
        const duplicateCount=await page.locator('main a').evaluateAll(nodes=>{
          const hrefs=nodes.map(a=>a.getAttribute('href'));
          return hrefs.length-new Set(hrefs).size;
        });
        assert.equal(duplicateCount,0,'Duplicated destination in Library body');
        assert.equal(await page.locator('main a').count(),32);
        assert.deepEqual(await page.locator('#selected-tucson-findings a').evaluateAll(a=>a.map(n=>n.getAttribute('href'))),
          ['findings.html#f-001','findings.html#f-007','findings.html#f-003','findings.html#f-005']);
        assert.deepEqual(await page.locator('main > section > h2').evaluateAll(nodes=>nodes.map(n=>n.id)),
          ['library-by-region','library-reports','library-reference']);
        const extras=card.getByText(`More ${region === 'tucson' ? 'Tucson' : 'Phoenix'} research`,{exact:true});
        await extras.focus();
        await extras.press('Enter');
        assert.deepEqual(await card.locator('details[open] a').allTextContents(),extraLabels[region]);
        assert.equal(await page.locator('.library-shared a:visible').count(),sharedLinks.length);
        for (const [section,name,target] of sharedLinks) {
          const link=page.getByRole('region',{name:section,exact:true}).getByRole('link',{name,exact:true});
          assert(await link.isVisible());
          assert.equal(await link.getAttribute('href'),target.slice(1));
        }
        await fits();
        const report=sharedLinks.find(([, , target]) => target === first);
        for (const [name,target,scope] of [['Current Edition',edition,card],
          [report[1],first,page.getByRole('region',{name:report[0],exact:true})],
          ['Search Records',search,card],['Funding Records',funding,card]]) {
          await open('/library.html#'+region);
          const route=name === 'Funding Records' ? scope.getByRole('link',{name:/^Funding Records /}) : scope.getByRole('link',{name,exact:true});
          assert.equal(await route.getAttribute('href'),target.slice(1));
          await route.focus();
          assert(await route.evaluate(a=>a.matches(':focus-visible')), 'Link has no visible keyboard focus');
          await route.press('Enter');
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
      const [section,name]=sharedLinks.find(([, , href]) => href === target);
      await noJs.getByRole('region',{name:section,exact:true}).getByRole('link',{name,exact:true}).click();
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
