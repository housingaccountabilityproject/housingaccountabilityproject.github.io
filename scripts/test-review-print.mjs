/* Actual top-document PDFs, with identical candidate data in legacy/fixed wrappers.
 * CDP printToPDF tests the print/event/layout path, not native keyboard/dialog UI.
 */
import assert from 'node:assert/strict';
import {selectSearchRegion} from './browser-navigation.mjs';
import {execFileSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {execPDF} from './pdf-tools.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const privateDir=mkdtempSync(join(tmpdir(),'hap-review-print-private-'));
const verified=process.env.REVIEW_PRINT_OUTPUT||'/tmp/hap-review-print-verified';mkdirSync(verified,{recursive:true});
const sourceIds=['src-029','src-036','src-040','src-034','src-064','src-065'];
const fixture=JSON.parse(readFileSync(new URL('./fixtures/six-entry-baseline.json',import.meta.url)));
const evidenceIds=fixture.registers['evidence.html'][0].map(r=>r.id).concat(['src-126','src-127']);
const results={candidate:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),native_dialog:false,chromevox:false,control:[],pdfs:[]};
const fixed=join(privateDir,'current.html'),legacy=join(privateDir,'legacy-control.html');
for(const [path,flags] of [[fixed,[]],[legacy,['--legacy-print']]])execFileSync('python3',['scripts/build-review-preview.py','--lists','--output',path,...flags],{cwd:root});
const norm=s=>s.replace(/\s+/g,'');
function audit(path){return JSON.parse(execPDF('audit',[path],{encoding:'utf8',maxBuffer:40*1024*1024}));}
function checkPDF(path,ids,texts,links){
 const a=audit(path),all=a.pages.map(p=>p.text).join('\n');
 assert.deepEqual([...all.matchAll(/Record ID:\s*([\w-]+)/g)].map(m=>m[1]),ids,'All selected records appear once and in order');
 assert(!all.includes('Six-entry Lists and Printing Review'),'Outer review controls are excluded');
 const blank=a.pages.map((p,i)=>({page:i+1,textLength:p.text.trim().length,links:p.links.length})).filter(p=>p.textLength<=25);
 if(blank.length){
  const dir='/tmp/hap-category-search';mkdirSync(dir,{recursive:true});
  copyFileSync(path,join(dir,'review-print-failed-'+basename(path)));
  writeFileSync(join(dir,'review-print-failure.json'),JSON.stringify({pdf:basename(path),blank,pages:a.pages.length,ids},null,2)+'\n');
 }
 assert(!blank.length,'No blank/border-only sheets');
 for(const text of texts)assert(norm(all).includes(norm(text)),'Evidence/qualification retained: '+text.slice(0,90));
 const urls=a.pages.flatMap(p=>p.links).map(l=>l.uri).filter(Boolean);
 for(const p of a.pages)for(const l of p.links){assert(!l.file,'No local file action');if(l.uri)assert(/^(https:|mailto:)/.test(l.uri),'Portable annotation '+l.uri);}
 for(const href of links)assert(urls.includes(href),'Clickable expected source/context target '+href);
 return {pages:a.pages.length,records:ids.length,links:urls.length,zero_local_targets:true};
}
let browser;
async function load(page,path,site='evidence.html',ready='#preview-print'){
 await page.goto(pathToFileURL(path).href);
 await page.locator('#site-preview').waitFor();
 if(site!=='evidence.html')await page.locator('[data-page="'+site+'"]').click();
 await page.waitForFunction(site=>document.getElementById('site-preview').contentDocument?.querySelector('link[rel="canonical"]')?.href.endsWith('/'+site),site);
 const frame=page.frames().find(f=>f.parentFrame()===page.mainFrame());
 await frame.waitForSelector(ready);return frame;
}
async function selectPreview(frame,{list='sources',detail='full',scope='current',next=true}={}){
 if(next)await frame.locator('#'+(list==='records'?'records':list)+'-next').click();
 if(await frame.locator('#print-list').isVisible())await frame.locator('#print-list').selectOption(list);
 await frame.locator('#print-scope').selectOption(scope);await frame.locator('#print-detail').selectOption(detail);
 await frame.locator('#preview-print').click();
 return await frame.locator('#search-print-output').evaluate(report=>({
  ids:[...report.querySelectorAll(':scope>[data-print-record-id]')].map(n=>n.dataset.printRecordId),
  texts:[...report.querySelectorAll(':scope>[data-print-record-id]')].flatMap(n=>{const w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),a=[];while(w.nextNode()){const t=w.currentNode.textContent.trim();if(t)a.push(t);}return a;}),
  links:[...report.querySelectorAll('a[href]')].map(a=>a.href)
 }));
}
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:existsSync('/usr/bin/chromium')?{executablePath:'/usr/bin/chromium'}:{})});
 const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 // Same candidate and geometry: change focus only, without fixing the wrapper.
 for(const focus of ['outer','report']){
  const f=await load(page,legacy);assert.deepEqual((await selectPreview(f)).ids,sourceIds);
  if(focus==='outer')await page.locator('[data-width="wide"]').focus();else await f.locator('#print-results').focus();
  const pdf=join(privateDir,'control-'+focus+'.pdf');await page.pdf({path:pdf,format:'Letter',displayHeaderFooter:false});
  const a=audit(pdf),text=a.pages.map(p=>p.text).join('\n');
  const ids=[...text.matchAll(/Record ID:\s*([\w-]+)/g)].map(m=>m[1]);
  assert(text.includes('Six-entry Lists and Printing Review'),'Control prints outer controls');
  assert(ids.includes('src-029')&&ids.length<6,'Control clips the six-record report');
  results.control.push({focus,pages:a.pages.length,ids,clipped:true});
 }
 for(const format of ['Letter','A4'])for(const detail of ['compact','full'])for(const focus of ['outer','report']){
  const f=await load(page,fixed),expected=await selectPreview(f,{detail});assert.deepEqual(expected.ids,sourceIds);
  const before=await f.evaluate(()=>({page:document.getElementById('sources-page').textContent,search:document.getElementById('search').value}));
  if(focus==='outer')await page.locator('[data-width="wide"]').focus();else await f.locator('#print-results').focus();
  const name=`tucson-six-${detail}-${format}-${focus}`,pdf=join(privateDir,name+'.pdf');
  await page.pdf({path:pdf,format,tagged:true,displayHeaderFooter:false});
  const stats=checkPDF(pdf,expected.ids,expected.texts,expected.links);copyFileSync(pdf,join(verified,name+'.pdf'));
  await page.waitForTimeout(30);
  assert.equal(await page.locator('[data-review-print-copy]').count(),0,'Projection removed');
  assert.equal(await f.locator('#search-print-output>[data-print-record-id]').count(),6,'Preview remains usable');
  if(focus==='report')assert.equal(await f.evaluate(()=>document.activeElement.id),'print-results');
  else assert.equal(await page.evaluate(()=>document.activeElement.dataset.width),'wide');
  await f.locator('#close-print').click();
  assert.equal(await f.locator('#sources-page').textContent(),before.page);assert.equal(await f.locator('#search').inputValue(),before.search);
  assert.equal(await f.evaluate(()=>document.activeElement.id),'preview-print');
  results.pdfs.push({name,...stats,focus_restored:true});
 }
 for(const site of ['evidence.html','phoenix/records.html']){
  const f=await load(page,fixed,site),list=site==='evidence.html'?'questions':'records';
  const expected=await selectPreview(f,{list});
  // The report button routes to the top-level request exactly once. No dialog
  // outcome is inferred from this spy; the real PDF path is checked separately.
  await page.evaluate(()=>{window.savedPrint=window.print;window.printCalls=0;window.print=()=>window.printCalls++;});
  await f.locator('#print-results').click();assert.equal(await page.evaluate(()=>window.printCalls),1);
  await page.evaluate(()=>{window.print=window.savedPrint;});
  const name=site==='evidence.html'?'tucson-questions-six-full':'phoenix-six-full',pdf=join(privateDir,name+'.pdf');
  await page.pdf({path:pdf,format:'Letter',tagged:true,displayHeaderFooter:false});
  const stats=checkPDF(pdf,expected.ids,expected.texts,expected.links);copyFileSync(pdf,join(verified,name+'.pdf'));results.pdfs.push({name,...stats,button_route:'one top-level request'});
 }
 // A normal-list root print honors the candidate's All/Full contract and restores page 2.
 {
  const f=await load(page,fixed);await f.locator('#sources-next').click();
  await f.locator('#print-scope').selectOption('current');await f.locator('#print-detail').selectOption('compact');
  const pdf=join(privateDir,'normal-list.pdf');await page.pdf({path:pdf,format:'Letter',displayHeaderFooter:false});
  const stats=checkPDF(pdf,evidenceIds,[],[]);copyFileSync(pdf,join(verified,'normal-list.pdf'));
  await page.waitForTimeout(30);assert.match(await f.locator('#sources-page').textContent(),/^Page 2 /);assert.equal(await f.locator('#search-print-output').count(),0);
  results.pdfs.push({name:'normal-list-all-full',...stats});
 }
 // Complete-index button routes through the same projection, preserving internal links.
 for(const format of ['Letter','A4']){
  const f=await load(page,fixed);const linksBefore=await f.locator('a[href]').evaluateAll(ns=>ns.map(n=>n.getAttribute('href')));
  await page.evaluate(()=>{window.savedPrint=window.print;window.print=()=>{};});await f.locator('#print-all').click();await page.evaluate(()=>{window.print=window.savedPrint;});
  const name='complete-'+format,pdf=join(privateDir,name+'.pdf');await page.pdf({path:pdf,format,tagged:true,displayHeaderFooter:false});
  const a=audit(pdf),text=a.pages.map(p=>p.text).join('\n');
  for(const id of ['SRC-125','Q-020'])assert(text.includes(id));
  assert(!text.includes('Six-entry Lists and Printing Review'));assert(!/Showing 1[–-]6/.test(text));
  for(const p of a.pages){assert(p.text.trim().length>25);for(const l of p.links){assert(!l.file);if(l.uri)assert(/^(https:|mailto:)/.test(l.uri));if([1,4].includes(l.kind))assert(l.page>=0&&l.page<a.pages.length);}}
  await page.waitForTimeout(30);assert.equal(await f.evaluate(()=>document.activeElement.id),'print-all');
  assert.deepEqual(await f.locator('a[href]').evaluateAll(ns=>ns.map(n=>n.getAttribute('href'))),linksBefore);
  copyFileSync(pdf,join(verified,name+'.pdf'));results.pdfs.push({name,pages:a.pages.length,zero_local_targets:true,complete_focus_restored:true});
 }
 // Category browsers use a different print-sheet implementation. Exercise that
 // wrapper path in both regions, rather than repeating already confirmed native
 // source-register methods or assuming one report implementation covers another.
 for(const region of ['tucson','phoenix'])for(const detail of ['full','compact']){
  const f=await load(page,fixed,'search.html','#q');
  await selectSearchRegion(f,region);
  if(region==='tucson'){
   await f.locator('#type').selectOption('Sources');await f.locator('#q').fill('HUD');
   await f.locator('#more-filters summary').click();
   await f.locator('#facet').selectOption('Plans & performance reports');
  }else{
   await f.getByRole('button',{name:'Funding',exact:true}).click();await f.locator('#q').fill('year:unknown');
  }
  await f.locator('#print-scope').selectOption('all');
  const button=detail==='full'?'print-full':'print-compact';await f.locator('#'+button).click();
  const expected=await f.locator('#print-sheet').evaluate(sheet=>({
   ids:[...sheet.querySelectorAll('.print-record')].map(n=>[...n.children].find(c=>c.tagName==='P'&&c.textContent.startsWith('Record ID: ')).textContent.slice(11).split(' · ')[0]),
   texts:[...sheet.querySelectorAll('.print-record')].flatMap(n=>{const w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),a=[];while(w.nextNode()){const t=w.currentNode.textContent.trim();if(t)a.push(t);}return a;}),
   links:[...sheet.querySelectorAll('.print-record a[href]')].map(a=>a.href)
  }));
  // The two December 30 descriptions now explicitly mention HUD within their existing plan facet.
  assert(expected.ids.length>6,'All matches extend beyond the screen page');if(region==='tucson')assert.deepEqual(expected.ids,[
   'SRC-060','SRC-QC31-06',
   'IDIS-CDBG-PIMA2010','IDIS-CDBG-PIMA2011','IDIS-CDBG-PIMA2012','IDIS-CDBG-PIMA2013','IDIS-CDBG-PIMA2014','IDIS-CDBG-PIMA2015','IDIS-CDBG-PIMA2017','IDIS-CDBG-PIMA2018','IDIS-CDBG-PIMA2019',
   'IDIS-CDBG-TUCS2014','IDIS-CDBG-TUCS2015','IDIS-CDBG-TUCS2018','IDIS-CDBG-TUCS2019',
   'CPD-AAP-1610','CPD-AAP-7516','CPD-AAP-8195','CPD-AAP-10676','CPD-AAP-1611','CPD-AAP-8196','CPD-AAP-7090',
   'SRC-036','SRC-027','SRC-105','SRC-295','SRC-297','SRC-298','TUC-PROP-PIMA-CAPER-PY2025','TUC-PROP-PIMA-CAPER-PY2024','SRC-D21D-PRIM-PAV','SRC-026','SRC-023','TUC-PROP-CAPER-PY2022-SHELTER-5190','SRC-075'
  ]);
  else assert.equal(expected.ids.length,23);
  const name=region+'-category-all-'+detail,pdf=join(privateDir,name+'.pdf');
  await page.pdf({path:pdf,format:'Letter',tagged:true,displayHeaderFooter:false});
  const stats=checkPDF(pdf,expected.ids,expected.texts,expected.links);
  const printText=audit(pdf).pages.map(p=>p.text).join(' ');
  assert(!norm(printText).includes(norm('Browse the broader published record index')),'Only the selected search report is printed');
  copyFileSync(pdf,join(verified,name+'.pdf'));
  await f.locator('#close-print').click();
  assert.equal(await f.locator('#q').inputValue(),region==='tucson'?'HUD':'year:unknown');assert.equal(await f.evaluate(()=>document.activeElement.id),button);
  results.pdfs.push({name,...stats,return_query_focus_preserved:true});
 }
 assert.deepEqual(errors,[]);copyFileSync(fixed,join(verified,'HAP-Embedded-Review.html'));
 writeFileSync(join(verified,'results.json'),JSON.stringify(results,null,2)+'\n');
 console.log('PASS fixed/legacy wrapper A/B; focus inside/outside; '+results.pdfs.length+' actual portable PDFs; button route, complete index and restoration. Native Ctrl+P/Save/Cancel and ChromeVox remain unverified.');
}finally{await browser?.close();rmSync(privateDir,{recursive:true,force:true});}
