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
  const extraLabels = {
    tucson: ['Research Updates','Findings','Earlier Regional Overview'],
    phoenix: ['Capital Fund Guide','Comparisons','Earlier Regional Overview'],
  };
  const decemberReports = [
    ['Point-in-Time homelessness counts — historical charts and original reports','point-in-time.html'],
    ['Funding decisions, service reports and policy records','december-evidence.html'],
  ];
  const officialRecords = [
    ['City Clerk Public Records Search','https://publicrecordssearch.phoenix.gov/'],
    ['department records directory','https://www.phoenix.gov/administration/departments/communications/programs/public-records.html'],
    ['City Clerk search tips','https://www.phoenix.gov/administration/departments/cityclerk/programs-services/search-public-records/tips.html'],
    ['City financial reports','https://www.phoenix.gov/administration/departments/finance/financial-reporting.html'],
    ['Phoenix Online Checkbook','https://phoenixaz.opengov.com/transparency'],
    ['Permits, inspections and occupancy records','https://www.phoenix.gov/administration/departments/pdd/tools-resources.html'],
    ['Maricopa County Assessor','https://mcassessor.maricopa.gov/'],
    ['Maricopa County Recorder','https://recorder.maricopa.gov/recorder/'],
    ['602-262-6811','tel:+16022626811'],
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
        assert.equal(await page.locator('main a:not(.hap-choice a:not(.hap-action)):not(#official-phoenix-records a):not([href="https://housing.az.gov/sites/default/files/2026-12/ADOH%202027%20Q1%20Reports.pdf"]):not([href="funding-explorer.html#adoh-q1-2027-tucson"]):not([href="phoenix/records.html#adoh-q1-2027-phoenix"])').count(),25,
          'Preserve all original Library destinations');
        assert.deepEqual(await page.locator('main a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')).filter(href=>href==='https://housing.az.gov/sites/default/files/2026-12/ADOH%202027%20Q1%20Reports.pdf'||href==='funding-explorer.html#adoh-q1-2027-tucson'||href==='phoenix/records.html#adoh-q1-2027-phoenix')),
          ['https://housing.az.gov/sites/default/files/2026-12/ADOH%202027%20Q1%20Reports.pdf','funding-explorer.html#adoh-q1-2027-tucson','phoenix/records.html#adoh-q1-2027-phoenix'], 'exact three reviewed ADOH Library destinations');
        const guide=page.locator('#official-phoenix-records');
        assert.deepEqual(await guide.locator('a').evaluateAll(nodes=>nodes.map(a=>[a.textContent,a.getAttribute('href')])),officialRecords);
        assert.equal(await guide.locator('iframe').count(),0,'External database stays outside HAP');
        assert.match(await guide.innerText(),/RES22411 becomes 22411/);
        assert.match(await guide.innerText(),/does not establish a closing or payment/);
        const rent = page.locator('#rent-affordability-data');
        assert.deepEqual(await rent.getByRole('link').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),
          ['phoenix/records.html#PHX-WEB-026','phoenix/records.html#source-PHX-CITY-007']);
        assert.deepEqual(await page.locator('#selected-tucson-findings a').evaluateAll(a=>a.map(n=>n.getAttribute('href'))),
          ['findings.html#f-001','findings.html#f-007','findings.html#f-003','findings.html#f-005']);
        assert.deepEqual(await page.locator('main > section > h2').evaluateAll(nodes=>nodes.map(n=>n.id)),
          ['library-by-region','official-phoenix-records-title','library-reports','library-reference','']);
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
        const extras=card.getByText(`More ${region === 'tucson' ? 'Tucson' : 'Phoenix'} research`,{exact:true});
        await extras.focus();
        await extras.press('Enter');
        assert.deepEqual(await card.locator('details[open] a').allTextContents(),extraLabels[region]);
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
        await extras.press('Enter');
        await enter(card.getByRole('link',{name:'Earlier Regional Overview',exact:true}),'/'+region+'/index.html');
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
