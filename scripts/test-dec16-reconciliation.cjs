const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict'), cp=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const sourceRoot=path.resolve(__dirname,'..'), root=process.env.HAP_TEST_ROOT||sourceRoot, out=process.env.HAP_REVIEW_OUT||'/tmp/hap-dec16-review';fs.mkdirSync(out,{recursive:true});
const fixture=JSON.parse(fs.readFileSync(path.join(sourceRoot,'scripts/fixtures/dec16-verified-saves.json')));
const readIndex=s=>JSON.parse(s.split('window.HAP_UNIFIED_RECORDS=')[1].split(';\nwindow.HAP_UNIFIED_META=')[0]);
const original=readIndex(cp.execFileSync('git',['show','3715e2b53a3bc86556edd8cea9936d2daa428cfa:assets/unified-search-data.js'],{cwd:sourceRoot,maxBuffer:12e6}).toString());
const current=readIndex(fs.readFileSync(path.join(root,'assets/unified-search-data.js'),'utf8'));
const byId=new Map(current.map(r=>[r.id,r]));
// Verify the built index against every field of the pinned base plus
// the reviewed additions, exact metadata changes and two reviewed periods.
cp.execFileSync('python3',['scripts/unified_filter_review.py',path.join(root,'assets/unified-search-data.js')],{cwd:sourceRoot,stdio:'inherit'});
for(const r of original)if(!current.some(n=>n.key===r.key))assert.equal(r.id,'arizona-shelter-reservations-2026-11-19');
assert.equal(current.filter(r=>r.type==='Projects').length,original.filter(r=>r.type==='Projects').length,'no additional project cards');
assert(!current.some(r=>JSON.stringify(r).includes('AH30100042')),'unverified identifier excluded');
for(const r of fixture.records){const card=byId.get(r.id);assert(card,r.id);assert.equal(card.period,r.period);assert.equal(card.stage,r.stage);assert.equal(card.place,r.recipient);assert.equal(Number(card.lead.replace(/[$,]/g,'')),r.amount);}
assert.equal(byId.get('FFY2019-TUCSON-CDBG').lead,'$5,504,357');
const results={baseline:fixture.baseline,canonicalRecords:fixture.records.length,reusedAliases:Object.keys(fixture.aliases).length,checks:[],canonicalSnapshots:{},errors:[],holds:['AH30100042 identity crosswalk unverified; no project card created','Three Phoenix CFP changes and separate HUD renewal note excluded']};
const check=(name)=>{results.checks.push(name);console.log('PASS',name);};
(async()=>{
 const {verifyWordingSearch}=await import('../.github/reader-qa/wording-transition.mjs');
 const historical=readIndex(verifyWordingSearch(fs.readFileSync(path.join(root,'assets/unified-search-data.js'))).toString());
 for(const id of ['capital-evidence-needed-01','capital-evidence-needed-02','capital-evidence-needed-03']){
  assert.deepEqual(historical.find(r=>r.id===id),original.find(r=>r.id===id),'CFP hold unchanged');
  const card=byId.get(id);
  assert.equal(card.limit,'Reviewed evidence lacks complete award-to-project spending reconciliation; unknown draws and project expenditure unverified, not zero.');
  assert.equal(card.stage,'Evidence still needed · no submitted-request status asserted');
 }
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/Phoenix'});
 // Serve the checked-out static files directly; no production analytics or external requests.
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.hostname!=='hap-private.test')return route.fulfill({status:204,body:''});
  const rel=decodeURIComponent(u.pathname).replace(/^\//,'')||'index.html';const file=path.resolve(root,rel);
  if(!file.startsWith(root+path.sep))return route.fulfill({status:403,body:''});
  try{const ext=path.extname(file);return route.fulfill({status:200,contentType:({'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[ext]||'application/octet-stream',body:fs.readFileSync(file)});}catch{return route.fulfill({status:404,body:'Missing preview file'});}
 });
 const page=await context.newPage();page.on('pageerror',e=>results.errors.push(e.message));
 const origin='http://hap-private.test';
 for(const [scope,entry] of [['tucson','/search.html'],['phoenix','/phoenix/search.html']]){
  await page.goto(origin+entry);await page.locator('#region').selectOption(scope==='tucson'?'Tucson & Pima County':'Phoenix & Maricopa County');await page.locator('#page-size').selectOption('50');
  for(const r of fixture.records.filter(r=>r.scope===scope)){
   await page.locator('#q').fill(r.id);assert.equal(await page.locator('#groups .card').count(),1,r.id+' exact ID');
   await page.locator('#groups [data-open]').click();let text=await page.locator('#detail').innerText();assert(text.includes(r.recipient),r.id+' recipient');assert(text.includes(r.period),r.id+' period');assert(text.includes(r.stage),r.id+' stage');
   if(r.id!=='TUC-D16-CDBG19-CITY')assert(text.includes(r.locator),r.id+' locator');
   await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));text=await page.locator('#print-sheet').innerText();assert(text.includes(r.period));assert(text.includes(r.recipient));assert(text.includes(r.stage));assert.equal(await page.locator('#print-sheet .print-record').count(),1);
   if(r.id==='TUC-D16-CDBG19-CITY'){
    for(const a of ['$8,973,752','$8,973,753','$8,975,752.90','$7,581,033.64','$5,504,357'])assert(text.includes(a),a);
    assert(/remains open/i.test(text));await page.pdf({path:path.join(out,'Tucson-CDBG-full-evidence.pdf'),format:'A4',printBackground:true});
   }
   if(r.id==='PHX-D16-LIHTC-WILDROSE'){
    assert(text.includes('72 LIHTC units'));assert(text.includes('annual'));assert(text.includes('Kazan'));await page.pdf({path:path.join(out,'Wild-Rose-full-evidence.pdf'),format:'A4',printBackground:true});
   }
   if(r.id==='PHX-D16-HTF-538-25'){assert(text.includes('52 individuals'));await page.pdf({path:path.join(out,'Maricopa-Q3-full-evidence.pdf'),format:'A4',printBackground:true});}
   await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));await page.locator('#back').click();
   await page.locator('#q').fill('$'+r.amount.toLocaleString('en-US',{minimumFractionDigits:Number.isInteger(r.amount)?0:2,maximumFractionDigits:2}));
   assert(await page.locator('[data-record-key="'+byId.get(r.id).key+'"]').count(),r.id+' amount lookup');
   check(scope+' '+r.id+' ID / amount / detail / full print');
  }
 }
 await page.goto(origin+'/search.html');await page.locator('#page-size').selectOption('50');
 for(const [alias,id] of Object.entries(fixture.aliases)){
  await page.locator('#q').fill(alias);const target=byId.get(id);assert(await page.locator('[data-record-key="'+target.key+'"]').count(),alias+' alias');assert.equal(await page.locator('#groups .card').count(),1,alias+' single canonical result');
  await page.locator('#groups [data-open]').click();await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));let body=await page.locator('#print-sheet').innerText();assert(body.includes(alias),alias+' print');await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));await page.locator('#back').click();check('alias '+alias+' -> '+id);
 }
 for(const [term,id] of [['Kazan Apartments','PHX-D16-LIHTC-WILDROSE'],['Wild Rose Flats','PHX-D16-LIHTC-WILDROSE'],['Magnotto House','TUC-D16-SHTF-27-MAGNOTTO'],['Primavera rapid rehousing','TUC-D16-HTF-568-24'],['Moreland II','PHX-WEB-007']]){
  await page.locator('#q').fill(term);assert(await page.locator('[data-record-key="'+byId.get(id).key+'"]').count(),term);check('keyword '+term);
 }
 for(const region of ['Tucson & Pima County','Phoenix & Maricopa County']){
  await page.locator('#region').selectOption(region);
  for(const id of ['SRC-D16-SHTF2627','PHX-SRC-D16-SHTF2627','SRC-D16-LIHTC2026','PHX-SRC-D16-LIHTC2026','SRC-D16-HTFQ3','PHX-SRC-D16-HTFQ3']){
   await page.locator('#q').fill(id);const primary=id.replace(/^PHX-/,'');const target=byId.get(primary);assert(await page.locator('[data-record-key="'+target.key+'"]').count(),region+' shared source '+id);
   check(region+' source ID '+id);
  }
 }
 await page.locator('#region').selectOption('');await page.locator('#q').fill('AH30100042');assert.equal(await page.locator('#groups .card').count(),0);check('held AH30100042 absent');
 await page.locator('#q').fill('shelter reservations');const ids=await page.locator('#groups [data-open]').evaluateAll(a=>a.map(x=>x.dataset.open));assert.equal(new Set(ids).size,ids.length);assert.equal(current.filter(r=>r.id==='arizona-shelter-reservations-2026-11-19').length,1);check('one shared statewide shelter note; Search bookmark alias retained');
 // Open the actual regional canonical pages, not only Search's projected detail.
 for(const r of fixture.records){
  const record=byId.get(r.id),u=new URL(record.live);await page.goto(origin+u.pathname+u.hash);const card=page.locator('[id="'+decodeURIComponent(u.hash.slice(1))+'"]');await card.waitFor({state:'visible'});
  await page.waitForFunction(({id,period})=>document.getElementById(id)?.textContent.includes(period),{id:decodeURIComponent(u.hash.slice(1)),period:r.period}); const text=await card.textContent();assert(text.includes(r.period),r.id+' canonical period: '+text);assert(text.includes(r.recipient),r.id+' canonical recipient');assert(text.includes(r.stage),r.id+' canonical stage');
  results.canonicalSnapshots[u.pathname+u.hash]=await card.evaluate(n=>n.outerHTML);
  if(r.scope==='phoenix'){await page.evaluate(()=>{window.print=()=>{window.__printCalled=true;}});await page.locator('#pf-print').click();assert(await page.locator('#pf-paper').count());assert((await page.locator('#pf-paper').innerText()).includes(r.period));await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));}
  check('canonical '+r.id+(r.scope==='phoenix'?' / native regional print':''));
 }
 for(const id of ['PHX-WEB-007','pima-state-reservations-2026-11-19']){const u=new URL(byId.get(id).live);await page.goto(origin+u.pathname+u.hash);const c=page.locator('[id="'+u.hash.slice(1)+'"]');assert((await c.innerText()).includes('December 16, 2026'));results.canonicalSnapshots[u.pathname+u.hash]=await c.evaluate(n=>n.outerHTML);check('existing canonical '+id);}
 await page.setViewportSize({width:390,height:844});await page.goto(origin+'/phoenix/search.html');await page.locator('#q').fill('PHX-D16-LIHTC-WILDROSE');await page.locator('#groups [data-open]').click();assert(await page.locator('#detail').isVisible());await page.screenshot({path:path.join(out,'wild-rose-mobile.png'),fullPage:true});check('390px mobile Search detail');
 assert.equal(results.errors.length,0,'browser page errors');
 fs.writeFileSync(path.join(out,'test-results.json'),JSON.stringify(results,null,2));console.log('PASS total checks',results.checks.length);await browser.close();
})().catch(e=>{results.failure=e.stack;fs.writeFileSync(path.join(out,'test-results.json'),JSON.stringify(results,null,2));console.error(e);process.exit(1);});
