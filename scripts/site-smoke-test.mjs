import { chromium } from 'playwright';
import {localPageUrl,routeLocalRequest} from './browser-test-url.mjs';
import { mkdir } from 'node:fs/promises';

const tests = ['tucson/index.html','library.html','funding-explorer.html','housing-projects.html','questions-records.html','evidence.html'];
const failures = [];
const browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
await mkdir('site-qa-screenshots',{recursive:true});
for (const width of [390,1280]) {
  const page = await browser.newPage({viewport:{width,height:800},deviceScaleFactor:1});
  await page.route(/^https?:/, routeLocalRequest);
  const errors = [];
  page.on('pageerror',err=>errors.push(err.message));
  for(const path of tests) {
    const url=localPageUrl(path);
    const response=await page.goto(url,{waitUntil:'load'});
    const metrics=await page.evaluate(()=>({
      documentWidth:document.documentElement.scrollWidth,
      viewportWidth:document.documentElement.clientWidth,
      headingCount:document.querySelectorAll('h1').length,
      mainCount:document.querySelectorAll('main').length,
      mainMenus:document.querySelectorAll('.hap-primary').length
    }));
    if(metrics.documentWidth>metrics.viewportWidth+2)failures.push(`${path} horizontal overflow at ${width}: ${JSON.stringify(metrics)}`);
    if(metrics.headingCount!==1||metrics.mainCount!==1||metrics.mainMenus!==1) failures.push(`${path} unexpected page structure ${JSON.stringify(metrics)}`);
    if(errors.length)failures.push(`${path} JS errors ${errors.join('; ')}`);
    await page.screenshot({path:`site-qa-screenshots/${path.replaceAll('/','-').replace('.html','')}-${width}.png`,fullPage:true});
    console.log('Rendered',path,width,JSON.stringify(metrics));
  }
  for (const [path, href] of [['tucson/index.html','../evidence.html#sources-section'],['phoenix/index.html','records.html']]) {
    await page.goto(localPageUrl(path),{waitUntil:'load'});
    const evidence = page.getByRole('link',{name:'Browse the evidence',exact:true}).and(page.locator('.mocksources a'));
    if (!await evidence.isVisible() || await evidence.getAttribute('href') !== href)
      failures.push(`${path} evidence link missing or misdirected at ${width}`);
  }
  for (const [path, query] of [['evidence.html','#search'],['phoenix/records.html','#record-query']]) {
    await page.goto(localPageUrl(path),{waitUntil:'load'});
    const hero = page.locator('.regional-evidence-hero');
    const search = hero.getByRole('link',{name:'Search the evidence',exact:true});
    if (!await search.isVisible() || await search.getAttribute('href') !== query || !await page.locator(query).isVisible())
      failures.push(`${path} search shortcut missing or broken at ${width}`);
    if (!await hero.getByRole('link',{name:'Sources & methods',exact:true}).isVisible() ||
        !await page.locator('.regional-evidence-guide > summary').isVisible())
      failures.push(`${path} source guidance missing at ${width}`);
  }
  for (const [path, query, card] of [['questions-records.html','#catalog-search','#q-001'],['phoenix/questions.html','#connection-query','#need-question-overview-01']]) {
    await page.goto(localPageUrl(path),{waitUntil:'load'});
    const hero = page.locator('.regional-questions-ready .regional-evidence-hero');
    const first = page.locator(card);
    if (await hero.locator('h1').textContent() !== 'Questions & Records' ||
        !await page.locator(query).isVisible() || !await first.getByText('What we know',{exact:true}).isVisible() ||
        !await first.getByText('Read the record',{exact:true}).isVisible())
      failures.push(`${path} shared Questions & Records layout missing at ${width}`);
  }
  // The dashboard is inside collapsed reading details on the normal landing view.
  // Deep-link to it so the date is checked and captured in the rendered panel.
  await page.goto(localPageUrl('tucson/index.html')+'#dashboard',{waitUntil:'load'});
  const dashboard=page.locator('#dashboard');
  const heading=dashboard.locator('.dash-heading');
  await heading.waitFor({state:'visible'});
  const dateLayout=await heading.evaluate(el=>{
    const times=[...el.closest('#dashboard').querySelectorAll('time')];
    const stamp=el.querySelector('.dash-stamp');
    const title=el.querySelector('h2');
    const date=stamp?.querySelector('time');
    const value=date?.getAttribute('datetime')||'';
    const expected=/^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'))
      : '';
    const sr=stamp?.getBoundingClientRect(),tr=title?.getBoundingClientRect();
    return {count:times.length,inStamp:times.length===1&&times[0]===date,visibleText:!!expected&&date.textContent.trim()===expected,
      labeled:stamp?.textContent.includes('Historical inventory check'),fits:!!sr&&sr.left>=0&&sr.right<=innerWidth,
      rightDesktop:!!sr&&!!tr&&sr.left>tr.left&&sr.top<tr.bottom,
      stackedMobile:!!sr&&!!tr&&sr.top>=tr.bottom};
  });
  if(!dateLayout.inStamp||!dateLayout.visibleText||!dateLayout.labeled||!dateLayout.fits||!(width>760?dateLayout.rightDesktop:dateLayout.stackedMobile))
    failures.push(`Tucson dashboard date must be singular, labeled and in its responsive stamp at ${width}: ${JSON.stringify(dateLayout)}`);
  await heading.screenshot({path:`site-qa-screenshots/tucson-dashboard-date-${width}.png`});
  console.log('Tucson dashboard date',width,JSON.stringify(dateLayout));
  for(const path of ['funding-explorer.html','housing-projects.html','questions-records.html']) {
    await page.goto(localPageUrl(path));
    const cards=page.locator('[data-catalog-entry]'),before=await cards.count();
    await page.locator('#catalog-search').fill('definitely-not-in-the-research-records');
    const shown=await cards.filter({visible:true}).count();
    if(shown!==0||await page.locator('#catalog-empty').isHidden())failures.push(`${path}: search filter not hiding all cards`);
    await page.locator('#catalog-search').fill('');
    if(await cards.filter({visible:true}).count()!==Math.min(6,before)) failures.push(`${path}: clearing filter did not restore ${before} records`);
    await page.locator('#catalog-filter').selectOption({index:1});
    const filtered=await cards.filter({visible:true}).count();
    if(filtered===0||filtered>before) failures.push(`${path}: category filter returned wrong count ${filtered}/${before}`);
    console.log('Filter checks',path,JSON.stringify({before,filtered}));
  }
  await page.goto(localPageUrl('library.html')+'#tucson');
  const selected=page.locator('#selected-tucson-findings');
  await selected.locator('summary').focus();
  await page.keyboard.press('Enter');
  const targets=['f-001','f-007','f-003','f-005'];
  const links=await selected.getByRole('link').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));
  if(JSON.stringify(links)!==JSON.stringify(targets.map(id=>'findings.html#'+id)))failures.push('Wrong selected Tucson finding targets');
  for(const id of targets){
    await selected.getByRole('link').and(page.locator(`a[href="findings.html#${id}"]`)).click();
    if(!await page.locator('#'+id).isVisible())failures.push('Finding failed to open '+id);
    await page.goto(localPageUrl('library.html')+'#tucson');
    await selected.locator('summary').click();
  }
  await page.goto(localPageUrl('research.html')+'#tucson-inventory-history');
  const history=page.locator('#tucson-inventory-history');
  if(await history.count()!==1)failures.push('Dated Tucson research notes missing');
  if(await history.getAttribute('open')===null)await history.locator('summary').click();
  if(!await history.getByText(/67 source rows/).isVisible())failures.push('Dated Tucson inventory check not visible');
  console.log('Selected Tucson findings and inventory history at',width);
  await page.goto(localPageUrl('housing-projects.html'));
  if(await page.locator('.ev-tile').count()!==44 || await page.locator('.ev-tile-excluded').count()!==8 || await page.locator('.ev-tile-other').count()!==15) failures.push('Outcome tiles must preserve 44 total, 8 excluded and 15 other included exits');
  if(!await page.locator('.ev-definition').getByText('does not establish its cause',{exact:false}).count()) failures.push('Return definition and causal limitation missing');
  await page.goto(localPageUrl('funding-explorer.html'));
  if(await page.locator('.ev-funding-card').count()!==3 || !(await page.locator('.ev-calc').innerText()).includes('$58,701,289 combined.')) failures.push('Funding cards or explicit HCV calculation missing');
  for(const path of ['housing-projects.html','funding-explorer.html','evidence.html']) {
    await page.goto(localPageUrl(path));
    if(await page.locator('.evidence-visual details,.evidence-visual select').count()) failures.push(path+': new visual modules must not add dropdowns');
  }
  await page.goto(localPageUrl('phoenix/search.html'));
  await page.waitForURL(localPageUrl('search.html'));
  if(await page.locator('#region').inputValue()!=='')failures.push('Legacy search should start in All regions');
  await page.locator('#region').selectOption('Phoenix & Maricopa County');
  const unifiedState = await page.evaluate(()=>({
    rows:Array.isArray(window.HAP_UNIFIED_RECORDS),
    count:Array.isArray(window.HAP_UNIFIED_RECORDS)?window.HAP_UNIFIED_RECORDS.length:0,
    formHidden:document.getElementById('search')?.hidden,
    scripts:[...document.scripts].map(script=>script.src).filter(Boolean)
  }));
  console.log('Phoenix unified search state',width,JSON.stringify(unifiedState));
  if (!unifiedState.rows) throw new Error(`Phoenix unified search index did not load at ${width}px: ${JSON.stringify(unifiedState)}`);
  await page.getByRole('button',{name:'Funding',exact:true}).click();
  await page.locator('#q').fill('MC-HOME-WEB-001');
  if (await page.locator('#type').inputValue()!=='Funding' || await page.locator('#q').inputValue()!=='MC-HOME-WEB-001')
    failures.push(`Maricopa HOME search controls failed to retain their values at ${width}px`);
  const home = page.locator('#groups [data-record-key$=":MC-HOME-WEB-001"]');
  await home.getByRole('link',{name:/Read the record/}).click();
  if (!await page.locator('#detail').getByText('MC-HOME-WEB-001',{exact:true}).isVisible())
    failures.push(`Maricopa HOME exact search result failed to open at ${width}px`);
  const notes = await page.evaluate(async()=>{
    const response=await fetch('../data/category-search.json');
    const data=await response.json();
    const record=data.records.find(row=>row.id==='MC-HOME-WEB-001');
    return [record?.yearSourceCheck,record?.programPeriod?.explanation,record?.searchText].filter(Boolean).join(' ');
  });
  if (!notes.includes('The November 10, 2026, review covered the County notice and packet listing.') ||
      !notes.includes('On December 3, 2026, HAP checked PDF page 2 of both application packets') ||
      notes.includes('the application packet bodies remain unverified')) {
    failures.push(`Maricopa HOME search mixed the dated packet reviews at ${width}px`);
  }
  await page.close();
}
await browser.close();
if(failures.length){console.error('FAILURES',failures);process.exitCode=1}
else console.log('PASS — browser rendering, overflow, navigation, and filtering at desktop and mobile viewport widths');
