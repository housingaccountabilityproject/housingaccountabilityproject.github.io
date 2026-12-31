const {chromium}=require('playwright');const assert=require('node:assert/strict');
const base=process.env.FILTER_TEST_BASE_URL||'http://127.0.0.1:8876';
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});for(const width of [320,390,1280]){
 const page=await browser.newPage({viewport:{width,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/search.html');
 assert.equal(await page.locator('#region').inputValue(),'');assert.equal(await page.locator('#type').inputValue(),'');assert(await page.locator('#stagewrap').isHidden());assert(await page.locator('#year').isVisible());
 assert(await page.locator('#facet').isHidden());
 await page.locator('#more-filters summary').click();
 assert(await page.locator('#facet').isVisible());
 // The same broad query must include these two known records without a region,
 // then retain only the matching jurisdiction when the region changes.
 const tucsonAudit='tucson:tucson:evidence.html#src-108',phoenixAudit='phoenix:phoenix:source-PHX-CITY-027';
 await page.locator('#q').fill('audit');
 const resultKeys=async()=>{await page.locator('#print-full').click();const keys=await page.locator('#print-sheet article').evaluateAll(ns=>ns.map(n=>n.dataset.recordKey));await page.locator('#close-print').click();return keys;};
 let regionKeys=await resultKeys();assert(regionKeys.includes(tucsonAudit)&&regionKeys.includes(phoenixAudit),'all regions includes both known audit sources');
 await page.locator('#region').selectOption('Tucson & Pima County');regionKeys=await resultKeys();assert(regionKeys.includes(tucsonAudit)&&!regionKeys.includes(phoenixAudit),'Tucson keeps Tucson audit and excludes Phoenix audit');
 await page.locator('#region').selectOption('Phoenix & Maricopa County');regionKeys=await resultKeys();assert(regionKeys.includes(phoenixAudit)&&!regionKeys.includes(tucsonAudit),'Phoenix keeps Phoenix audit and excludes Tucson audit');
 await page.locator('#clear').click();await page.locator('#region').selectOption('Tucson & Pima County');
 // Every listed option must be backed by records in the current region and
 // the selected document category; the query does not change menu contents.
 for(const region of ['Tucson & Pima County','Phoenix & Maricopa County']){
  await page.locator('#region').selectOption(region);
  const sources=(await page.locator('#facet option').evaluateAll(ns=>ns.map(n=>n.value))).filter(Boolean);
  assert.deepEqual(sources,['Audits','Plans & performance reports','Board & council records','Award tables & datasets','Notices','Certificates & inspections','Guidance']);
  for(const source of sources){
   await page.locator('#facet').selectOption(source);
   const actual=(await page.locator('#program option').evaluateAll(ns=>ns.map(n=>n.value))).filter(Boolean).sort();
   const expected=await page.evaluate(({region,source})=>[...new Set(window.HAP_UNIFIED_RECORDS.filter(r=>r.region===region||r.scope==='shared').flatMap(r=>(r.filterPairs||[]).filter(p=>p[0]===source).map(p=>p[1])))].sort(),{region,source});
   assert.deepEqual(actual,expected,region+' / '+source);
  }
 }
 await page.locator('#region').selectOption('Tucson & Pima County');await page.locator('#facet').selectOption('');

 await page.locator('#facet').selectOption('Audits');assert.equal(await page.locator('#program option[value="Housing Choice Vouchers"]').count(),1);await page.locator('#program').selectOption('Housing Choice Vouchers');await page.locator('#q').fill('audit');
 let count=parseInt(await page.locator('#count').innerText(),10);assert(count>0);assert.equal(await page.locator('#region').inputValue(),'Tucson & Pima County');
 for(const mode of ['compact','full']){await page.locator(mode==='compact'?'#print-compact':'#print-full').click();assert.equal(await page.locator('#print-sheet .print-record').count(),count);const report=await page.locator('#print-sheet').innerText();assert(report.includes('Audits')&&report.includes('Housing Choice Vouchers'));await page.locator('#close-print').click();assert.equal(await page.locator('#q').inputValue(),'audit');assert.equal(await page.locator('#facet').inputValue(),'Audits');assert.equal(await page.locator('#program').inputValue(),'Housing Choice Vouchers')}
 await page.locator('[data-open]').first().click();await page.locator('#back').click();assert.equal(await page.locator('#q').inputValue(),'audit');assert.equal(await page.locator('#facet').inputValue(),'Audits');assert.equal(await page.locator('#program').inputValue(),'Housing Choice Vouchers');
 await page.locator('#facet').selectOption('Notices');assert.equal(await page.locator('#program').inputValue(),'');assert((await page.locator('#filter-notice').innerText()).includes('Program'));assert.equal(await page.locator('#q').inputValue(),'audit');await page.locator('#facet').selectOption('Audits');await page.locator('#program').selectOption('Housing Choice Vouchers');
 await page.locator('#region').selectOption('Phoenix & Maricopa County');assert.equal(await page.locator('#facet').inputValue(),'Audits');assert.equal(await page.locator('#program').inputValue(),'Housing Choice Vouchers');assert.equal(await page.locator('#q').inputValue(),'audit');
 await page.locator('#region').selectOption('Tucson & Pima County');assert.equal(await page.locator('#facet').inputValue(),'Audits');assert.equal(await page.locator('#program').inputValue(),'Housing Choice Vouchers');assert.equal(await page.locator('#q').inputValue(),'audit');
 await page.locator('#facet').selectOption('');await page.locator('#program').selectOption('');await page.locator('#region').selectOption('Phoenix & Maricopa County');assert.equal(await page.locator('#program option[value="Phoenix Housing Trust Fund"]').count(),1);await page.locator('#program').selectOption('Phoenix Housing Trust Fund');await page.locator('#region').selectOption('Tucson & Pima County');assert.equal(await page.locator('#program option[value="Phoenix Housing Trust Fund"]').count(),0);assert.equal(await page.locator('#program').inputValue(),'');assert((await page.locator('#filter-notice').innerText()).includes('Program'));assert.equal(await page.locator('#q').inputValue(),'audit');
 await page.locator('#facet').selectOption('Audits');await page.locator('#q').fill('no-result-895617');await page.locator('#widen').click();assert.equal(await page.locator('#q').inputValue(),'no-result-895617');assert.equal(await page.locator('#region').inputValue(),'Tucson & Pima County');assert.equal(await page.locator('#facet').inputValue(),'');
 await page.locator('#clear').click();await page.locator('#region').selectOption('Phoenix & Maricopa County');await page.locator('#facet').selectOption('Certificates & inspections');await page.locator('#type').selectOption('Questions');await page.locator('#q').fill('question-bell-06');assert.equal(await page.locator('.card').count(),1);await page.locator('#clear').click();await page.locator('#region').selectOption('Tucson & Pima County');await page.getByRole('button',{name:'Funding',exact:true}).click();assert.equal(await page.locator('#type').inputValue(),'Funding');await page.locator('#more-filters summary').click();assert(!(await page.locator('#stagewrap').isVisible()));await page.locator('#more-filters summary').click();assert(await page.locator('#year').isVisible());assert(await page.locator('#stagewrap').isVisible());
 await page.locator('#q').fill('3,550,066');assert.equal(await page.locator('.card').count(),1);for(const mode of ['compact','full']){await page.locator(mode==='compact'?'#print-compact':'#print-full').click();assert.equal(await page.locator('#print-sheet .print-record').count(),1);await page.locator('#close-print').click()}
 await page.locator('#q').fill('FUND-PUB-156');assert.equal(await page.locator('.card').count(),1);
 await page.locator('#clear').click();await page.locator('#region').selectOption('Phoenix & Maricopa County');await page.locator('#type').selectOption('Sources');await page.locator('#q').fill('PHX-R4-001');assert((await page.locator('#groups').innerText()).includes('PHX-R4-001'),'unclassified source stays findable by ID');await page.locator('#q').fill('R4 Capital Phoenix Manor property profile');assert((await page.locator('#groups').innerText()).includes('PHX-R4-001'),'unclassified source stays findable by title');
 // Test the actual old bookmarks, including the Phoenix compatibility route.
 // The independent metadata guard checks the full identity sets against #173.
 const lead='Lead Hazard Reduction',tax='Low-Income Housing Tax Credit (LIHTC)';
 const phx='Phoenix & Maricopa County',tuc='Tucson & Pima County';
 for(const [program,canonical,region,facet,count] of [
  ['Lead hazard reduction',lead,phx,'Audits',20],[lead,lead,phx,'',20],
  ['LIHTC',tax,'','',25],[tax,tax,phx,'',24],['LIHTC',tax,tuc,'',2],
  [tax,tax,'','Award tables & datasets',16],['LIHTC',tax,'','Audits',2],
  [tax,tax,'','Board & council records',2],['LIHTC',tax,'','Plans & performance reports',5],
  ['HOPWA','HOPWA',tuc,'',73],['HOPWA','HOPWA',phx,'',194]]){
  const state={program,region,facet,q:'',type:'',size:6,page:1};
  const fragment='#hap-search='+encodeURIComponent(JSON.stringify({version:1,surface:'unified-search',state}));
  await page.goto('about:blank');
  await page.goto(base+(region===phx?'/phoenix':'')+'/search.html'+fragment);
  await page.waitForURL(url=>url.pathname==='/search.html'&&url.hash===fragment);
  assert.equal(await page.locator('#program').inputValue(),canonical);
  assert.equal(await page.locator('#facet').inputValue(),facet);
  assert.equal(await page.locator('#region').inputValue(),region);
  assert.equal(parseInt(await page.locator('#count').innerText(),10),count);
  const expected=await page.evaluate(({region,facet,canonical})=>window.HAP_UNIFIED_RECORDS.filter(
   r=>(!region||r.scope==='shared'||r.region===region)&&
    (facet?r.filterPairs.some(([kind,p])=>kind===facet&&p===canonical):r.filterPrograms.includes(canonical))
   ).map(r=>r.key).sort(),{region,facet,canonical});
  assert.equal(expected.length,count);
  assert.deepEqual((await resultKeys()).sort(),expected);
  if(program==='Lead hazard reduction'||(program==='LIHTC'&&!region&&!facet)){
   for(const size of [6,12,25,50]){
    await page.locator('#page-size').selectOption(String(size));
    const keys=[];
    do {
     const batch=await page.locator('#groups [data-open]').evaluateAll(ns=>ns.map(n=>n.dataset.open));
     assert.equal(batch.length,Math.min(size,count-keys.length));keys.push(...batch);
     if(await page.locator('#next').isDisabled())break;
     await page.locator('#next').focus();await page.keyboard.press('Enter');
    } while(keys.length<count);
    assert.deepEqual(keys.sort(),expected);
   }
  }
  assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));
 }
 assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));assert.deepEqual(errors,[]);console.log('PASS dependent filters and state',width);await page.close();}
 await browser.close()})().catch(e=>{console.error(e);process.exit(1)});
