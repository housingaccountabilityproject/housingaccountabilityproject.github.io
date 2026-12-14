const {chromium}=require('playwright');const {execFileSync}=require('node:child_process');const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
for(const [path,query] of [['search.html','SRC-100'],['phoenix/search.html','PHX-WEB-029']])for(const mode of ['compact','full']){
 let p=await b.newPage({viewport:{width:1280,height:800}});await p.goto('http://127.0.0.1:8876/'+path);await p.locator('#q').fill(query);await p.locator(mode==='compact'?'#print-compact':'#print-full').click();let pdf='/tmp/hap-evidence-'+query+'-'+mode+'.pdf';await p.pdf({path:pdf,format:'A4'});let text=execFileSync('pdftotext',[pdf,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');let urls=execFileSync('pdfinfo',['-url',pdf],{encoding:'utf8'});assert(text.includes('Record ID: '+query));
 if(query==='SRC-100'){for(const fact of ['Solera','August 11, 2026','September 1, 2026','posting end','separate final signed','occupancy'])assert(text.includes(fact),fact);assert(urls.includes('/erlink?f=ERR_900000010528814_'));assert(!urls.includes('/8818?'));assert(text.replace(/\s+/g,'').includes('/8818?'));}
 else{for(const fact of ['104 apartments','19 townhomes','109 rental units','opened and were leasing','$25,000,000','$6,959,200'])assert(text.includes(fact),fact);}
 console.log('PASS',query,mode,'qualifications, dates, amounts and linked sources');await p.close()}
 await b.close()})().catch(e=>{console.error(e);process.exit(1)});
