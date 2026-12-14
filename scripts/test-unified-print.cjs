const {chromium}=require('playwright');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
for(const [path,q,id] of [['search.html','FUND-PUB-156','FUND-PUB-156'],['phoenix/search.html','PHX-FUND-0310','PHX-FUND-0310']]){
 let p=await b.newPage({viewport:{width:390,height:800}});const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:8876/'+path);await p.locator('#q').fill(q);assert.equal(await p.locator('.card').count(),1);
 for(const mode of ['compact','full']){
  const button=p.locator(mode==='compact'?'#print-compact':'#print-full');await button.press('Enter');assert(await p.locator('#print-sheet').isVisible());const txt=await p.locator('#print-sheet').innerText();assert(txt.includes('Record ID: '+id));assert(!txt.includes('Search: '+q));
  let filename='/tmp/'+id+'-'+mode+'.pdf';await p.pdf({path:filename,format:'A4',printBackground:true});let pdf=execFileSync('pdftotext',[filename,'-'],{encoding:'utf8'});assert(pdf.includes(id));assert(pdf.includes('Sources and locators'));assert(execFileSync('pdfinfo',['-url',filename],{encoding:'utf8'}).includes('http'));console.log('PASS',path,mode,'PDF bytes',fs.statSync(filename).size);
  await p.locator('#close-print').click();assert.equal(await p.locator('#q').inputValue(),q);assert(await button.evaluate(el=>document.activeElement===el));
 }
 await p.locator('#q').fill(q);const direct='/tmp/direct-'+id+'.pdf';await p.pdf({path:direct,format:'A4'});assert(execFileSync('pdftotext',[direct,'-'],{encoding:'utf8'}).includes('Record ID: '+id));assert(await p.locator('#print-sheet').isHidden());
 await p.locator('#q').fill('audit 2025');let count=parseInt(await p.locator('#count').innerText(),10);assert(count>6);assert.equal(await p.locator('.card').count(),6);await p.locator('#next').click();assert((await p.locator('#page-count').innerText()).includes('Page 2'));assert(await p.locator('#list-title').evaluate(el=>document.activeElement===el));
 await p.locator('#print-scope').selectOption('current');await p.locator('#print-compact').click();assert.equal(await p.locator('#print-sheet .print-record').count(),6);await p.locator('#close-print').click();assert((await p.locator('#page-count').innerText()).includes('Page 2'));
 await p.locator('#print-scope').selectOption('all');await p.locator('#print-full').click();assert.equal(await p.locator('#print-sheet .print-record').count(),count);await p.locator('#close-print').click();await p.locator('#q').fill('NoSuchResult819291');assert(await p.locator('#print-full').isDisabled());assert(await p.locator('#widen').isVisible());assert.deepEqual(errors,[]);console.log('PASS',path,'pagination, scopes, all results, focus, empty and print privacy');await p.close();}
await b.close()})().catch(e=>{console.error(e);process.exit(1)});
