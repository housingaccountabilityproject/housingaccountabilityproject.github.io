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
    ['Understand the research','Phoenix median gross rent estimate','/phoenix/records.html#PHX-WEB-026'],
    ['Understand the research','Census ACS table B25064 and source notes','/phoenix/records.html#source-PHX-CITY-007'],
    ['Understand the research','Corrections & History','/research.html#corrections-history'],
    ['Understand the research','Tucson glossary','/glossary.html'],
    ['Understand the research','Phoenix glossary','/phoenix/glossary.html'],
  ];
  const contextPaths = {
    tucson:['research-updates.html','findings.html','tucson/index.html'],
    phoenix:['phoenix/capital-fund.html','phoenix/comparisons.html','phoenix/index.html'],
  };
  const decemberReports = [
    ['Point-in-Time homelessness counts — historical charts and original reports','point-in-time.html'],
    ['Funding decisions, service reports and policy records','december-evidence.html'],
  ];
  const officialRecords = [
    ['Search city records','https://publicrecordssearch.phoenix.gov/'],
    ['Request city records','https://cityofphoenixaz.govqa.us/WEBAPP/_rs/supporthome.aspx'],
    ['Search board documents','https://www.maricopa.gov/324/Board-of-Supervisors-Meeting-Information'],
    ['Request county records','https://www.maricopa.gov/4214/Public-Records'],
    ['department records directory','https://www.phoenix.gov/administration/departments/communications/programs/public-records.html'],
    ['City Clerk search tips','https://www.phoenix.gov/administration/departments/cityclerk/programs-services/search-public-records/tips.html'],
    ['City financial reports','https://www.phoenix.gov/administration/departments/finance/financial-reporting.html'],
    ['Phoenix Online Checkbook','https://phoenixaz.opengov.com/transparency'],
    ['Permits, inspections and occupancy records','https://www.phoenix.gov/administration/departments/pdd/tools-resources.html'],
    ['Maricopa County Assessor','https://mcassessor.maricopa.gov/'],
    ['Maricopa County Recorder','https://recorder.maricopa.gov/recorder/'],
    ['602-262-6811','tel:+16022626811'],
    ['602-506-3406','tel:+16025063406'],
    ['City records directory','#city-records-directory'],
  ];
  for (const [region, edition, first, browse, funding] of [
    ['tucson','/tucson.html','/reports/tucson-housing-funding-outcomes-2026.html','Browse Tucson & Pima County','/funding-explorer.html'],
    ['phoenix','/phoenix.html','/phoenix/inaugural-report.html','Browse Phoenix & Maricopa County','/phoenix/records.html#view-funding'],
  ]) {
    await run(region, async () => {
      for (const width of [320,390,768,1024,1440]) {
        await page.setViewportSize({width,height:850});
        await open('/library.html#'+region);
        await fits();
        const card=page.locator('#'+region);
        const current=card.getByRole('link',{name:browse,exact:true});
        assert.equal(await current.getAttribute('href'),edition.slice(1));
        assert.equal(await page.locator('.library-task-grid').count(),0);
        const search=page.getByRole('link',{name:'Search records',exact:true});
        assert.equal(await search.count(),1);
        assert.equal(await search.getAttribute('href'),'/search.html');
        assert.equal(await card.getByRole('link',{name:'Research Archive',exact:true}).getAttribute('href'),'archive-'+region+'.html');
        const duplicateCount=await page.locator('main a').evaluateAll(nodes=>{
          const hrefs=nodes.map(a=>a.getAttribute('href'));
          return hrefs.length-new Set(hrefs).size;
        });
        assert.equal(duplicateCount,0,'Duplicated destination in Library body');
        assert.deepEqual(await page.locator('.hap-choice a:not(.hap-action)').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href'))),
          ["search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22EFSP%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D", "search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22%5C%22Operating%20Fund%5C%22%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D", "december-evidence.html#archive"], 'two exact Search filters and archive');
        assert.equal(await page.locator('main a:not(.hap-choice a:not(.hap-action)):not(#official-phoenix-records a):not(#official-tucson-records a):not([href="https://housing.az.gov/sites/default/files/2026-12/ADOH%202027%20Q1%20Reports.pdf"]):not([href="funding-explorer.html#adoh-q1-2027-tucson"]):not([href="phoenix/records.html#adoh-q1-2027-phoenix"])').count(),26,
          'Library navigation, evidence and reference destinations');
        assert.deepEqual(await page.locator('main a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')).filter(href=>href==='https://housing.az.gov/sites/default/files/2026-12/ADOH%202027%20Q1%20Reports.pdf'||href==='funding-explorer.html#adoh-q1-2027-tucson'||href==='phoenix/records.html#adoh-q1-2027-phoenix')),
          ['https://housing.az.gov/sites/default/files/2026-12/ADOH%202027%20Q1%20Reports.pdf','funding-explorer.html#adoh-q1-2027-tucson','phoenix/records.html#adoh-q1-2027-phoenix'], 'exact three reviewed ADOH Library destinations');
        await page.locator('details:has(> #official-phoenix-records) > summary').press('Enter');
        const guide=page.locator('#official-phoenix-records');
        assert(await guide.isVisible());
        assert.deepEqual(await guide.locator('a').evaluateAll(nodes=>nodes.map(a=>[a.textContent,a.getAttribute('href')])),officialRecords);
        assert.equal(await guide.locator('iframe').count(),0,'External database stays outside HAP');
        assert.match(await guide.innerText(),/access challenge. Parcel search remains unverified. For parcel search help, call the Maricopa County Assessor at 602-506-3406/);
        assert.match(await guide.innerText(),/RES22411 becomes 22411/);
        assert.match(await guide.innerText(),/does not establish a closing or payment/);
        await page.locator('details:has(> #official-tucson-records) > summary').press('Enter');
        const local=page.locator('#official-tucson-records');
        assert(await local.isVisible());
        assert.match(await local.innerText(),/posting date of the signed contract/);
        assert.deepEqual(await local.locator('a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href'))),
          ['https://tucsonaz.hylandcloud.com/221agendaonline','https://www.tucsonaz.gov/Departments/Clerks/Public-Records',
           'https://www.pima.gov/contracts','https://pimacountyaz.mycusthelp.com/WEBAPP/_rs/supporthome.aspx']);
        await fits();
        const rent = page.locator('#rent-affordability-data');
        assert.deepEqual(await rent.getByRole('link').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),
          ['phoenix/records.html#PHX-WEB-026','phoenix/records.html#source-PHX-CITY-007']);
        assert.deepEqual(await page.locator('#selected-tucson-findings a').evaluateAll(a=>a.map(n=>n.getAttribute('href'))),
          ['findings.html#f-001','findings.html#f-007','findings.html#f-003','findings.html#f-005']);
        assert.deepEqual(await page.locator('main > section > h2').evaluateAll(nodes=>nodes.map(n=>n.id)),
          ['library-by-region','library-reports','library-reference','']);
        const recent=page.getByRole('region',{name:'Historical counts and recent evidence',exact:true});
        assert.equal(await recent.getByRole('heading',{level:2}).innerText(),'Historical counts and recent evidence');
        assert.deepEqual(await page.locator('section[aria-label="Historical counts and recent evidence"] a, .hap-choice .hap-action').evaluateAll(nodes=>nodes.map(n=>[n.textContent,n.getAttribute('href')])),
          [...decemberReports].reverse(),'exactly the two approved December report destinations');
        for(const [name,target]of decemberReports){
          const link=(target==='december-evidence.html'?page.locator('.hap-choice'):recent).getByRole('link',{name,exact:true});
          assert(await link.isVisible());
          await link.focus();
          assert(await link.evaluate(a=>a.matches(':focus-visible')),'New report link has visible keyboard focus');
          await link.press('Enter');
          await page.waitForURL(origin+'/'+target);
          await fits();
          await open('/library.html#'+region);
        }
        assert.equal(await card.locator('details').count(),0);
        const regional=card.getByRole('link',{name:'Search this region',exact:true});
        await regional.press('Enter');
        await page.locator('#groups article.card').first().waitFor();
        assert.equal(await page.locator('#region').inputValue(),browse.slice(7));
        await open('/library.html#'+region);
        assert.equal(await page.locator('.library-shared:not(#official-phoenix-records) a:visible').count(),sharedLinks.length);
        for (const [section,name,target] of sharedLinks) {
          const link=page.getByRole('region',{name:section,exact:true}).getByRole('link',{name,exact:true});
          assert(await link.isVisible());
          assert.equal(await link.getAttribute('href'),target.slice(1));
        }
        await fits();
        const report=sharedLinks.find(([, , target]) => target === first);
        const enter=async (route,target)=>{
          assert.equal(await route.evaluate(a=>a.href), origin+target);
          await route.focus();
          assert(await route.evaluate(a=>a.matches(':focus-visible')), 'Link has no visible keyboard focus');
          await route.press('Enter');
          await page.waitForURL(origin+target);
        };
        for (const [name,target,scope] of [[browse,edition,card],
          [report[1],first,page.getByRole('region',{name:report[0],exact:true})],
          ['Search records','/search.html',page]]) {
          await open('/library.html#'+region);
          await enter(scope.getByRole('link',{name,exact:true}),target);
        }
        assert.equal(await page.locator('#region').inputValue(),'');
        assert.equal(await page.locator('#type').inputValue(),'');
        // All four collections remain reachable via the earlier overview.
        await open('/library.html#'+region);
        await card.getByRole('link',{name:'Research Archive',exact:true}).press('Enter');
        await page.waitForURL(origin+'/archive-'+region+'.html');
        const context=page.getByRole('navigation',{name:'Sources and context'});
        assert.deepEqual(await context.locator('a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href'))),contextPaths[region]);
        await enter(context.getByRole('link',{name:'Historical methods and regional context'}),'/'+region+'/index.html');
        const hero=page.locator('.mockhero nav');
        await hero.waitFor();
        const paths=region==='tucson'
          ? ['/housing-projects.html',funding,'/questions-records.html','/evidence.html#sources-section']
          : ['/phoenix/projects.html',funding,'/phoenix/questions.html','/phoenix/records.html'];
        const topics=['Projects','Funding','Questions','Browse the evidence'];
        for(const [i,name] of topics.entries()){
          const link=(i===3?page.locator('.mocksources'):hero).getByRole('link',{name,exact:true});
          assert(await link.isVisible(),name);
          assert.equal(await link.evaluate(a=>a.href),origin+paths[i]);
        }
        await enter(hero.getByRole('link',{name:'Funding',exact:true}),funding);
        await open('/library.html#'+region);
        assert.equal(new URL(page.url()).hash,'#'+region);
        assert.equal(await card.getAttribute('id'),region);
      }
    });
  }
  await run('overview-bookmarks', async () => {
    for(const [region,id] of [['tucson','methodology'],['phoenix','PHX-WEB-002']]) {
      await open('/'+region+'/index.html#'+id);
      await page.waitForFunction(id=>document.activeElement.id===id,id);
      assert(await page.locator('#'+id).isVisible());
      await page.keyboard.press('Tab');
      assert(await page.evaluate(id=>{
        const start=document.getElementById(id), next=document.activeElement;
        return start.contains(next) || !!(start.compareDocumentPosition(next)&Node.DOCUMENT_POSITION_FOLLOWING);
      },id));
    }
  });
  await run('december-collections', async () => {
    await page.setViewportSize({width:390,height:850});
    const all = new Set();
    for(const [day, count, areas] of [
      ['original',171,['archive','tucson','phoenix','shared']],
      ['2026-12-29',100,['dec29-evidence','dec29-additional-sources']],
      ['2026-12-30',91,['dec30-evidence','dec30-housing-evidence']],
    ]) {
      await open('/december-evidence.html');
      const ids = await page.evaluate(areas => areas.flatMap(id =>
        Array.from(document.getElementById(id).querySelectorAll(
          id==='archive' ? ':scope > article' : 'article:not([id^="update-"])'), a=>a.id)), areas);
      assert.equal(ids.length,count);
      ids.forEach(id => all.add(id));
      await page.locator('a[data-filter="'+day+'"]').press('Enter');
      await page.locator('#groups .card').first().waitFor();
      assert.equal(await page.locator('#active-filters [data-collection]').getAttribute('data-collection'),day);
      assert.equal(await page.locator('#added').count(),0);
      assert.equal(await page.inputValue('#year'),'');
      const expected = await page.evaluate(ids => window.HAP_UNIFIED_RECORDS
        .filter(row=>ids.includes(row.id)).map(row=>row.key), ids);
      assert.equal(expected.length,count);
      await page.selectOption('#page-size','50');
      const seen = [];
      while(seen.length<count){
        seen.push(...await page.locator('#groups .card').evaluateAll(cards=>cards.map(c=>c.dataset.recordKey)));
        if(await page.isDisabled('#next')) break;
        await page.locator('#next').press('Enter');
      }
      assert.deepEqual(seen.sort(),expected.sort());
      assert(await page.isDisabled('#next'));
      const card = page.locator('#groups [data-open]').first();
      const key = await card.getAttribute('data-open');
      await card.press('Enter');
      await page.locator('#record-title').waitFor();
      await page.goBack();
      await page.waitForFunction(key=>document.activeElement.dataset.open===key,key);
      assert.equal(await page.locator('#active-filters [data-collection]').getAttribute('data-collection'),day);
      assert.equal(await page.locator('#added').count(),0);
      await fits();
    }
    assert.equal(all.size,362);
    await open('/december-evidence.html');
    await page.locator('a[data-filter="december"]').press('Enter');
    await page.waitForSelector('[data-collection="december"]');
    assert.equal(parseInt(await page.innerText('#count')),362);
    await page.locator('[data-collection]').press('Enter');
    const counts=await page.evaluate(()=>{
      const core=window.HAP_UNIFIED_RECORDS;
      const ids=core.filter(r=>r.type==='Questions');
      return [core.length,window.HAP_PUBLIC_PASSAGES.cards.length,ids.length,
        ids.filter(r=>r.region==='Tucson & Pima County').length,
        ids.filter(r=>r.region==='Phoenix & Maricopa County').length,
        ids.filter(r=>/^Q-0(38|39|40)$/.test(r.id)).map(r=>r.id).sort()];
    });
    assert.deepEqual(counts,[2523,128,40,27,13,['Q-038','Q-039','Q-040']]);
    assert.equal(parseInt(await page.innerText('#count')),2648+3);
  });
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
