const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');const sourceRoot=path.resolve(__dirname,'..'),root=process.env.HAP_TEST_ROOT||sourceRoot,out=process.env.HAP_REVIEW_OUT||'/tmp/hap-combined';fs.mkdirSync(out,{recursive:true});
const spec=JSON.parse(fs.readFileSync(path.join(sourceRoot,'_data/dec17_public_records.json'))).records;
const raw=fs.readFileSync(path.join(root,'assets/unified-search-data.js'),'utf8');const all=JSON.parse(raw.split('window.HAP_UNIFIED_RECORDS=')[1].split(';\nwindow.HAP_UNIFIED_META=')[0]);const by=new Map(all.map(r=>[r.id,r]));
const funding=JSON.parse(fs.readFileSync(path.join(sourceRoot,'_data/phoenix_funding.json'))).rows;
assert.equal(funding.filter(r=>r.id==='PHX-FM17-HSC-CEILING').length,1);assert.equal(Number(funding.find(r=>r.id==='PHX-FM17-HSC-CEILING').amount),5375000);
for(const id of ['PHX-FM17-HSC-INCREASE','PHX-FM17-GIRASOL-ISSUE']){assert(!all.some(r=>r.id===id));assert(!funding.some(r=>r.id===id));assert(!raw.includes(id));}
const checks=[],errors=[],snapshots={};let browser;
const pass=s=>{checks.push(s);console.log('PASS',s);};
(async()=>{
 const {verifyWordingSearch}=await import('../.github/reader-qa/wording-transition.mjs');
 const historical=verifyWordingSearch(Buffer.from(raw)).toString();
 const prior=JSON.parse(historical.split('window.HAP_UNIFIED_RECORDS=')[1].split(';\n')[0]);
 const oldHSC=prior.find(r=>r.id==='PHX-FM17-HSC-CEILING');
 assert(/not a payment/i.test(oldHSC.limit));
 const hsc=by.get(oldHSC.id);
 assert.equal(hsc.limit,'Authority only, not payment or expenditure; do not add to earlier ceilings or amendments. Actual payments, executed amendment and intervening authority history unverified. Partly answered — adopted authority verified; execution, cumulative bridge, payment and outcomes open.');
 const girasol=by.get('PHX-WEB-020');
 const issuer=spec.find(s=>s.id===girasol.id).recipient;
 assert(prior.find(r=>r.id===girasol.id).desc.includes(issuer));
 assert(girasol.desc.includes('Phoenix IDA issuer/Girasol3, BX260202024, $7,000,000 issue price; closing field exactly “12/112026”, not normalized.'));
 assert(girasol.desc.includes('filed closing certificate, valid date, borrower/project-phase crosswalk unknown; no payment, expenditure, completed project or occupied unit.'));
 // Pin the unchanged indexed period independently of the reviewed display text.
 assert.equal(girasol.key,'phoenix:phoenix:PHX-WEB-020');
 assert.equal(require('node:crypto').createHash('sha256').update(girasol.period).digest('hex'),'f4009b042f75f2c320b89ad39baf524921513f7cd1a92e0d3af93e8014a87db2');
 const girasolPeriod="Girasol status card revised October 26, 2026. Its 2027 and 2028 entries are forecasts, not current status or completed outcomes. The separately dated FY2026-27 plan and October card give conflicting Phase III start forecasts; neither reconciliation nor completion established.";
 function checkReviewed(r,text){
  const clean=s=>s.replace(/\s+/g,' ');
  for(const fact of [r===girasol?girasolPeriod:r.period,r.stage,r.desc,r.limit,...r.citations.map(c=>c.label)])
   assert(clean(text).includes(clean(fact)),r.id+' '+fact);
 }
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 const context=await browser.newContext({timezoneId:'America/Phoenix'});
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.hostname!=='hap-private.test')return route.fulfill({status:204,body:''});const rel=decodeURIComponent(u.pathname).replace(/^\//,'')||'index.html';const f=path.resolve(root,rel);if(!f.startsWith(root+path.sep))return route.fulfill({status:403,body:''});try{return route.fulfill({status:200,contentType:({'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'})[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});}catch{return route.fulfill({status:404,body:'Missing'});}});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));const origin='http://hap-private.test';
 for(const width of [1280,390,320]){
  await page.setViewportSize({width,height:900});
  for(const s of spec){
   const r=by.get(s.id);assert(r,s.id);const scope=s.region==='Tucson/Pima'?'tucson':'phoenix';await page.goto(origin+(scope==='tucson'?'/search.html':'/phoenix/search.html'));await page.locator('#region').selectOption(r.region);await page.locator('#page-size').selectOption('50');
   const aliases=[s.id,...s.aliases];
   for(const id of aliases){await page.locator('#q').fill(id);await page.locator('#type').selectOption(r.type);assert.equal(await page.locator('#groups .card').count(),1,id+' unique canonical result');assert.equal(await page.locator('#groups [data-open]').getAttribute('data-open'),r.key);pass(width+' '+id+' canonical alias');}
   await page.locator('#q').fill(s.id);await page.locator('#groups [data-open]').click();let text=await page.locator('#detail').innerText();
   const recipient=r===girasol?'Phoenix IDA issuer/Girasol3, BX260202024':s.recipient;
   assert(text.includes(recipient),s.id+' issuer or recipient');
   // The old issuer clause remains verbatim in the evidence note. Detail uses the approved issuer and unresolved crosswalk wording.
   if(r===hsc || r===girasol)checkReviewed(r,text);
   for(const c of s.citations){assert(text.includes(c.id),s.id+' exact Source ID');assert(await page.locator('#detail a').evaluateAll((a,url)=>a.some(x=>x.href===url),c.url),s.id+' exact citation URL');}
   await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));text=await page.locator('#print-sheet').innerText();assert.equal(await page.locator('#print-sheet .print-record').count(),1);
   if(s.id==='PHX-FM17-HSC-CEILING'){assert(text.includes('$5,375,000'));assert(text.includes('$250,000'));checkReviewed(r,text);assert.equal(Number(r.lead.replace(/[$,]/g,'')),5375000);}
   if(s.id==='PHX-FM17-002'){for(const n of ['66,922','7,064','2,064','service connections'])assert(text.includes(n),n);assert(/not.*move-ins/i.test(text));}
   if(s.id==='PHX-WEB-020'){checkReviewed(r,text);for(const n of [issuer,'12/112026','$7,000,000','unverified'])assert(text.includes(n));assert.notEqual(r.type,'Funding');}
   if(s.id==='FQ-035'){assert(text.includes('7–0'));assert(text.includes('Open'));}
   if(width===1280)await page.pdf({path:path.join(out,s.id+'-search.pdf'),format:'A4',printBackground:true});
   if(width===1280 && (r===hsc || r===girasol)){
    const {execPDF}=await import('./pdf-tools.mjs');
    const pdf=path.join(out,s.id+'-search.pdf');
    const printed=execPDF('pdftotext',[pdf,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');
    checkReviewed(r,printed);
    if(r===girasol)assert(printed.includes(issuer));
    const links=execPDF('pdfinfo',['-url',pdf],{encoding:'utf8'}).split('\n').map(line=>line.split(' Annotation ')[1]);
    for(const c of r.citations)assert(links.includes(c.url),c.url);
   }
   await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),s.id+' overflow '+width);await page.screenshot({path:path.join(out,s.id+'-'+width+'.png'),fullPage:true});await page.locator('#back').click();
   await page.locator('#q').fill(s.id);await page.locator('#type').selectOption(r.type);assert.equal(await page.locator('#groups .card').count(),1);if(!(await page.locator('#facet').isVisible()))await page.locator('#more-filters summary').click();await page.locator('#facet').selectOption(r.filterSourceTypes[0]);assert.equal(await page.locator('#groups .card').count(),1);await page.locator('#program').selectOption(r.filterPrograms[0]);assert.equal(await page.locator('#groups .card').count(),1);
   await page.locator('#region').selectOption(scope==='tucson'?'Phoenix & Maricopa County':'Tucson & Pima County');assert.equal(await page.locator('#groups .card').count(),0);pass(width+' '+s.id+' filters and negative region control');
   // Open the real canonical page from this exact candidate.
   const u=new URL(r.live);await page.goto(origin+u.pathname+u.hash);const target=page.locator('[id="'+decodeURIComponent(u.hash.slice(1))+'"]');await target.waitFor({state:'visible'});const canonical=await target.innerText();assert(canonical.includes(s.id));
   if(s.id==='PHX-FM17-HSC-CEILING'){assert(canonical.includes('$250,000'));await page.evaluate(()=>window.print=()=>{});await page.locator('#pf-print').click();assert((await page.locator('#pf-paper').innerText()).includes('$5,375,000'));if(width===1280)await page.pdf({path:path.join(out,'HSC-native-print.pdf'),format:'A4',printBackground:true});}
   else if(s.id==='PHX-FM17-002')assert(canonical.includes('service connections'));
   else if(s.id==='PHX-WEB-020')assert(canonical.includes('12/112026'));
   else assert(canonical.includes('7–0'));
   snapshots[u.pathname+u.hash]=await target.evaluate(n=>n.outerHTML);pass(width+' '+s.id+' actual canonical card / citations / print');
  }
  for(const [term,id] of [['PHA2026-59','FQ-035'],['Key Campus','PHX-FM17-HSC-CEILING'],['5,375,000','PHX-FM17-HSC-CEILING'],['250,000','PHX-FM17-HSC-CEILING'],['service connections','PHX-FM17-002'],['BX260202024','PHX-WEB-020'],['12/112026','PHX-WEB-020']]){
   await page.goto(origin+'/search.html');await page.locator('#page-size').selectOption('50');await page.locator('#q').fill(term);assert(await page.locator('[data-record-key="'+by.get(id).key+'"]').count(),term+' reaches '+id);pass(width+' keyword/amount '+term);
  }
  for(const id of ['PHX-FM17-GIRASOL-ISSUE','PHX-FM17-HSC-INCREASE']){await page.locator('#q').fill(id);await page.locator('#type').selectOption('Funding');assert(!(await page.locator('#groups .card').evaluateAll((a,id)=>a.some(c=>c.dataset.recordKey.endsWith(':'+id)),id)));pass(width+' no standalone held ID '+id);}
 }
 assert.equal(errors.length,0);fs.writeFileSync(path.join(out,'test-results.json'),JSON.stringify({checks,errors,canonicalSnapshots:snapshots},null,2));await browser.close();console.log('PASS total',checks.length);
})().catch(async e=>{fs.writeFileSync(path.join(out,'test-results.json'),JSON.stringify({checks,errors,failure:e.stack,canonicalSnapshots:snapshots},null,2));console.error(e);if(browser)await browser.close();process.exit(1);});
