import { execPDF } from '../../scripts/pdf-tools.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { verifyPhoenixFundingScopeInCi } from './phoenix-funding-scope.mjs';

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
  await run('phoenix-funding-years', async () => {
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
    await page.locator('#query').fill('PHX-WEB-028');await page.locator('#query').press('Enter');
    assert.equal(await count(),0,'Phoenix Manor remains outside the Funding-year category');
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
    await page.getByRole('button',{name:/Back to search/}).click();
    await select('all').press('Enter');
    const snippets=[
      ['PHX-WEB-039',['2021 HOME funds','2022 federal LIHTC award']],
      ['PHX-WEB-040',['FY2022 HOME funds','2022 4% LIHTC award']],
      ['PHX-WEB-043',['2021 HOME funds','available to the call-for-interest round']],
      ['PHX-WEB-049',['2021 HOME funds','available to the call-for-interest round']],
      ['PHX-WEB-028',['2023 4% award','not grant dollars or spending']],
    ];
    for(const [id,phrases] of snippets){
      await page.locator('#query').fill(id);await page.locator('#query').press('Enter');
      assert.equal(await count(),1,id+' exact source-backed result');
      const row=page.locator(`#results [data-record-key="phoenix:${id}"]`);
      const text=clean(await row.innerText());
      for(const phrase of phrases)assert(text.includes(phrase),id+' search snippet preserves '+phrase);
      assert.equal(await row.locator('.record-id').getAttribute('href'),`https://housingaccountabilityproject.org/phoenix/records.html#${id}`);
    }
    cases['phoenix-funding-years-pdf']='PASS';
  });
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
