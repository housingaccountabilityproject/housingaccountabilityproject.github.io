import {execPDF} from './pdf-tools.mjs';
import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {existsSync, readdirSync, mkdirSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {assertReaderContrast} from './reader-contrast.mjs';
import {openNavigation,closeNavigation,followLibraryRoute} from './browser-navigation.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const base = process.env.CITY_TEST_BASE_URL || 'http://127.0.0.1:8768';
const server = process.env.CITY_TEST_BASE_URL ? null : spawn('python3',['-m','http.server','8768','--bind','127.0.0.1'],{cwd:root,stdio:'ignore'});
let browser;
const errors = [];
const pageIds = new Map();
function files(folder, prefix='') {
  return readdirSync(folder,{withFileTypes:true}).flatMap(entry => entry.isDirectory() ? files(folder+'/'+entry.name,prefix+entry.name+'/') : entry.name.endsWith('.html') ? [prefix+entry.name] : []);
}
try {
  for(let i=0;i<40;i++) {
    try {assert((await fetch(base+'/phoenix/projects/moreland.html')).ok);break;}
    catch(error){if(i===39)throw error;await new Promise(resolve=>setTimeout(resolve,100));}
  }
  const executablePath=process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
  browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
  const all = readdirSync(root).filter(name=>name.endsWith('.html')&&!name.startsWith('google')).concat(files(root+'/tucson','tucson/'),files(root+'/phoenix','phoenix/'),files(root+'/reports','reports/'));
  for(const width of [320,1280]) {
    const page=await browser.newPage({viewport:{width,height:950}});
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    for(const path of all) {
      const response=await page.goto(base+'/'+path);
      assert.equal(response.status(),200,path);
      if(path==='phoenix/search.html')await page.waitForURL(base+'/search.html');
      if (/^research-updates-archive(?:-[2-6])?\.html$/.test(path)) {
        await page.waitForURL(base+'/archive-tucson.html#archived-updates');
        assert.equal(await page.locator('main h1').count(),1,path);
        assert(await page.locator('#archived-updates').isVisible(),path);
        continue; // The canonical archive gets the full page checks on its own route.
      }
      assert.equal(await page.locator('main h1').count(),1,path);
      if (path === '404.html') {
        const recovery = page.getByRole('navigation', {name: 'Housing help and research'});
        assert.equal(await page.locator('main h1').innerText(), 'Page not found');
        const paths = await recovery.getByRole('link').evaluateAll(links => links.map(link => link.getAttribute('href')));
        assert.deepEqual(paths, ['/housing-help.html', '/phoenix/housing-help.html', '/library.html', '/search.html']);
        for (const href of paths) {
          const response = await page.request.get(new URL(href, base + '/example/deep/missing').href);
          assert.equal(response.status(), 200, href);
        }
        if (width === 320) pageIds.set(path, new Set(await page.locator('[id]').evaluateAll(nodes => nodes.map(node => node.id))));
        assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), path);
        await assertReaderContrast(page, path);
        continue;
      }
      assert.equal(await page.locator('.hap-menu-head').count(),1,path);
      const footer=page.locator('footer');
      assert.equal(await footer.count(),1,path);
      assert.deepEqual(await footer.locator('.hap-utility a').allTextContents(),path==='index.html'?['About','How we check claims','Contact HAP','Privacy','Updates feed']:['About','Contact','Privacy','Updates feed']);
      assert.equal(await footer.getByRole('link',{name:'About',exact:true}).evaluate(link=>link.pathname),'/about.html');
      await openNavigation(page);
      assert.deepEqual(await page.locator('.hap-primary > *').evaluateAll(nodes=>nodes.map(n=>n.tagName==='DETAILS'?n.querySelector('summary').textContent:n.textContent)),['Regions','Research Library','Research Reports','Search Records','Housing Help']);
      assert.deepEqual(await page.locator('.hap-primary > details').nth(1).locator('a').allTextContents(),['HAP 2026 Year-End Report','Point-in-Time homelessness reports','Tucson Housing Funding and Outcomes','Phoenix Housing Funding and Outcomes','Research Updates','Arizona Housing Research Snapshot (Nov. 14, 2026)','December funding and service reports','Federal homelessness funding court tracker','How we evaluate evidence']);
      assert.deepEqual(await page.locator('.hap-primary > a').evaluateAll(nodes=>nodes.map(a=>a.pathname)),['/library.html','/search.html']);
      const reports=page.locator('.hap-primary > details').nth(1);
      await reports.locator(':scope > summary').click();
      const reportBox=await reports.locator('div').boundingBox();
      assert(reportBox.x>=0 && reportBox.x+reportBox.width<=width+1,path+' Research Reports menu fits at '+width+'px: '+JSON.stringify(reportBox));
      await page.keyboard.press('Escape');
      assert.equal(await reports.getAttribute('open'),null);
      assert(await reports.locator('summary').evaluate(n=>n===document.activeElement));
      await closeNavigation(page);
      if(width===320)pageIds.set(path,new Set(await page.locator('[id]').evaluateAll(nodes=>nodes.map(node=>node.id))));
      assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),`${path} overflow at ${width}`);
      await assertReaderContrast(page,path);
    }
    const appearance=[];
    for(const path of ['index.html','tucson/index.html','phoenix/index.html']) {
      await page.goto(base+'/'+path);
      const image=page.locator('.city-landscape img');
      if(path!=='index.html')await page.locator('.mockgroup').filter({has:image}).locator(':scope > summary').click();
      assert(await image.isVisible(),`${path}: visible landscape`);
      assert(await image.evaluate(node=>node.complete&&node.naturalWidth===1983),`${path}: landscape loaded`);
      assert.equal(await image.evaluate(node=>getComputedStyle(node).opacity),'1');
      assert.equal(await image.getAttribute('alt'),'');
      assert((await image.boundingBox()).height>=95,`${path}: landscape has space of its own`);
    }
    for(const path of ['tucson/index.html','phoenix/index.html']) {
      await page.goto(base+'/'+path);
      appearance.push(await page.evaluate(()=>({body:getComputedStyle(document.body).backgroundColor,font:getComputedStyle(document.body).fontFamily,heading:getComputedStyle(document.querySelector('h1')).fontFamily,nav:getComputedStyle(document.querySelector('.hap-menu-head')).backgroundColor})));
      assert.equal(await page.locator('.city-learning-grid>a').count(),4);
      assert.deepEqual(await page.locator('.mockhero nav a').allTextContents(),['Projects','Funding','Questions','Browse the evidence']);
      const overviewDate=page.locator('[data-overview-snapshot]').filter({has:page.locator('time')});
      assert.equal(await overviewDate.count(),1,'one overview snapshot date block');
      assert(await overviewDate.isVisible());
      assert.equal(await page.locator('.city-about').getAttribute('open'),null);
      assert.equal(await page.locator('#guide-findings,#guide-projects,#guide-questions,#guide-sources').count(),4);
      assert.equal(await page.locator('.city-project-grid>.city-project-card').count(),2);
      assert.equal(await page.locator('.city-stage-grid>li').count(),4);
      await openNavigation(page);
      await page.locator('.hap-primary .hap-dropdown').first().locator('summary').click();
      const menu=await page.locator('.hap-primary .hap-dropdown').first().locator('div').boundingBox();
      assert(menu.x>=0&&menu.x+menu.width<=width,`${path}: resources menu fits the viewport`);
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'Show all research',exact:true}).click();
      assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),`${path}: expanded research fits ${width}`);
      await page.locator('.city-funding-explainer>summary').click();
      await page.locator('.city-stage-grid summary').first().focus();
      await page.keyboard.press('Enter');
      assert.notEqual(await page.locator('.city-stage-grid details').first().getAttribute('open'),null);
      assert((await page.locator('.city-stage-note').textContent()).includes('not a guaranteed sequence'));
    }
    assert.deepEqual(appearance[0],appearance[1],'both cities share a theme');
    await openNavigation(page);
    await page.locator('.hap-primary .hap-dropdown').first().locator('summary').click();
    await page.locator('.hap-primary').getByRole('link',{name:'Tucson & Pima County',exact:true}).click();
    assert(page.url().endsWith('/tucson.html'));
    await followLibraryRoute(page,'tucson','Overview');
    assert(page.url().endsWith('/tucson/index.html'));
    await openNavigation(page);
    await followLibraryRoute(page,'tucson','Search');
    await page.waitForLoadState('load');
    await page.waitForFunction(()=>document.querySelector('#count')?.textContent.includes('indexed records'));
    await page.getByLabel('Search by keyword, amount, address, or ID',{exact:true}).fill('"El Portal"');
    await page.getByRole('button',{name:'Search',exact:true}).click();
    assert(await page.locator('#groups article').count()>0,`El Portal results at ${page.url()}: ${await page.locator('#count').innerText()}`);
    await page.locator('#clear').click();
    assert.equal(await page.locator('#q').inputValue(),'');
    await openNavigation(page);
    await page.locator('.hap-primary .hap-dropdown').first().locator('summary').click();
    await page.locator('.hap-primary').getByRole('link',{name:'Phoenix & Maricopa County',exact:true}).click();
    assert(page.url().endsWith('/phoenix.html'));
    await followLibraryRoute(page,'phoenix','Overview');
    assert(page.url().endsWith('/phoenix/index.html'));
    await openNavigation(page);
    await followLibraryRoute(page,'phoenix','Funding');
    await page.locator('[data-view="funding"][aria-pressed="true"]').waitFor();
    await openNavigation(page);
    await followLibraryRoute(page,'phoenix','Sources');
    await page.locator('[data-view="source"][aria-pressed="true"]').waitFor();
    await page.locator('#source-program').selectOption('home');
    await page.locator('#source-format').selectOption('dataset-metadata');
    const hud=page.locator('#source-agency option[value="hud"]');
    const catalog=page.locator('#source-agency option[value="data-gov"]');
    assert((await hud.textContent()).endsWith('(2)'));
    assert((await catalog.textContent()).endsWith('(1)'));
    await page.locator('#source-agency').selectOption('hud');
    assert((await page.locator('#source-year option[value="2026"]').textContent()).endsWith('(1)'));
    await page.getByRole('button',{name:'Clear filters',exact:true}).click();
    await page.getByRole('searchbox').fill('Moreland');
    assert(await page.locator('.record-card:visible mark').count()>0);
    assert((await page.locator('.record-card:visible .search-why').first().textContent()).includes('Matched in:'));
    assert.deepEqual(await page.evaluate(() => {
      const root=document.createElement('div');
      const original='The oﬃce — café <img src=x onerror=alert(1)>';
      root.textContent=original;
      window.HAPSearchText.highlight(root,window.HAPSearchText.tokens('office café "<img src=x onerror=alert(1)>"'));
      const result={same:root.textContent===original,marks:root.querySelectorAll('mark').length,images:root.querySelectorAll('img').length};
      window.HAPSearchText.clear(root);result.cleared=root.querySelectorAll('mark').length===0&&root.textContent===original;
      return result;
    }),{same:true,marks:3,images:0,cleared:true});
    await openNavigation(page);
    await followLibraryRoute(page,'phoenix','Projects');
    await page.getByRole('searchbox').fill('Moreland');
    const morelandRecord=page.locator('#project-moreland').getByRole('link',{name:'Read the record for The Moreland',exact:true});
    assert.equal(await morelandRecord.getAttribute('href'),'projects/moreland.html');
    await morelandRecord.click();
    assert(page.url().endsWith('/phoenix/projects/moreland.html'));
    assert((await page.locator('#phase-i').textContent()).includes('$43.1 million'));
    assert((await page.locator('#phase-ii').textContent()).includes('up to $10 million'));
    const appendix = page.locator('#sources details').filter({hasText:'not to use that as completed Phase I units'});
    await appendix.locator('summary').click();
    assert(await appendix.getByText('The combined 237 apartments describe planned scope', {exact:false}).isVisible());
    assert((await page.locator('#sources').textContent()).includes('PHX-EXT-PROJECT-002'));
    await page.locator('#evidence-needed').getByRole('link',{name:'Payment evidence',exact:true}).click();
    assert(page.url().endsWith('#need-question-overview-03'));
    if(width===1280) {
      for(const path of ['tucson/index.html','phoenix/index.html','phoenix/projects/moreland.html','search.html','phoenix/records.html']) {
        await page.goto(base+'/'+path);await page.evaluate(()=>document.body.style.zoom='2');
        assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),`${path} 200% zoom`);
      }
    }
    await page.goto(base+'/tucson/index.html#about');
    const story=page.getByRole('link',{name:'Read Our Story',exact:true});
    await story.waitFor({state:'visible'});
    await assertReaderContrast(page,`Read Our Story at ${width}: normal`);
    await story.hover();
    await assertReaderContrast(page,`Read Our Story at ${width}: hover`);
    await page.mouse.move(0,0);
    await story.focus();
    assert(await story.evaluate(link=>link===document.activeElement));
    await assertReaderContrast(page,`Read Our Story at ${width}: focus`);
    await page.close();
    console.log(`PASS shared theme, ${all.length} pages, learning paths, city navigation and search journeys at ${width}.`);
  }
  const editorial=JSON.parse(readFileSync(root+'/data/city-reader-guide.json','utf8'));
  function links(value){
    if(Array.isArray(value))return value.flatMap(links);
    if(value&&typeof value==='object')return Object.entries(value).flatMap(([key,item])=>(key==='href'||key.endsWith('_href'))?[item]:links(item));
    return [];
  }
  for(const target of new Set(links(editorial))){
    const url=new URL(target,'https://hap.test/');
    const ids=pageIds.get(url.pathname.slice(1));
    assert(ids,`guide destination: ${target}`);
    if(url.hash)assert(ids.has(decodeURIComponent(url.hash.slice(1))),`guide anchor: ${target}`);
  }
  for(const path of ['tucson/index.html','phoenix/index.html']) {
    const page=await browser.newPage({viewport:{width:390,height:900}});
    await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    await page.goto(base+'/'+path);
    const first=await page.locator('.mockhero nav a').first().boundingBox();
    assert(first.y+first.height<=900,`${path}: a learning path is visible on a phone's opening screen`);
    const state=()=>page.locator('.mockgroup,.city-about,.city-stage-grid details').evaluateAll(nodes=>nodes.map(node=>node.open));
    const before=await state();
    await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
    assert((await state()).every(Boolean));
    await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
    assert.deepEqual(await state(),before,'print restores optional-reading state');
    await page.close();
  }
  for(const [path,id] of [['tucson/index.html','latest-updates'],['phoenix/index.html','PHX-WEB-009']]) {
    const page=await browser.newPage();
    await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    await page.goto(base+'/'+path+'#'+id);
    assert(await page.locator('#'+id).isVisible(),`${id}: saved link reveals research`);
    await page.locator('.mockgroup').filter({has:page.locator('#'+id)}).locator(':scope > summary').click();
    assert(await page.locator('#'+id).isHidden());
    await page.evaluate(id=>{const a=document.createElement('a');a.href='#'+id;a.id='repeat-library-link';a.textContent='Read the same record';document.querySelector('main').prepend(a)},id);
    await page.locator('#repeat-library-link').click();
    assert(await page.locator('#'+id).isVisible(),`${id}: repeated link reveals research`);
    await page.close();
  }
  const noScript=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:900}});
  await noScript.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  const plain=await noScript.newPage();
  await plain.goto(base+'/');
  assert(await plain.locator('.hap-menu-toggle').isHidden());
  assert.equal(await plain.locator('.city-menu-close').count(),0,'the shared menu needs no drawer close control');
  assert(await plain.getByRole('navigation',{name:'Main menu',exact:true}).isVisible());
  assert.equal(await plain.locator('.city-home-hero .help-quick-entry, .city-home-hero .help-task-jumps, .city-home-hero a[href*="about.html"], .city-home-hero a[href*="search.html"]').count(),0);
  assert.equal(await plain.locator('.year-open a').getAttribute('href'),'reports/2026-year-end.html');
  assert.equal(await plain.locator('#hap-motto em').textContent(),'“Public Funding Deserves Public Understanding”');
  await plain.locator('footer').getByRole('link',{name:'About',exact:true}).click();
  assert.equal(new URL(plain.url()).pathname,'/about.html');
  assert(await plain.locator('main h1').isVisible(),'About opens without JavaScript');
  await plain.goto(base+'/phoenix/index.html');
  await plain.locator('.city-evidence-library>summary').click();
  assert(await plain.locator('#PHX-WEB-009').isVisible(),'full findings are available without JavaScript');
  await plain.goto(base+'/housing-projects.html');
  assert.equal(await plain.locator('[data-catalog-entry]:visible').count(),21);
  await plain.locator('#project-pub-001 .city-project-details>summary').click();
  assert(await plain.locator('#project-pub-001 .limit').isVisible());
  await noScript.close();
  console.log('PASS landscape loading, phone entry paths, guide links, funding-stage disclosures, saved/repeated research links, print restoration and reading without JavaScript.');
  const page=await browser.newPage();
  await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  await page.goto(base+'/phoenix/projects/moreland.html');
  mkdirSync('/tmp/hap-search-print',{recursive:true});
  await page.pdf({path:'/tmp/hap-search-print/moreland-project-file.pdf',format:'Letter',tagged:true});
  const pdf=execPDF('pdftotext',['/tmp/hap-search-print/moreland-project-file.pdf','-'],{encoding:'utf8'}).replace(/\s+/g,' ');
  for(const term of ['132 planned apartments','105 planned apartments','$43.1 million','up to $10 million','up to 54'])assert(pdf.includes(term),term);
  await page.goto(base+'/phoenix/index.html');
  await page.pdf({path:'/tmp/hap-search-print/phoenix-overview-guide.pdf',format:'Letter',tagged:true});
  const overviewPdf=execPDF('pdftotext',['/tmp/hap-search-print/phoenix-overview-guide.pdf','-'],{encoding:'utf8'}).replace(/\s+/g,' ');
  for(const term of ['Four records. Four different meanings.','PHX-WEB-009','$43.1 million','Neither amount is total City assistance'])assert(overviewPdf.includes(term),term);
  assert.equal(await page.locator('.mockgroup[open]').count(),0,'real PDF restores the closed research disclosures');
  await page.goto(base+'/phoenix/corrections.html');
  assert((await page.locator('.correction-empty').textContent()).includes('No correction entries'));
  assert.equal(await page.locator('.correction-entry').count(),0);
  await page.close();
  assert.deepEqual(errors,[]);
  console.log('PASS Moreland PDF and honest empty correction history. These automated checks are not a participant usability study.');
} finally {await browser?.close();server?.kill();}
