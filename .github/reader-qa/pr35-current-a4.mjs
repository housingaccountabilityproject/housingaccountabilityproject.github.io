import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve, join} from 'node:path';
import {spawn, execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {execPDF} from '../../scripts/pdf-tools.mjs';

// Exercise the supported A4 print paths on the output audited by Reader Tools.
const here=fileURLToPath(new URL('.',import.meta.url));
const fixture=JSON.parse(readFileSync(join(here,'pr35-current-a4.json'),'utf8'));
const sourceRoot=resolve(here,'../..');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const canonical=path=>new URL(path,'https://housingaccountabilityproject.org/').href;
const norm=text=>text.normalize('NFKC').replace(/\s+/gu,' ').trim();
const recordLinks=fixture.records.map(r=>canonical(r.url));
function checkLinks(actual){
  assert.equal(actual.length,44,'44 independently inventoried matching records');
  assert.equal(new Set(actual).size,44,'No duplicate result destinations');
  assert.deepEqual([...actual].sort(),[...recordLinks].sort(),'Exact result destinations');
}
function checkFixture(){
  assert.equal(fixture.base,'65c92cfb91a90bb78844784c349112f78642d433');
  assert.equal(fixture.query,'Craycroft');
  assert.equal(fixture.records.length,44);
  assert.equal(fixture.contextUrls.length,96);
  assert(fixture.contextUrls.every(x=>x.startsWith('https://')));
  checkLinks(recordLinks);
}
checkFixture();
if(process.argv.includes('--self-test')){
  for(const bad of [recordLinks.slice(1),[...recordLinks,recordLinks[0]],recordLinks.map((x,i)=>i===0?canonical('evidence.html#q-016'):x)]){
    assert.throws(()=>checkLinks(bad),'Reject missing, duplicate or neighboring destinations');
  }
  console.log('PASS fixture inventory and wrong-destination controls; browser/PDF NOT RUN');
  process.exit(0);
}

const builtRoot=resolve(process.argv[2]||'');
const output=resolve(process.argv[3]||'');
assert(process.argv.length===4,'Usage: script BUILT_ROOT OUTPUT');
assert(existsSync(join(builtRoot,'search-all.html')),'Audited build required');
assert(!output.startsWith(sourceRoot+'/'),'Evidence must stay outside the checkout');
mkdirSync(output,{recursive:true});
const receipt={base:fixture.base,checkout:execFileSync('git',['rev-parse','HEAD'],{cwd:sourceRoot,encoding:'utf8'}).trim(),testMerge:process.env.GITHUB_SHA||null,fixtureSha256:hash(readFileSync(join(here,'pr35-current-a4.json'))),publicPins:{},cases:[]};
for(const [path,sha] of Object.entries(fixture.publicPins)){
  assert.equal(hash(readFileSync(join(sourceRoot,path))),sha,'Unchanged source '+path);
  assert.equal(hash(readFileSync(join(builtRoot,path))),sha,'Audited build identity '+path);
  receipt.publicPins[path]=sha;
}
const {chromium}=await import('playwright');
const require=createRequire(import.meta.url);
receipt.playwright=require('playwright/package.json').version;
const server=spawn('python3',['-m','http.server','8794','--bind','127.0.0.1','--directory',builtRoot],{stdio:'ignore'});
const base='http://127.0.0.1:8794';
let browser;
const queryLabel='Search: '+fixture.query;
const capture=async(name,action)=>{try{const detail=await action();receipt.cases.push({name,status:'PASS',detail});return detail;}catch(error){receipt.cases.push({name,status:'FAIL',error:error.stack});return null;}};
const inspect=page=>page.locator('#search-print-output').evaluate(report=>{
  const cards=[...report.querySelectorAll(':scope > article')];
  const style=getComputedStyle(report);
  return {title:report.querySelector('h1')?.textContent,header:[...report.querySelectorAll(':scope > p')].map(p=>p.textContent),queryMarks:report.querySelectorAll('mark[data-search-mark]').length,links:cards.map(c=>c.querySelector('h2 a')?.href),titles:cards.map(c=>c.querySelector('h2 a')?.textContent),context:[...report.querySelectorAll('div.print-source-urls > p')].map(p=>p.textContent),geometry:{width:style.width,maxWidth:style.maxWidth,margin:style.margin,padding:style.padding,linkLabelFont:cards[0]&&getComputedStyle(cards[0].querySelector('h2 a'),'::after').font}};
});
async function openReport(page,mode,includeTerms) {
  await page.emulateMedia({media:'screen'});
  await page.goto(base+'/search-all.html');
  await page.getByLabel('Search Tucson & Pima County research',{exact:true}).fill(fixture.query);
  await page.getByRole('button',{name:'Search',exact:true}).click();
  const terms=page.locator('#include-search-terms');
  assert(!(await terms.isChecked()),'Search terms are off on a fresh page');
  assert(await page.locator('#search-results mark[data-search-mark]').count()>0,'On-screen search still highlights matches');
  if(includeTerms)await terms.check();
  await page.locator('#print-scope').selectOption('all');
  await page.locator('#print-detail').selectOption('full');
  if(mode==='preview')await page.getByRole('button',{name:'Preview print results',exact:true}).click();
  else{
    // Substitute only the OS dialog, keeping the real selection and beforeprint.
    await page.evaluate(()=>{window.print=()=>window.dispatchEvent(new Event('beforeprint'));});
    await page.getByRole('button',{name:'Print search results',exact:true}).click();
  }
  await page.emulateMedia({media:'print'});
  const snapshot=await inspect(page);
  assert.equal(snapshot.header.includes(queryLabel),includeTerms,'Query header follows the print terms choice');
  assert.equal(snapshot.queryMarks>0,includeTerms,'Query highlighting follows the print terms choice');
  return snapshot;
}
const verifyPDF=(name,path,snapshot)=>{
  const audit=JSON.parse(execPDF('audit',[path],{encoding:'utf8',maxBuffer:80*1024*1024}));
  assert(audit.pages.length>0,'Nonempty PDF');
  assert(audit.pages.every(p=>Math.abs(p.width-595.3)<2&&Math.abs(p.height-841.9)<2),'Actual A4 geometry');
  for(const p of audit.pages)for(const word of p.words)assert(word[0]>=-1&&word[1]>=-1&&word[2]<=p.width+1&&word[3]<=p.height+1,'PDF text inside page bounds');
  const text=norm(audit.pages.map(p=>p.text).join(' '));
  assert(text.includes('Tucson & Pima County search results'),'Correct report');
  assert(text.includes('44 matching results'),'All-match identity');
  assert.equal(text.includes(queryLabel),snapshot.header.includes(queryLabel),'A4 text respects the print terms choice');
  const targets=audit.pages.flatMap(p=>p.links).map(l=>l.uri).filter(Boolean);
  for(const url of recordLinks)assert(targets.includes(url),'Clickable result retained '+url);
  // URL wrapping is checked separately from body wording and clickable targets.
  const urlText=audit.pages.map(p=>p.text).join('').replace(/\s/gu,'');
  for(const url of fixture.contextUrls)assert(urlText.includes(url),'Context URL retained '+url);
  const last=norm(audit.pages.at(-1).text);
  const tailLabeled=/Source-page links for context|Record URL:|Historical entry\./u.test(last);
  writeFileSync(join(output,name+'-pdf-audit.json'),JSON.stringify({pages:audit.pages.length,lastPage:last,tailLabeled,resultDestinations:recordLinks,geometry:audit.pages.map(p=>[p.width,p.height])},null,2));
  return {pages:audit.pages.length,tailLabeled,lastPage:last,links:targets.length};
};
try{
  for(let i=0;i<50;i++){try{assert((await fetch(base+'/search-all.html')).ok);break;}catch(error){if(i===49)throw error;await new Promise(r=>setTimeout(r,100));}}
  browser=await chromium.launch({headless:true});receipt.browser=browser.version();
  const snapshots={};
  for(const mode of ['direct','preview']){
    const context=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/Phoenix'});
    const page=await context.newPage();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    try{
      const ready=await capture(mode+'-supported-report',async()=>{
        const s=await openReport(page,mode,false);
        assert.equal(s.title,'Tucson & Pima County search results');
        assert(s.header.some(t=>t==='Full evidence · All matches'));
        checkLinks(s.links);
        assert.deepEqual([...new Set(s.context)].sort(),fixture.contextUrls,'All 96 context URLs');
        snapshots[mode]=s;writeFileSync(join(output,mode+'-report.json'),JSON.stringify(s,null,2));
        return {records:s.links.length,contextUrls:new Set(s.context).size,queryMarks:s.queryMarks,geometry:s.geometry};
      });
      if(ready){
        const path=join(output,'tucson-craycroft-'+mode+'-A4.pdf');
        const pdf=await capture(mode+'-actual-A4',async()=>{await page.pdf({path,format:'A4',tagged:true,displayHeaderFooter:false});return verifyPDF(mode,path,snapshots[mode]);});
        if(pdf)await capture(mode+'-labeled-final-page',()=>{assert(pdf.tailLabeled,'Final A4 page contains only unlabelled continuation URLs');return {pages:pdf.pages};});
      }
      await capture(mode+'-terms-opt-in',async()=>{
        const snapshot=await openReport(page,mode,true);
        checkLinks(snapshot.links);
        const name=mode+'-opt-in',path=join(output,'tucson-craycroft-'+name+'-A4.pdf');
        await page.pdf({path,format:'A4',tagged:true,displayHeaderFooter:false});
        return {...verifyPDF(name,path,snapshot),queryMarks:snapshot.queryMarks};
      });
      await capture(mode+'-page-errors',()=>assert.deepEqual(errors,[]));
    }finally{await context.close();}
  }
  if(snapshots.direct&&snapshots.preview)await capture('direct-preview-paper-parity',()=>{
    assert.deepEqual(snapshots.preview.geometry,snapshots.direct.geometry,'Same paper geometry');
    assert.deepEqual(snapshots.preview.links,snapshots.direct.links,'Same record order');
    assert.deepEqual(snapshots.preview.context,snapshots.direct.context,'Same context order');
    return snapshots.direct.geometry;
  });
}catch(error){receipt.cases.push({name:'runner',status:'FAIL',error:error.stack});}
finally{
  await browser?.close();server.kill();
  for(const name of ['direct-supported-report','direct-actual-A4','direct-labeled-final-page','direct-terms-opt-in','direct-page-errors','preview-supported-report','preview-actual-A4','preview-labeled-final-page','preview-terms-opt-in','preview-page-errors','direct-preview-paper-parity']){
    if(!receipt.cases.some(c=>c.name===name))receipt.cases.push({name,status:'NOT RUN',reason:'An earlier prerequisite failed'});
  }
  writeFileSync(join(output,'results.json'),JSON.stringify(receipt,null,2));
}
for(const c of receipt.cases)console.log(c.status,c.name,c.error?.split('\n')[0]||'');
if(receipt.cases.some(c=>c.status!=='PASS'))process.exitCode=1;
