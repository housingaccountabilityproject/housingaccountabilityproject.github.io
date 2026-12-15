const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
for(const [path,scope] of [['search.html','tucson'],['phoenix/search.html','phoenix']])for(const width of [390,1280]){
 const p=await b.newPage({viewport:{width,height:800}});await p.goto('http://127.0.0.1:8876/'+path);
 await p.locator('#region').selectOption(scope==='tucson'?'Tucson & Pima County':'Phoenix & Maricopa County');
 await p.locator('#type').selectOption('Projects');
 const expected=await p.evaluate(scope=>window.HAP_UNIFIED_RECORDS.filter(x=>x.scope===scope&&x.type==='Projects').sort((a,b)=>a.title.localeCompare(b.title)).map(x=>x.key),scope);let seen=[];
 do{seen.push(...await p.locator('#groups article').evaluateAll(ns=>ns.map(n=>n.dataset.recordKey)));if(await p.locator('#next').isDisabled())break;await p.locator('#next').click()}while(seen.length<expected.length+6);assert.deepEqual(seen,expected);
 for(const scopePrint of ['all','current'])for(const mode of ['compact','full']){await p.locator('#print-scope').selectOption(scopePrint);await p.locator(mode==='compact'?'#print-compact':'#print-full').click();const got=await p.locator('#print-sheet .print-record').evaluateAll(ns=>ns.map(n=>n.dataset.recordKey));assert.deepEqual(got,scopePrint==='all'?expected:expected.slice(Math.floor((expected.length-1)/6)*6));await p.locator('#close-print').click()}
 if(scope==='phoenix'){await p.locator('#q').fill('project-bell');await p.locator('[data-open]').first().click();const href=await p.locator('#detail .sourceblock a').first().getAttribute('href');const expectedSource=await p.evaluate(()=>window.HAP_UNIFIED_RECORDS.find(x=>x.id==='BELL-01'&&x.scope==='phoenix').url);assert.equal(href,expectedSource);assert(!href.includes('housingaccountabilityproject.org'));await p.locator('#back').click()}
 console.log('PASS project order, print scopes and linked source',scope,width);await p.close();}
 await b.close()})().catch(e=>{console.error(e);process.exit(1)});
