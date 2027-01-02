import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {execPDF} from './pdf-tools.mjs';
import {checkHousingHelpFullPrint} from './housing-help-print-check.mjs';
import {openNavigation,selectSearchRegion} from './browser-navigation.mjs';

const base=process.env.EDITION_TEST_BASE_URL||'http://127.0.0.1:8794';
const server=process.env.EDITION_TEST_BASE_URL?null:spawn('python3',['-m','http.server','8794','--bind','127.0.0.1'],{stdio:'ignore'});
const output='/tmp/hap-regional-editions';
mkdirSync(output,{recursive:true});
const data=JSON.parse(readFileSync(new URL('../data/category-search.json',import.meta.url))).records;
const overviewRows=JSON.parse(readFileSync(new URL('../_data/provider-overviews.json',import.meta.url))).profiles;
const ruralContacts=new Map([
 ['ORG-AZ-PPEP',['520-622-3553','https://ppep.org/contactppep/']],
 ['ORG-AZ-ISDA',['520-387-3570','https://www.isdanet.org/contact']],
]);
assert.equal(overviewRows.length,62);
assert.deepEqual(overviewRows.slice(60).map(row=>row.id),[...ruralContacts.keys()]);
const counts=(scope,category)=>data.filter(r=>(r.scope===scope||r.regionalScopes?.includes(scope))&&r.category===category).length;
const errors=[],results=[];
let browser;
async function open(width,path){
 const page=await browser.newPage({viewport:{width,height:900}});
 await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/'+path);return page;
}
const overflow=page=>page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth})).then(m=>assert(m.scroll<=m.width+1,JSON.stringify(m)));
const metrics=page=>page.evaluate(()=>Object.fromEntries(['main','#q','.panel','#groups','.card','.badge','.desc'].map(s=>{
 const node=document.querySelector(s);if(!node)return [s,null];const r=node.getBoundingClientRect();return [s,{left:r.left,width:r.width}];
})));
const brandMetrics=page=>page.locator('header .brand-home').evaluate(link=>{
 const image=link.querySelector('img'),wordmark=link.querySelector('span');
 const imageBox=image.getBoundingClientRect(),style=getComputedStyle(wordmark);
 return {href:link.getAttribute('href'),name:link.getAttribute('aria-label'),
  lines:wordmark.innerText.split('\n').map(s=>s.trim()).filter(Boolean),
  width:imageBox.width,height:imageBox.height,gap:getComputedStyle(link).gap,
  fontFamily:style.fontFamily,fontSize:style.fontSize,fontWeight:style.fontWeight,
  lineHeight:style.lineHeight,letterSpacing:style.letterSpacing,
  imageSrc:image.getAttribute('src'),imageAlt:image.getAttribute('alt'),loaded:image.naturalWidth>0};
});
async function checkBrand(page,expected,path,width){
 assert.deepEqual(await brandMetrics(page),expected,`${path} ${width}: masthead differs from homepage`);
 const home=page.getByRole('link',{name:'Housing Accountability Project home',exact:true});
 assert.equal(await home.count(),1);await home.focus();
 assert(await home.evaluate(n=>n===document.activeElement));
 const box=await home.boundingBox();assert(box.x>=0&&box.x+box.width<=width,`${path}: clipped home link`);
 await page.screenshot({path:`${output}/${path.replace('.html','')}-masthead-${width}.png`,clip:{x:0,y:0,width,height:180}});
}
try{
 for(let i=0;i<50;i++){try{assert((await fetch(base+'/tucson.html')).ok);break;}catch(e){if(i===49)throw e;await new Promise(r=>setTimeout(r,100));}}
 const executablePath=process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 console.log('Browser',browser.version());
 for(const width of [320,390,768,1280]){
  const geometry={};
  const homepage=await open(width,'index.html');const standard=await brandMetrics(homepage);
  assert.deepEqual(standard.lines,['Housing Accountability','Project']);
  assert.equal(standard.name,'Housing Accountability Project home');assert(standard.loaded);
  assert.equal(standard.width,width<=1060?34:40);assert.equal(standard.height,standard.width);
  await homepage.close();
  const mastheads=[];
  for(const scope of ['tucson','phoenix']){
   const page=await open(width,scope+'.html');
   await overflow(page);
   await checkBrand(page,standard,scope+'.html',width);mastheads.push(scope+'.html');
   await page.reload();
   assert.equal(await page.locator('main').count(),1);assert.equal(await page.locator('h1').count(),1);
   await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.className),'skip');
   await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement.id),'main');
   await openNavigation(page);
   await page.getByRole('navigation',{name:'Main menu',exact:true}).getByRole('link',{name:'Research Library',exact:true}).press('Enter');
   assert.equal(new URL(page.url()).pathname,'/library.html');
   assert.equal(new URL(page.url()).hash,'#'+scope);
   await page.goBack();
   const earlier = page.locator('#latest');
   assert(await page.locator('#front').isVisible());
   assert.equal(await page.locator('#stories-20261231 .newsgrid a').count(),3);
   if(!await earlier.evaluate(node=>node.open))await earlier.locator(':scope > summary').press('Enter');
   for(const id of ['keep-reading','latest']){
    await page.locator('#'+id).scrollIntoViewIfNeeded();
    assert(await page.locator('#'+id).isVisible());
   }
   assert.equal(await page.locator('.lead').count(),1);
   if(scope==='tucson'){
    assert.equal(await page.locator('.lead a').first().getAttribute('href'),'2026-12-28-pima-safr-contract.html');
    assert.equal(await page.locator('.landing-reading article').first().locator('h3 a').getAttribute('href'),'2026-12-28-pima-affordable-portfolio.html');
    assert.match(await page.locator('.lead').textContent(),/discharge referrals, not confirmed placements/);
   }else {
    assert.equal(await page.locator('.lead a').first().getAttribute('href'),'2026-12-28-maricopa-cdbg-audit.html');
    assert.equal(await page.locator('.landing-reading article').first().locator('h3 a').getAttribute('href'),'2026-12-28-phoenix-rio-fresco.html');
    const update='Maricopa County set December 31, 2026 as its target to correct the reporting errors. HAP hasn’t verified completion.';
    const audit=await page.locator('.lead').textContent();
    assert.equal(audit.split(update).length,3,'Phoenix teaser and expanded context');
    assert.doesNotMatch(audit,/target, not verified completion|year-end correction target approaching/);
    assert(audit.includes('$2,975,127')&&audit.includes('$766,648'));
   }
   const old=scope==='tucson'?'tucson-house':'approved-nov19-02';
   await page.getByRole('link',{name:/Earlier dated story/}).click();
   assert.equal(new URL(page.url()).pathname,'/archive-'+scope+'.html');
   assert.equal(new URL(page.url()).hash,'#'+old);
   assert.equal(await page.locator('#'+old).count(),1);
   await page.goBack();
   await page.screenshot({path:`${output}/${scope}-edition-${width}.png`,fullPage:true});
   const questions=page.locator('.landing-watch article');
   assert.equal(await questions.count(),3);
   assert.equal(await questions.locator('details.story-sources').count(),3);
   for(const question of await questions.all()){
    const row = question.locator('details.story-sources');
    assert(!await row.evaluate(node=>node.open));
    await row.locator(':scope > summary').press('Enter');
    assert(await question.locator('h3 a').isVisible());
   }
   assert.deepEqual(await questions.locator('h3 a:visible').evaluateAll(links=>links.map(a=>a.getAttribute('href'))),scope==='tucson'
    ? ['questions-records.html#q-005','questions-records.html#q-007','questions-records.html#q-020']
    : ['phoenix/questions.html#need-question-overview-03','phoenix/questions.html#need-question-overview-04','phoenix/questions.html#need-question-bell-06']);
   for(const question of await questions.all())await question.locator('details.story-sources > summary').press('Enter');
   if(scope==='phoenix'){
    const previous=['phoenix/records.html#question-overview-03','phoenix/records.html#question-overview-04','phoenix/records.html#question-bell-06'];
    for(const [i,href] of previous.entries()){
     const disclosure=questions.nth(i).locator('details.story-sources');
     await disclosure.locator('summary').press('Enter');
     const evidence=disclosure.getByRole('link',{name:'Phoenix evidence record',exact:true});
     assert(await evidence.isVisible());
     assert.equal(await evidence.getAttribute('href'),href);
     await disclosure.locator('summary').press('Enter');
    }
   }
   assert.equal((await page.request.get(base+'/watch-'+scope+'.html')).status(),404);
   await page.goto(base+'/archive-'+scope+'.html');await overflow(page);
   await checkBrand(page,standard,'archive-'+scope+'.html',width);mastheads.push('archive-'+scope+'.html');
   const catalog=data.filter(r=>r.scope===scope||r.regionalScopes?.includes(scope));
   const januaryKeys=['FQ-035',...['038','039','040'].map(n=>'tucson:questions-records.html#q-'+n)];
   const additions=catalog.filter(row=>januaryKeys.includes(row.key));
   assert.deepEqual(additions.map(row=>row.key),scope==='tucson'?januaryKeys:[]);
   assert(additions.every(row=>row.category==='questions' && row.scope==='tucson'));
   assert.equal(catalog.length-additions.length,scope==='tucson'?390:121);
   assert.equal(catalog.length,scope==='tucson'?394:121);
   assert.equal(catalog.filter(row=>row.category==='questions').length,scope==='tucson'?27:13);
   assert.equal(await page.locator('.archive-group').count(),0);
   assert.equal(await page.locator('[data-record-key]').count(),scope==='tucson'?34:0);
   await page.locator('[data-filter="'+scope+'"]').press('Enter');
   await page.locator('#groups article.card').first().waitFor();
   assert.equal(await page.locator('#region').inputValue(),scope==='tucson'?'Tucson & Pima County':'Phoenix & Maricopa County');
   const available=await page.evaluate(scope=>window.HAP_UNIFIED_RECORDS.concat(window.HAP_PUBLIC_PASSAGES.cards)
    .filter(r=>[scope,'shared'].includes(r.scope)).map(r=>new URL(r.live).pathname+new URL(r.live).hash),scope);
   for (const r of catalog) {
    const url=new URL(r.url);
    const count=available.filter(path=>path===url.pathname+url.hash).length;
    assert.equal(count,['phoenix:PHX-WEB-026','phoenix:source-PHX-CITY-007'].includes(r.key)?0:1,r.key);
   }
   await page.goBack();
   const featurePaths=scope==='tucson'
    ? ['2026-12-28-pima-safr-contract.html','2026-12-28-pima-affordable-portfolio.html']
    : ['2026-12-28-maricopa-cdbg-audit.html','2026-12-28-phoenix-rio-fresco.html'];
   for(const featurePath of featurePaths){
    await page.goto(base+'/'+featurePath);await overflow(page);
    assert.equal(await page.locator('main h1').count(),1);
    assert(await page.locator('main article a[href^="https://"]').count()>=2);
    await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.className),'skip');
    await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement.id),'main');
    assert.equal(await page.locator('main .feature-return a').getAttribute('href'),scope+'.html');
    if(featurePath.includes('portfolio')){
     assert.equal(await page.locator('article table').count(),2);
     assert.equal(await page.locator('.feature-table-scroll').count(),2);
    }
    if(width===1280){
     const path=`${output}/${featurePath}.pdf`;await page.pdf({path,format:'Letter',tagged:true,timeout:90000});
     const pdfText=execPDF('pdftotext',[path,'-'],{encoding:'utf8',maxBuffer:8*1024*1024});
     assert(pdfText.includes('Research reviewed December 28, 2026'));
     assert(pdfText.includes('Return to regional edition'));
     const urls=execPDF('pdfinfo',['-url',path],{encoding:'utf8',maxBuffer:8*1024*1024});
     assert(urls.includes('https://')&&!urls.includes(base));
    }
   }
   await page.goto(base+'/library.html#'+scope);await overflow(page);
   await checkBrand(page,standard,'library.html',width);if(!mastheads.includes('library.html'))mastheads.push('library.html');
   const path=scope==='tucson'?'search.html':'phoenix/search.html';
   await page.goto(base+'/'+path);await page.locator('#groups article.card').first().waitFor();
   await selectSearchRegion(page,scope);
   await page.locator('#more-filters summary').press('Enter');
   geometry[scope]={};
   for(const category of ['Sources','Funding','Questions','Updates','Projects']){
    await page.locator('#type').selectOption(category);
    const expected=await page.evaluate(({scope,category})=>window.HAP_UNIFIED_RECORDS.concat(window.HAP_PUBLIC_PASSAGES.cards).filter(r=>(r.scope===scope||r.scope==='shared')&&r.type===category).length,{scope,category});
    assert.match(await page.locator('#count').textContent(),new RegExp('^'+expected+' of '));
    assert.equal(await page.locator('#groups article.card').count(),Math.min(6,expected));
    await overflow(page);geometry[scope][category]=await metrics(page);
    if(await page.locator('#facet option').count()>1){const value=await page.locator('#facet option').nth(1).getAttribute('value');await page.locator('#facet').selectOption(value);const n=await page.evaluate(({scope,category,value})=>window.HAP_UNIFIED_RECORDS.concat(window.HAP_PUBLIC_PASSAGES.cards).filter(r=>(r.scope===scope||r.scope==='shared')&&r.type===category&&(r.filterSourceTypes||[]).includes(value)).length,{scope,category,value});assert.match(await page.locator('#count').textContent(),new RegExp('^'+n+' of '));await page.locator('#facet').selectOption('');}
    const query=category==='Sources'?(scope==='phoenix'?'Moreland':'Craycroft'):'';await page.locator('#q').fill(query);
    if(!query&&expected>6)await page.locator('#next').press('Enter');
    const range=await page.locator('#count').textContent(),pagination=await page.locator('#page-count').textContent();
    for(const button of ['#print-compact','#print-full']){
     await page.locator(button).press('Enter');assert(await page.locator('#print-sheet .print-record').count()>0);
     await page.locator('#close-print').press('Enter');assert.equal(await page.locator('#q').inputValue(),query);assert.equal(await page.locator('#count').textContent(),range);assert.equal(await page.locator('#page-count').textContent(),pagination);assert(await page.locator(button).evaluate(n=>n===document.activeElement));
    }
    await page.locator('#clear').press('Enter');
   }
   await page.close();
  }
  for(const category of ['Sources','Funding','Questions','Updates','Projects'])for(const selector of ['main','#q','.panel','#groups','.card','.badge','.desc']){
   const a=geometry.tucson[category][selector],b=geometry.phoenix[category][selector];
   if(!a||!b)continue;
   assert(Math.abs(a.left-b.left)<1&&(['.badge','.desc'].includes(selector)||Math.abs(a.width-b.width)<1),`${width} ${category} ${selector} differs: ${JSON.stringify({a,b})}`);
  }
  assert.deepEqual(mastheads,['tucson.html','archive-tucson.html','library.html','phoenix.html','archive-phoenix.html']);results.push({width,geometry,masthead:standard,mastheads});
  console.log('PASS editions and five record types',width,'keyboard, counts, filters, query/range return, identical regional widths and no overflow');
 }
 // The native Chromebook dialog remains a separate check. Exercise the real
 // beforeprint/afterprint handlers and PDF engine without substituting records.
 const page=await open(1280,'phoenix/search.html');
 await selectSearchRegion(page,'phoenix');
 await page.locator('#type').selectOption('Sources');await page.locator('#q').fill('Moreland');
 const ids=['PHX-WEB-007','PHX-EXT-PROJECT-002','PHX-EXT-PROJECT-004','PHX-EXT-PROJECT-003','PHX-EXT-PROJECT-001','PHX-EXT-PROJECT-114'];
 const count=parseInt(await page.locator('#count').textContent(),10);assert(count>=ids.length);
 const before={query:await page.locator('#q').inputValue(),count:await page.locator('#count').textContent(),range:await page.locator('#page-count').textContent()};
 for(const mode of ['full-preview','direct-beforeprint']){
  if(mode==='full-preview')await page.locator('#print-full').click();
  const path=`${output}/moreland-${mode}.pdf`;await page.pdf({path,format:'Letter',tagged:true,timeout:90000});
  const text=execPDF('pdftotext',[path,'-'],{encoding:'utf8',maxBuffer:8*1024*1024}).replace(/\s+/g,' ');
  assert(text.includes(count+' matching records'));for(const id of ids)assert(text.includes('Record ID: '+id),id);
  const urls=execPDF('pdfinfo',['-url',path],{encoding:'utf8',maxBuffer:8*1024*1024});assert(urls.includes('https://housingaccountabilityproject.org/phoenix/'));assert(!urls.includes(base));
  if(mode==='full-preview')await page.locator('#close-print').click();
  assert.equal(await page.locator('#q').inputValue(),before.query);assert.equal(await page.locator('#count').textContent(),before.count);assert.equal(await page.locator('#page-count').textContent(),before.range);
 }
 await page.close();
 for(const width of [320,390,1280]){
  const profilePage=await open(width,'search.html');
  for(const row of overviewRows){
   await profilePage.goto(base+'/search.html#provider='+encodeURIComponent(row.id));
   const facts=profilePage.locator('#providers .org-facts');await facts.waitFor();
   assert.equal(await profilePage.locator('#org-title').textContent(),row.name);
   assert.equal(await facts.locator('dt').count(),row.additionalSource?9:8);
   const body=await facts.textContent();
   const expectedDate=ruralContacts.has(row.id)?'2026-12-29':'2026-12-28';
   assert.equal(row.verifiedDate,expectedDate);
   for(const value of [row.organizationType,row.purpose,row.serviceArea,'Verified '+expectedDate])assert(body.includes(value),row.id+' '+value);
   if(ruralContacts.has(row.id)){
    const [phone,url]=ruralContacts.get(row.id);
    assert.equal(row.contactOrIdentitySource,url);
    assert.equal(await facts.locator('a[href^="tel:"]').textContent(),phone);
    assert.equal(await facts.getByRole('link',{name:'Open supporting source'}).getAttribute('href'),row.additionalSource);
    assert(body.includes(row.notes));
   }
   assert.equal(await facts.getByRole('link',{name:'Open official source'}).getAttribute('href'),row.contactOrIdentitySource);
   if(row.addressStatus==='safety_withheld')assert(body.includes('Withheld for location safety'));
   if(row.addressStatus==='partial')assert(body.includes('Partial address'));
   if(row.addressStatus==='affiliate_contact')assert(body.includes('Affiliate contact'));
   if(row.administrativeAddress)assert(body.includes(row.administrativeAddress));
   await overflow(profilePage);
   assert.equal(await profilePage.locator('[data-category]').count(),6);
  }
  await profilePage.close();
 }
 const representative=['ORG-AZ-CBI','ORG-AZ-UMOM','ORG-AZ-ARM','ORG-AZ-SOLARI','ORG-AZ-BRINSHORE-AZ',...ruralContacts.keys()];
 const providerPrint=await open(1280,'search.html');
 for(const id of representative){
  await providerPrint.goto(base+'/search.html#provider='+id);
  await providerPrint.locator('#org-print-options summary').click();
  for(const [button,label] of [['#org-short','Compact'],['#org-full','Full evidence']]){
   await providerPrint.locator(button).click();
   const pdf=`${output}/overview-${id}-${label.replaceAll(' ','-')}.pdf`;
   await providerPrint.pdf({path:pdf,format:'Letter',tagged:true,timeout:90000});
   const txt=execPDF('pdftotext',[pdf,'-'],{encoding:'utf8',maxBuffer:8*1024*1024});
   assert(txt.includes('Organization overview')&&txt.includes(id));
   const urls=execPDF('pdfinfo',['-url',pdf],{encoding:'utf8',maxBuffer:8*1024*1024});
   assert(urls.includes('https://')&&!urls.includes(base));
   if(ruralContacts.has(id)){
    const [phone,url]=ruralContacts.get(id);
    const normalized=txt.replace(/\s+/g,'');
    assert(normalized.includes('Verified2026-12-29')&&normalized.includes(phone),id+' '+label+' contact and date');
    assert(urls.includes(url),id+' '+label+' official contact link');
   }
   await providerPrint.locator('#close-print').click();
  }
 }
 await providerPrint.close();
 const help=await open(1280,'housing-help.html');
 const housingHelpPrint=await checkHousingHelpFullPrint(help,`${output}/housing-help-full.pdf`);
 await help.close();assert.deepEqual(errors,[]);
 writeFileSync(output+'/results.json',JSON.stringify({browser:browser.version(),results,morelandIds:ids,housingHelpPrint},null,2));
 console.log('PASS Housing Help Full print: no blank pages, complete Marana card, clickable links and text within paper.');
 console.log('PASS Moreland: all six records in Full Evidence preview and direct beforeprint PDFs; canonical clickable links; unchanged query/result range. Native Ctrl+P/ChromeVox still require Chromebook.');
}finally{await browser?.close();server?.kill();}
