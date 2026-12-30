const {chromium}=require('playwright');const {execFileSync}=require('node:child_process');const assert=require('node:assert/strict');
// The source, qualifications and both unit counts must travel with the same
// printed record, even in multi-record reports. Only the historical control
// reads restored prose. The preview and PDF are always the current render.
let approved;
async function assertLaVictoria(page,pdf,urls){
 if(!approved){
  const {verifyWordingSearch}=await import('../.github/reader-qa/wording-transition.mjs');
  const raw=require('node:fs').readFileSync(require('node:path').join(__dirname,'../assets/unified-search-data.js'));
  const record=bytes=>JSON.parse(bytes.toString().split('window.HAP_UNIFIED_RECORDS=')[1].split(';\n')[0]).find(r=>r.id==='PHX-WEB-029');
  const prior=record(verifyWordingSearch(raw));
  for(const fact of ['104 apartments','19 townhomes','109 rental units','opened and were leasing','$25,000,000','$6,959,200'])assert((prior.desc+' '+prior.limit).includes(fact),fact);
  approved=record(raw);
 }
 const r=approved, article=page.locator('#print-sheet .print-record[data-record-key="'+r.key+'"]');
 assert.equal(await article.count(),1);
 const normalize=s=>s.replace(/\s+/g,' ').trim();
 const preview=normalize(await article.innerText());
 const blocks=pdf.split('Record ID: '+r.id+' · ');
 assert.equal(blocks.length,2);
 const printed=blocks[1].split('Record ID: ')[0];
 for(const field of [r.period,r.stage,r.desc,'Qualification: '+r.limit,r.periodExplanation]){
  assert(preview.includes(normalize(field)),r.id+' preview '+field);
  assert(printed.includes(normalize(field)),r.id+' PDF '+field);
 }
 const sources=await article.locator('li a').evaluateAll(nodes=>nodes.map(a=>({url:a.href,label:a.innerText})));
 assert.deepEqual(sources,r.citations);
 assert.equal(sources.length,6);
 for(const {label} of sources)assert(printed.includes(label),label);
 const annotations=urls.trim().split('\n').slice(1).map(line=>line.trim().split(/\s+/).at(-1));
 const start=annotations.indexOf(r.citations[0].url);
 assert(start>=0);
 assert.deepEqual(annotations.slice(start,start+7),[...r.citations.map(c=>c.url),r.live]);
}
module.exports=assertLaVictoria;
if(require.main===module)(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
for(const [path,query] of [['search.html','SRC-100'],['phoenix/search.html','PHX-WEB-029']])for(const mode of ['compact','full']){
 let p=await b.newPage({viewport:{width:1280,height:800}});await p.goto('http://127.0.0.1:8876/'+path);await p.locator('#q').fill(query);await p.locator(mode==='compact'?'#print-compact':'#print-full').click();let pdf='/tmp/hap-evidence-'+query+'-'+mode+'.pdf';await p.pdf({path:pdf,format:'A4'});let text=execFileSync('pdftotext',[pdf,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');let urls=execFileSync('pdfinfo',['-url',pdf],{encoding:'utf8'});assert(text.includes('Record ID: '+query));
 if(query==='SRC-100'){for(const fact of ['Solera','August 11, 2026','September 1, 2026','posting end','separate final signed','occupancy'])assert(text.includes(fact),fact);assert(urls.includes('/erlink?f=ERR_900000010528814_'));assert(!urls.includes('/8818?'));assert(text.replace(/\s+/g,'').includes('/8818?'));}
 else{
  // Poppler's default mode removes the printed hyphen from line-wrapped “for-sale”.
  const raw=execFileSync('pdftotext',['-raw',pdf,'-'],{encoding:'utf8'});
  await assertLaVictoria(p,raw.replace(/-\n/g,'-').replace(/\s+/g,' '),urls);
 }
 console.log('PASS',query,mode,'qualifications, dates, amounts and linked sources');await p.close()}
 await b.close()})().catch(e=>{console.error(e);process.exit(1)});
