import assertLaVictoria from './test-unified-evidence.cjs';
import {execPDF} from './pdf-tools.mjs';
import assert from 'node:assert/strict';
import {selectSearchRegion} from './browser-navigation.mjs';
import {spawn,execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const base=process.env.CATEGORY_TEST_BASE_URL||'http://127.0.0.1:8767';
const server=process.env.CATEGORY_TEST_BASE_URL?null:spawn('python3',['-m','http.server','8767','--bind','127.0.0.1'],{cwd:root,stdio:'ignore'});
const data=JSON.parse(readFileSync(new URL('../data/category-search.json',import.meta.url)));
const funding=JSON.parse(readFileSync(new URL('../data/funding-browser-periods.json',import.meta.url)));
const output=process.env.CATEGORY_TEST_OUTPUT||'/tmp/hap-category-search';
const categories=['Funding','Sources','Questions','Updates','Projects'];
const sandbox={window:{}};vm.runInNewContext(readFileSync(new URL('../assets/unified-search-data.js',import.meta.url),'utf8'),sandbox);
const records=sandbox.window.HAP_UNIFIED_RECORDS.concat(sandbox.window.HAP_PUBLIC_PASSAGES.cards);
const countText=n=>new RegExp('^'+n+' of ');
const homeSolicitationId='phoenix-home-rental-cfi-fy27-086-09';
function years(record) {
 if(record.category!=='funding')return record.years;
 const period=funding.records.find(row=>row.scope===record.scope&&row.id===record.id);
 if(period)return period.programPeriod.years;
 assert.equal(record.scope+':'+record.id,'phoenix:'+homeSolicitationId,'Every other funding record has a period fixture');
 assert.equal(record.programPeriod.status,'not_established');
 assert.deepEqual(record.programPeriod.years,[]);
 return record.programPeriod.years;
}
const focusOn=el=>el.evaluate(node=>node===document.activeElement);
const recordCount=(page,n)=>page.locator('#count').textContent().then(text=>assert.match(text,countText(n)));
const pdfOptions={
 format:'Letter',printBackground:false,tagged:true,timeout:90000,displayHeaderFooter:true,
 headerTemplate:'<div style="font-size:8px; padding-left:25px">HAP TEST HEADER</div>',
 footerTemplate:'<div style="font-size:8px; padding-left:25px">HAP TEST FOOTER</div>',
};
const printSearches={
 tucson:{category:'sources',query:'Craycroft',ids:[
  'SRC-064','SRC-078','SRC-089','SRC-100','SRC-076','SRC-092','SRC-098','SRC-099','SRC-125',
 ]},
 phoenix:{category:'funding',query:'year:unknown',ids:[
  'PHX-WEB-009','PHX-WEB-010','PHX-WEB-012','PHX-CFP-WEB-003','PHX-CFP-WEB-007',
  'BELL-03','BELL-04','BELL-06','BELL-07','BELL-08','PHX-WEB-029','PHX-WEB-030',
  homeSolicitationId,
  'PHX-WEB-039','PHX-WEB-040','PHX-WEB-043','PHX-WEB-049',
 ]},
};
function pdfText(path){
 const pages=execPDF('pdftotext',[path,'-'],{encoding:'utf8',maxBuffer:8*1024*1024}).split('\f');
 if(pages.at(-1)==='')pages.pop();
 const evidence=pages.map((page,i)=>{
  const body=page.split('\n').filter(line=>!['HAP TEST HEADER','HAP TEST FOOTER'].includes(line.trim())).join('\n');
  assert(body.trim(),`${path} page ${i+1} has no record text`);
  return body;
 });
 return evidence.join(' ').replace(/\s+/g,' ');
}
const pdfLinks=path=>execPDF('pdfinfo',['-url',path],{encoding:'utf8',maxBuffer:8*1024*1024});
mkdirSync(output,{recursive:true});

// Chromium can reload tab icons on detail/Back navigation. Give the browser
// the same icon bytes inline so the zero-request check needs no exceptions.
async function inlineTabIcons(page) {
 const files=['brand/logo-mark.svg','brand/favicon-32.png','brand/favicon-16.png','phoenix-review/favicon.svg'];
 for(const icon of await page.locator('head link[rel~="icon"]').all()){
  const href=await icon.evaluate(link=>link.href);
  const file=files.find(name=>href===base+'/assets/'+name);
  assert(file,'Unexpected search tab icon: '+href);
  const mime=file.endsWith('.svg')?'image/svg+xml':'image/png';
  const bytes=readFileSync(root+'assets/'+file,'base64');
  await icon.evaluate((link,src)=>{link.href=src},'data:'+mime+';base64,'+bytes);
 }
}

async function inspectPDF(page, scope, category, mode, expected, suffix=''){
 const path=`${output}/${scope}-${category}-${mode}${suffix}.pdf`;
 await page.pdf({path,...pdfOptions});
 const text=pdfText(path);
 assert(text.includes(expected.length+' matching records'));
 for(const r of expected){
  if(r.passage&&!r.id)assert(text.replace(/\s/g,'').includes(r.title.replace(/\s/g,'')),`PDF retains ${r.title}`);
  else assert(text.includes('Record ID: '+r.id),`PDF retains ${r.id}`);
 }
 assert(!text.includes('working preview'));
 if(category==='funding'){
  assert(text.includes('Unknown / not established'));
  assert(text.includes('Known source / event dates'));
  if(scope==='tucson'){
   for(const amount of ['$4,962,047','$3,061,840.81','$448,998','$1,140,597','$9,613,482.81'])assert(text.includes(amount),'Allocation amount retained '+amount);
  }else{
   await assertLaVictoria(page,text,pdfLinks(path));
   for(const fact of ['$6 million','$2 million','$8 million','cash paid','people served','April 25, 2024','June 14, 2023','December 3, 2025','May 12, 2026'])assert(text.includes(fact),fact);
  }
 }
 if(scope==='phoenix'&&category==='sources'){
  for(const fact of ['450 existing','preservation','household outcomes','April 25, 2024'])assert(text.includes(fact),fact);
 }
 const source=expected.find(r=>r.citations?.some(c=>c.url));
 if(source)assert(pdfLinks(path).includes(source.citations[0].url),'PDF has a clickable source link');
}

// Migrated from category buttons to unified selects. The previous categories,
// year/unknown behavior, full-result print IDs and historical evidence checks
// remain asserted; Projects and the detailed Phoenix funding rows are additive.
let browser;
try {
 for(let i=0;i<50;i++){try{assert((await fetch(base+'/search.html')).ok);break}catch(e){if(i===49)throw e;await new Promise(r=>setTimeout(r,100))}}
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)});
 for(const width of [320,390,768,1280])for(const scope of ['tucson','phoenix']){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
  await page.context().route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
  const path=scope==='tucson'?'/search.html':'/phoenix/search.html';
  await page.goto(base+path);
  await page.waitForURL(base+'/search.html');
  await inlineTabIcons(page);
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('main').count(),1);assert.equal(await page.locator('h1').count(),1);
  assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),scope+' overflow '+width);
  for(const id of ['region','program','type','year'])assert(await page.locator('#'+id).isVisible(),id+' visible');assert(await page.locator('#more-filters summary').isVisible());await page.locator('#more-filters summary').click();assert.deepEqual(await page.locator('#more-filters select:visible').evaluateAll(ns=>ns.map(n=>n.id)),['facet','stage','subject']);
  const initialRequests=requests.length;const input=page.locator('#q'),type=page.locator('#type');
  await selectSearchRegion(page,scope);
  for(const category of categories){
   await type.selectOption(category);const expected=records.filter(r=>(r.scope===scope||r.scope==='shared')&&r.type===category);assert.equal(await page.locator('#stagewrap').isVisible(),category==='Funding');
   await recordCount(page,expected.length);assert.equal(await page.locator('#groups article.card').count(),Math.min(6,expected.length));
   const year=expected.flatMap(r=>r.years)[0];
   if(year){await page.locator('#year').selectOption(String(year));await recordCount(page,expected.filter(r=>r.years.includes(year)).length);await page.locator('#year').selectOption('');}
   const facet=await page.locator('#facet option').count();
   if(facet>1){const value=await page.locator('#facet option').nth(1).getAttribute('value');await page.locator('#facet').selectOption(value);await recordCount(page,expected.filter(r=>(r.filterSourceTypes||[]).includes(value)).length);await page.locator('#facet').selectOption('');}
   const target=expected.find(r=>r.id&&/^(FUND-PUB-|PHX-FUND-|Q-|question-|SRC-|PHX-|project-)/i.test(r.id))||expected[0];
   await input.fill(target.id);const link=page.locator('[data-open]').first();assert((await page.locator('#groups').textContent()).includes(target.id));await link.press('Enter');
   assert(await page.locator('#detail').isVisible());assert((await page.locator('#detail').textContent()).includes(target.id));assert(!page.url().includes(encodeURIComponent(target.id)+'%20'), 'ordinary query not exposed');
   await page.locator('#back').press('Enter');assert(await page.locator('#list').isVisible());assert.equal(await input.inputValue(),target.id);
   await page.locator('#clear').press('Enter');assert(await focusOn(input));await type.selectOption(category);
   await input.fill('year:unknown');await recordCount(page,expected.filter(r=>category==='Funding'?r.unknownPeriod:!r.years.length).length);
   await page.locator('#clear').press('Enter');await type.selectOption(category);await input.fill('no-record-439623');
   assert(await page.locator('#widen').isVisible());assert(await page.locator('#print-full').isDisabled());assert(await page.locator('#print-compact').isDisabled());
   await page.locator('#widen').press('Enter');assert.equal(await input.inputValue(),'no-record-439623');assert.equal(await page.locator('#region').inputValue(),scope==='tucson'?'Tucson & Pima County':'Phoenix & Maricopa County');await page.locator('#clear').press('Enter');await type.selectOption(category);
   if(expected.length>6){await page.locator('#next').press('Enter');assert.match(await page.locator('#page-count').textContent(),/^Page 2/);assert(await focusOn(page.locator('#list-title')));}
   for(const mode of ['compact','full']){
    const button=page.locator(mode==='compact'?'#print-compact':'#print-full');await button.press('Enter');
    assert.equal(await page.locator('#print-sheet .print-record').count(),expected.length);assert(await page.locator('main').isHidden());
    if(width===1280)await inspectPDF(page,scope,category.toLowerCase(),mode,expected);
    await page.locator('#close-print').press('Enter');assert(await page.locator('main').isVisible());assert.equal(await page.locator('#print-sheet .print-record').count(),0);assert(await focusOn(button));
   }
   await page.locator('#clear').click();
  }
  await type.selectOption('Funding');await page.locator('#year').selectOption('__unindexed');
  assert((await page.locator('#groups').textContent()).match(/unknown|not established|not verified/i));
  await type.selectOption('Sources');assert.equal(await page.locator('#facet').inputValue(),'');await page.locator('#year').selectOption('');
  await input.fill(scope==='tucson'?'"Craycroft/Lee Street"':'"Phoenix Manor"');assert(await page.locator('#groups article').count()>0,'Quoted phrase finds regional evidence');
  await page.locator('#print-compact').click();assert(!(await page.locator('#print-sheet').textContent()).includes('Search: “'));await page.locator('#close-print').click();
  await input.fill('<img src=x onerror=alert(1)>');assert.equal(await page.locator('#groups article').count(),0);assert.equal(await page.locator('#groups img').count(),0);await page.locator('#clear').click();
  if(width===1280){
   const {category,query,ids}=printSearches[scope];await type.selectOption(category==='funding'?'Funding':'Sources');await input.fill(query);
   const count=parseInt(await page.locator('#count').textContent(),10);assert(count>=ids.length);await page.locator('#next').click();
   for(const mode of ['compact','full']){
    assert.match(await page.locator('#page-count').textContent(),/^Page 2/);await page.locator(mode==='compact'?'#print-compact':'#print-full').click();
    const pathOut=output+'/'+scope+'-filtered-'+mode+'.pdf';await page.pdf({path:pathOut,...pdfOptions});const text=pdfText(pathOut);
    for(const id of ids)assert(text.includes('Record ID: '+id),id+' retained in filtered print');
    assert(text.includes(count+' matching records'));await page.locator('#close-print').click();
   }
   await page.locator('#clear').click();
  }
  if(width===1280&&scope==='tucson'){
   await input.fill('SRC-100');const source=data.records.find(r=>r.id==='SRC-100');const historicalUrl=source.linkWarnings[0].url;
   await page.locator('[data-open]').first().click();const screenLinks=await page.locator('#detail a[href]').evaluateAll(links=>links.map(a=>a.href));
   assert(screenLinks.includes(source.correctedSourceUrl));assert(!screenLinks.includes(historicalUrl));await page.locator('#back').click();
   for(const mode of ['compact','full']){
    await page.locator(mode==='compact'?'#print-compact':'#print-full').click();const out=output+'/src100-'+mode+'.pdf';await page.pdf({path:out,...pdfOptions});const text=pdfText(out);
    for(const fact of ['Solera','August 11, 2026','September 1, 2026','posting end','separate final signed','occupancy'])assert(text.includes(fact),fact);
    const urls=pdfLinks(out);assert(urls.includes(source.correctedSourceUrl));assert(!urls.includes(historicalUrl));assert(text.replace(/\s+/g,'').includes(historicalUrl));await page.locator('#close-print').click();
   }
   await page.locator('#clear').click();
  }
  assert.deepEqual(requests.slice(initialRequests),[],'Local-only search');assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.deepEqual(errors,[]);
  assert.equal(await page.locator('#full-search').getAttribute('href'),'https://housingaccountabilityproject.org/'+(scope==='tucson'?'evidence.html':'phoenix/records.html'));
  if(scope==='tucson'){
   const site='https://housingaccountabilityproject.org/';
   const about='From Personal Experience to Public Accountability';
   const guides=await browser.newPage({viewport:{width,height:900}});
   await guides.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
   for(const path of ['about.html','contact.html'])
    await guides.route(site+path,r=>r.fulfill({status:302,headers:{location:base+'/'+path}}));
   for(const [query,path,title] of [[about,'about.html',about],['William Connell','about.html',about],['Contact','contact.html','Contact Us']]){
    assert((await guides.goto(base+'/search.html')).ok());
    await guides.locator('#q').fill(query);await guides.locator('#q').press('Enter');
    const result=guides.locator(`#groups article[data-record-key="shared:passage:${path}"]`);
    assert.equal(await result.count(),1,query+' returns the precise site-wide guide');
    assert.equal(await result.locator('h3').innerText(),title);
    await result.locator('[data-open]').press('Enter');
    assert.equal(await guides.locator('#record-title').innerText(),title);
    const link=guides.locator(`#detail a[href="${site+path}"]`);
    assert.equal(await link.count(),1);
    await link.press('Enter');
    await guides.waitForURL(base+'/'+path);
    assert.equal(await guides.locator('h1').innerText(),title);
   }
   await guides.close();
  }
  await page.screenshot({path:output+'/'+scope+'-'+width+'.png',fullPage:true});await page.close();
  console.log('PASS unified search',scope,width,'categories, filters, ID/year/phrase, keyboard, detail, empty, pagination, all-match print, fallback and privacy');
 }
 console.log('PASS unified Chromium PDFs: matching IDs, amounts, dates, qualifications, clickable sources and no empty pages.');
}finally{await browser?.close();server?.kill()}
await import('./test-search-options.mjs');
