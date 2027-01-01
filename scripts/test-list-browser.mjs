import {execPDF} from './pdf-tools.mjs';
import assert from 'node:assert/strict';
import {decemberIndexIds} from './fixtures/_phoenix-december-index.mjs';
import {selectSearchRegion} from './browser-navigation.mjs';
import {spawn,execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const root=fileURLToPath(new URL('../',import.meta.url));
const base=process.env.LIST_TEST_BASE_URL||'http://127.0.0.1:8776';
const output=process.env.LIST_TEST_OUTPUT||'/tmp/hap-list-browser';mkdirSync(output,{recursive:true});
const server=process.env.LIST_TEST_BASE_URL?null:spawn('python3',['-m','http.server','8776','--bind','127.0.0.1'],{cwd:root,stdio:'ignore'});
const fixture=JSON.parse(readFileSync(new URL('./fixtures/six-entry-baseline.json',import.meta.url)));
const approvedLists=JSON.parse(readFileSync(new URL('./fixtures/_nov19-approved-lists.json',import.meta.url)));
const batchA=JSON.parse(readFileSync(new URL('./fixtures/phoenix-batch-a-nov20.json',import.meta.url)));
const priorPhoenixUpdates=approvedLists.phoenixUpdates.expectedIds;
const addedPhoenixUpdate='phoenix:PHX-WEB-037'; // The 71,128 explainer (038) belongs to Sources.
assert(batchA.addedRecordIds.includes(addedPhoenixUpdate.split(':')[1]),'Survey is an approved Batch A record');
const sharedArizonaReport='tucson:arizona-housing-research-2026-11-14';
const preAbcPhoenixUpdates=[...priorPhoenixUpdates,addedPhoenixUpdate,sharedArizonaReport];
const expectedPhoenixUpdates=[...preAbcPhoenixUpdates,'phoenix:abc-mainstream-plan-public-comment'];
assert.equal(new Set(expectedPhoenixUpdates).size,expectedPhoenixUpdates.length,'Independent approved Phoenix Update IDs are unique');
assert.deepEqual(preAbcPhoenixUpdates.filter(id=>!approvedLists.phoenixUpdates.sharedIds.includes(id)&&id!==sharedArizonaReport),[...approvedLists.phoenixUpdates.preSharedIds,addedPhoenixUpdate],'Approved shared stories preserve the existing Phoenix Update order');
const projectCatalogs=JSON.parse(readFileSync(new URL('../.github/reader-qa/project-cards-r5.json',import.meta.url)));
const priorPhoenixRecordIds=fixture.registers['phoenix/records.html'][0].map(r=>r.id);
const phoenixSourceInsertion=priorPhoenixRecordIds.indexOf(batchA.sourceInsertionAfter);
assert(phoenixSourceInsertion>=0,'Independent Phoenix source insertion anchor survives');
const batchAPhoenixRecordIds=[
 ...batchA.addedRecordIds,
 ...priorPhoenixRecordIds.slice(0,phoenixSourceInsertion+1),
 ...batchA.addedSourceIds,
 ...priorPhoenixRecordIds.slice(phoenixSourceInsertion+1),
];
assert.deepEqual(batchAPhoenixRecordIds,batchA.phoenixRecordFingerprints[0].map(r=>r.id),'Batch A fingerprints preserve the independently composed Phoenix record order');
const masterLeaseInsertion=batchAPhoenixRecordIds.indexOf('source-PHX-N19-07-01');
assert(masterLeaseInsertion>=0,'October Master Lease source remains an independent anchor');
const reconciliationInsertion=batchA.addedRecordIds.length;
let expectedPhoenixRecordIds=[
 ...batchAPhoenixRecordIds.slice(0,reconciliationInsertion),
 ...Array.from({length:13},(_,i)=>`PHX-WEB-${String(39+i).padStart(3,'0')}`),
 ...batchAPhoenixRecordIds.slice(reconciliationInsertion,masterLeaseInsertion),
 'source-PHX-N24-LEASE',
 ...batchAPhoenixRecordIds.slice(masterLeaseInsertion),
];
const laVictoriaSourceInsertion=expectedPhoenixRecordIds.indexOf('source-PHX-TEMPE-004');
assert(laVictoriaSourceInsertion>=0,'La Victoria’s prior source set remains an independent insertion anchor');
expectedPhoenixRecordIds.splice(laVictoriaSourceInsertion+1,0,'source-PHX-AZ-003');
const reconciliationSourceInsertion=expectedPhoenixRecordIds.indexOf('source-PHX-N19-03-01');
assert(reconciliationSourceInsertion>=0,'Treasury source sequence remains an independent anchor');
expectedPhoenixRecordIds.splice(reconciliationSourceInsertion,0,'source-PHX-EXT-PROJECT-116','source-PHX-EXT-PROJECT-117','source-PHX-ON-PROJECT-102','source-PHX-ON-PROJECT-103','source-PHX-ON-US-001');
const morelandSourceInsertion = expectedPhoenixRecordIds.indexOf('source-PHX-EXT-PROJECT-003');
assert(morelandSourceInsertion >= 0, 'Moreland Phase I source insertion anchor survives');
expectedPhoenixRecordIds.splice(morelandSourceInsertion, 0, 'source-PHX-EXT-PROJECT-005');
const hamcScheduleInsertion = expectedPhoenixRecordIds.indexOf('source-PHX-HAMC-002');
assert(hamcScheduleInsertion >= 0, 'Earlier HAMC schedule remains an independent anchor');
expectedPhoenixRecordIds.splice(hamcScheduleInsertion + 1, 0, 'source-PHX-HAMC-003');
expectedPhoenixRecordIds = decemberIndexIds(expectedPhoenixRecordIds, 'all');
assert.equal(new Set(expectedPhoenixRecordIds).size,expectedPhoenixRecordIds.length,'Independent approved Phoenix record IDs are unique');
const funding=JSON.parse(readFileSync(new URL('../_data/tucson_funding.json',import.meta.url)));
const legacyFunding=fixture.registers['funding-explorer.html'][0].map(row=>row.id);
const contexts=Object.keys(funding.register).filter(id=>!legacyFunding.includes(id));
const fundingOrder=[...legacyFunding,...funding.records.map(row=>row.id.toLowerCase()),...contexts];
const cardId=id=>contexts.includes(id)?'summary-'+id:id;
const specs=[
 ['evidence.html','#sources tbody tr','sources',0],['evidence.html','#questions tbody tr','questions',1],
 ['questions-records.html','[data-catalog-entry]','catalog',0],['funding-explorer.html','[data-catalog-entry]','catalog',0],['housing-projects.html','[data-catalog-entry]','catalog',0],
 ['phoenix/records.html','.record-card','records',0],['phoenix/questions.html','[data-connection-entry]','connections',0],['phoenix/projects.html','[data-connection-entry]','connections',0],['phoenix/comparisons.html','[data-connection-entry]','connections',0]
];
const oldQuestions=fixture.registers['questions-records.html'][0].map(r=>r.id);
assert.deepEqual(oldQuestions,Array.from({length:20},(_,i)=>'q-'+String(i+1).padStart(3,'0')));
const tucsonQuestions=[...oldQuestions,'q-021','q-022','q-023','q-035','q-038','q-039','q-040'];
assert.equal(new Set(tucsonQuestions).size,27);
const saved=[];let browser;
async function scopeHeaderVisible(page,selector){const box=await page.locator(selector).boundingBox();assert(box&&box.y>=0&&box.y+box.height<=900,'The selected report scope header is visible on opening');}
function pdfCheck(path,ids,leads=[]){
 const pages=execPDF('pdftotext',[path,'-'],{encoding:'utf8',maxBuffer:20*1024*1024}).split('\f').filter((p,i,a)=>i<a.length-1||p.trim());
 assert(pages.every(p=>p.trim().length>25),path+' has no blank/border-only pages');
 assert(pages.every(p=>!/^Record ID:/.test(p.trim().split('\n').at(-1))),path+' keeps record labels with their content');
 assert(!pages.at(-1).trim().startsWith('Full record in context'),path+' keeps the final context link with evidence');
 const text=pages.join(' ').replace(/\s+/g,' ');
 assert.equal((text.match(/Record ID:/g)||[]).length,ids.length,path+' records appear exactly once');
 assert.deepEqual([...text.matchAll(/Record ID: ([\w-]+)/g)].map(m=>m[1]),ids,path+' retains record order');
 for(const {id,title} of leads){
  const sheet=pages.find(t=>t.replace(/\s+/g,' ').includes('Record ID: '+id));
  assert(sheet?.replace(/\s+/g,' ').includes(title),`${path}: ${id} stays with its title`);
 }
 const links=execPDF('pdfinfo',['-url',path],{encoding:'utf8',maxBuffer:20*1024*1024});
 if(ids.length)assert(links.includes('https://'),'Clickable source/context links');
 assert(!links.includes(base),'Print links use canonical public addresses');saved.push({path,pages:pages.length,records:ids.length});
}
try{
 for(let i=0;i<40;i++){try{assert((await fetch(base+'/evidence.html')).ok);break;}catch(e){if(i===39)throw e;await new Promise(r=>setTimeout(r,100));}}
 browser=await chromium.launch({headless:true,...((process.env.CHROMIUM_PATH||existsSync('/usr/bin/chromium'))?{executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}:{})});
 const page=await browser.newPage({viewport:{width:1280,height:900},timezoneId:'Asia/Tokyo'}),errors=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
 await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 for(const [path,selector,prefix,index] of specs){
  const explorer=path==='funding-explorer.html';
  await page.goto(base+'/'+path);const expected=path==='questions-records.html'?tucsonQuestions:explorer?fundingOrder:path==='phoenix/records.html'?expectedPhoenixRecordIds:(projectCatalogs[path]?.order ?? fixture.registers[path][index].map(r=>r.id).concat(path==='evidence.html' && index===0 ? ['src-126','src-127'] : [])),seen=[];
  do{
   const ids=await page.locator(selector+':visible').evaluateAll(nodes=>nodes.map(n=>n.id));assert(ids.length<=6);seen.push(...ids);
   if(await page.locator('#'+prefix+'-next').isDisabled())break;
   await page.locator('#'+prefix+'-next').press('Enter');
  }while(seen.length<expected.length+6);
  assert.deepEqual(seen,explorer?expected.map(cardId):expected,path+' complete ordered pagination');assert.equal(new Set(seen).size,expected.length);
  // A late identifier must search the whole list, independent of its current page.
  const input=page.locator(path==='evidence.html'?'#search':path.startsWith('phoenix/records')?'#record-query':path.startsWith('phoenix/')?'#connection-query':'#catalog-search');
  const phrase=expected.at(-1);await input.fill(phrase);
  if(path==='evidence.html')await input.fill(phrase.replace(/^src-/,'SRC-'));
  assert(await page.locator('#'+(explorer?cardId(phrase):phrase)).isVisible(),'Search reaches last record '+phrase);
  if(explorer)assert.equal(await page.locator('#'+cardId(phrase)+' .tf-open').getAttribute('href'),'#'+phrase);
  assert.match(await page.locator('#'+prefix+'-page').textContent(),/^Page 1 /);
  await input.fill('no-record-594332');assert.equal(await page.locator(selector+':visible').count(),0);
  assert(await page.locator('#'+(path==='evidence.html'?prefix+'-empty':prefix==='records'?'record-empty':prefix==='catalog'?'catalog-empty':'connection-empty')).isVisible());
  await input.fill('');
  const late=expected.at(-1);await page.goto(base+'/'+path+'#'+encodeURIComponent(late));assert(await page.locator('#'+late).isVisible());
  if(explorer){
   assert(await page.locator('#tf-target > #'+late).isVisible());
   await page.locator('#tf-back').press('Enter');
   await page.locator('#tf-results').waitFor();
  }else{
   const linkedPage=await page.locator('#'+prefix+'-page').textContent();assert(linkedPage.includes('Page '+Math.ceil(expected.length/6)));
  }
  await input.fill('no-record-594332');
  await page.evaluate(id=>{const a=document.createElement('a');a.href='#'+id;a.id='repeat-list-link';a.textContent='Repeat linked record';document.querySelector('main').prepend(a);},late);
  await page.locator('#repeat-list-link').click();assert(await page.locator('#'+late).isVisible());
  assert.equal(await page.evaluate(()=>document.activeElement.id),late);
  if(explorer){
   // Opening the original article now preserves a filter that excludes it.
   assert(await page.locator('#tf-target > #'+late).isVisible());
   await page.locator('#tf-back').press('Enter');
   await page.locator('#catalog-empty').waitFor();
   assert.equal(await input.inputValue(),'no-record-594332');
   await input.fill('');
   for(let i=1;i<Math.ceil(expected.length/6);i++)await page.locator('#catalog-next').press('Enter');
   assert.equal(await page.locator('#catalog-page').textContent(),'Page '+Math.ceil(expected.length/6)+' of '+Math.ceil(expected.length/6));
  }else{
   assert.match(await page.locator('.list-link-notice').textContent(),/Filters|filters/);assert.equal(await input.inputValue(),'');
  }
  // Four unambiguous reports; current page is the late page, never an assumed first six.
  if(path==='evidence.html')await page.locator('#print-list').selectOption(prefix);
  const current=await page.locator(selector+':visible').evaluateAll(nodes=>nodes.map(n=>n.id));
  if(explorer)assert.deepEqual(current,expected.slice(Math.floor((expected.length-1)/6)*6).map(cardId));
  const stateBefore=await page.locator('#'+prefix+'-page').textContent();
  for(const scope of ['current','all'])for(const detail of ['compact','full']){
   await page.locator('#print-scope').selectOption(scope);await page.locator('#print-detail').selectOption(detail);
   await page.locator('#preview-print').press('Enter');await scopeHeaderVisible(page,'#search-print-output>h1');const ids=scope==='current'?(explorer?expected.slice(-current.length):current):expected;
   assert.deepEqual(await page.locator('#search-print-output>[data-print-record-id]').evaluateAll(ns=>ns.map(n=>n.dataset.printRecordId)),ids);
   const text=await page.locator('#search-print-output').textContent();assert(!text.includes('Search:'));assert(text.includes('MST (UTC−7)'));assert(text.includes('America/Phoenix'));
   assert.equal(await page.locator('#search-print-output details:not([open])').count(),0);
   const pdf=`${output}/${path.replaceAll('/','-').replace('.html','')}-${prefix}-${scope}-${detail}.pdf`;
   const leads=path==='evidence.html'?await page.locator('#search-print-output>[data-print-record-id]').evaluateAll(ns=>ns.map(n=>({id:n.dataset.printRecordId,title:n.querySelector('.print-record-lead>div:last-child').innerText.replace(/\s+/g,' ').trim()}))):[];
   await page.pdf({path:pdf,format:'Letter',tagged:true,displayHeaderFooter:false});pdfCheck(pdf,ids,leads);
   await page.locator('#close-print').press('Enter');assert.equal(await page.locator('#'+prefix+'-page').textContent(),stateBefore);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'preview-print');
  }
  // Native event contract: normal Ctrl+P always all matches / full, regardless of chooser.
  await page.locator('#print-scope').selectOption('current');await page.locator('#print-detail').selectOption('compact');
  await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
  assert.equal(await page.locator('#search-print-output>[data-print-record-id]').count(),expected.length);
  assert(await page.locator('#search-print-output').evaluate(n=>n.classList.contains('print-full')));
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  await input.fill('CDBG');await page.locator('#include-search-terms').check();await page.reload();
  assert.equal(await input.inputValue(),'');assert(!await page.locator('#include-search-terms').isChecked());
  console.log('PASS ordered pagination, full-set search, late/repeated links, 4 PDF scopes, Ctrl+P and reload:',path,prefix);
 }
 // A full Tucson source page 2, rather than only the one-record last page.
 // Check both paper sizes, details, every title and every canonical link.
 for(const prefix of ['sources','questions']){
  await page.goto(base+'/evidence.html');await page.reload();
  if(prefix==='sources')await page.locator('#sources-next').click();
  await page.locator('#print-list').selectOption(prefix);
  const rows=await page.locator('#'+prefix+' tbody tr:visible').evaluateAll(ns=>ns.map(n=>({id:n.id,title:n.children[1].innerText.replace(/\s+/g,' ').trim()})));
  assert.equal(rows.length,6);
  if(prefix==='sources')assert.deepEqual(rows.map(r=>r.id),['src-029','src-036','src-040','src-034','src-064','src-065']);
  const state=await page.locator('#'+prefix+'-page').textContent();
  for(const detail of ['compact','full'])for(const format of ['Letter','A4']){
   await page.locator('#print-scope').selectOption('current');await page.locator('#print-detail').selectOption(detail);await page.locator('#preview-print').click();
   const expectedLinks=await page.locator('#search-print-output a[href]').evaluateAll(ns=>ns.map(n=>n.href));
   const evidenceText=await page.locator('#search-print-output>[data-print-record-id]').evaluateAll(ns=>ns.flatMap(n=>{const walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),texts=[];while(walker.nextNode()){const text=walker.currentNode.textContent.trim();if(text)texts.push(text);}return texts;}));
   const pdf=`${output}/tucson-${prefix}-six-${detail}-${format}.pdf`;
   await page.pdf({path:pdf,format,tagged:true,displayHeaderFooter:false});pdfCheck(pdf,rows.map(r=>r.id),rows);
   const pdfText=execPDF('pdftotext',[pdf,'-'],{encoding:'utf8'}).replace(/\s/g,'');
   for(const text of evidenceText)assert(pdfText.includes(text.replace(/\s/g,'')),pdf+' retains evidence text: '+text);
   const links=execPDF('pdfinfo',['-url',pdf],{encoding:'utf8'});
   for(const url of expectedLinks)assert(links.includes(url),pdf+' retains link '+url);
   await page.locator('#close-print').click();assert.equal(await page.locator('#'+prefix+'-page').textContent(),state);
  }
 }
 // Independent registers and Back/Forward, including a shared query and a historical alias.
 await page.goto(base+'/evidence.html');await page.reload();await page.locator('#sources-next').press('Enter');await page.locator('#questions-next').press('Enter');
 await page.goBack();assert.match(await page.locator('#sources-page').textContent(),/^Page 2 /);assert.match(await page.locator('#questions-page').textContent(),/^Page 1 /);
 await page.goForward();assert.match(await page.locator('#questions-page').textContent(),/^Page 2 /);
 await page.locator('#search').fill('no-record-49494');await page.goto(base+'/evidence.html#src-073');
 // Same-document goto commits before the hashchange handler reveals its alias.
 // Synchronize with the required focus handoff, then retain both assertions.
 await page.waitForFunction(()=>document.activeElement.id==='src-024');assert(await page.locator('#src-024').isVisible());assert(await page.locator('.list-link-notice').isVisible());
 for(const [alias,canonical] of [['project-cost-table-2026','q-018'],['housing-first-reallocation-2026','q-019'],['unnamed-coc-decisions-2026','q-020']]){await page.goto(base+'/questions-records.html#'+alias);assert(await page.locator('#'+canonical).isVisible());await page.waitForFunction(id=>document.activeElement.id===id,canonical);assert.equal(await page.evaluate(()=>document.activeElement.id),canonical,'Empty aliases focus the real record');}
 for(const [alias,canonical] of [['PHX-WEB-001','PHX-WEB-002'],['PHX-WEB-022','PHX-WEB-020'],['PHX-CFP-011','source-PHX-CFP-011']]){await page.goto(base+'/phoenix/records.html#'+alias);assert(await page.locator('#'+canonical).isVisible());assert((await page.locator('.list-link-notice').textContent()).includes(alias));}
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:900});
  const records=base+'/phoenix/records.html';
  await page.goto(records);
  const query=page.locator('#record-query');
  await query.fill('Moreland');
  assert(await query.evaluate(field=>field===document.activeElement));
  await page.goto(records+'#BELL-04');
  await page.locator('#BELL-04').waitFor({state:'visible'});
  await page.waitForFunction(()=>document.activeElement.id==='BELL-04');
  await page.goBack();
  assert.equal(page.url(),records,'Back returns to the original address');
  assert.equal(await query.inputValue(),'Moreland','Back restores the focused Moreland query');
  assert(await query.evaluate(field=>field===document.activeElement));
  await page.goForward();
  assert.equal(page.url(),records+'#BELL-04');
  assert(await page.locator('#BELL-04').isVisible());
  for(const [view,topic,label] of [['source','Sources','source references'],['funding','Funding','funding entries'],['question','Questions','question entries'],['all','Search','evidence-browser entries']]){
   await page.locator('.record-views [data-view="'+view+'"]').click();
   const current=page.locator('.record-views [aria-pressed="true"]');
   assert.equal(await current.textContent(),view==='all'?'All entries':topic);
   const name='Phoenix & Maricopa County '+label;
   assert.equal(await page.locator('#records-pagination').getAttribute('aria-label'),name+' pages');
   assert.equal(await page.locator('#records-previous').getAttribute('aria-label'),'Previous page of '+name);
   assert.equal(await page.locator('#records-next').getAttribute('aria-label'),'Next page of '+name);
  }
  await page.goto(base+'/phoenix/projects/moreland.html');
  assert.equal(await page.locator('nav[aria-label="Main menu"]').count(),1);
  assert.equal(await page.locator('nav[aria-label="Main menu"]').getByRole('link',{name:'Phoenix & Maricopa County',exact:true,includeHidden:true}).getAttribute('href'),'../../phoenix.html');
  await page.goto(base+'/tucson/index.html');
  assert.equal(await page.locator('nav[aria-label="Main menu"]').count(),1);
  assert.equal(await page.locator('nav[aria-label="Main menu"]').getByRole('link',{name:'Tucson & Pima County',exact:true,includeHidden:true}).getAttribute('href'),'../tucson.html');
 }
 // Complete-index action is deliberately distinct from ordinary reports and clears filters.
 await page.goto(base+'/evidence.html');await page.locator('#search').fill('CDBG');
 await page.evaluate(()=>{window.print=()=>window.dispatchEvent(new Event('beforeprint'));});await page.locator('#print-all').click();
 assert(await page.locator('body').evaluate(n=>n.classList.contains('printing-complete-index')));
 assert.equal(await page.locator('#sources tbody tr:visible').count(),69);assert.equal(await page.locator('#questions tbody tr:visible').count(),20);
 assert.equal(await page.locator('#search').inputValue(),'');assert.equal(await page.locator('#search-print-output').count(),0);
 assert.equal(await page.locator('#source-id-crosswalk details:not([open])').count(),0);
 const complete=output+'/tucson-complete-index.pdf';await page.pdf({path:complete,format:'Letter',tagged:true});
 const completeText=execPDF('pdftotext',[complete,'-'],{encoding:'utf8',maxBuffer:10*1024*1024});
 for(const phrase of ['Let Readers Check the Evidence','SRC-125','Q-020','Website and Workbook Source-ID Crosswalk','Methodology, Source Quality'])assert(completeText.includes(phrase),phrase);
 assert(completeText.split('\f').filter(p=>p.trim()).every(p=>p.trim().length>25));
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));assert.equal(await page.locator('#sources tbody tr:visible').count(),6);
 // Unified search retains independent category orders, all/current print scopes,
 // Back/Forward, optional terms and explicit sharing using the new selects.
 const data=JSON.parse(readFileSync(new URL('../data/category-search.json',import.meta.url))).records;
 for(const path of ['search.html','phoenix/search.html']){
  await page.goto(base+'/'+path);const region=path.startsWith('phoenix/')?'phoenix':'tucson';
  await selectSearchRegion(page,region);
  for(const category of ['Sources','Questions','Funding','Updates','Projects']){
   await page.locator('#type').selectOption(category);
   const expected=await page.evaluate(({region,category})=>window.HAP_UNIFIED_RECORDS.concat(window.HAP_PUBLIC_PASSAGES.cards).filter(r=>(r.scope===region||r.scope==='shared')&&r.type===category).sort((a,b)=>a.title.localeCompare(b.title)).map(r=>r.key),{region,category});const seen=[];
   do{seen.push(...await page.locator('#groups article.card').evaluateAll(ns=>ns.map(n=>n.dataset.recordKey)));if(await page.locator('#next').isDisabled())break;await page.locator('#next').click();}while(seen.length<expected.length+6);
   assert.deepEqual(seen,expected);
   if(region==='phoenix'&&category==='Updates'){for(const id of expectedPhoenixUpdates)assert(seen.some(k=>k.endsWith(id)),id+' remains in Phoenix Updates');assert.equal(new Set(seen).size,seen.length);}
   const current=expected.slice(Math.floor((expected.length-1)/6)*6);
   for(const scope of ['all','current'])for(const mode of ['compact','full']){
    await page.locator('#print-scope').selectOption(scope);await page.locator(mode==='compact'?'#print-compact':'#print-full').click();
    await scopeHeaderVisible(page,'#print-sheet h1');
    assert.deepEqual(await page.locator('#print-sheet .print-record').evaluateAll(ns=>ns.map(n=>n.dataset.recordKey)),scope==='all'?expected:current);
    assert(!(await page.locator('#print-sheet').textContent()).includes('Search: “'));
    await page.locator('#close-print').click();
   }
   await page.locator('#q').fill('no-match-74389');assert(await page.locator('#widen').isVisible());assert(await page.locator('#print-full').isDisabled());
   await page.locator('#clear').click();assert.match(await page.locator('#page-count').textContent(),/^Page 1 /);
  }
  await page.locator('#type').selectOption('Sources');await page.locator('#q').fill(region==='tucson'?'Craycroft':'HOME');await page.locator('#next').click();
  const before=await page.locator('#page-count').textContent();await page.locator('#previous').click();await page.goBack();assert.equal(await page.locator('#page-count').textContent(),before);
  await page.locator('#include-search-terms').check();await page.locator('#print-compact').click();assert((await page.locator('#print-sheet').textContent()).includes('Search: “'));
  await page.locator('#close-print').click();await page.locator('.search-options summary').click();await page.locator('#create-search-link').click();
  const share=await page.locator('#shared-search-link').inputValue();const local=new URL(share);await page.goto(base+local.pathname+local.hash);
  assert(!await page.locator('#include-search-terms').isChecked());assert.equal(await page.locator('#page-count').textContent(),before);
  await page.reload();assert(!await page.locator('#include-search-terms').isChecked());assert.equal(await page.locator('#page-count').textContent(),before);
 }
 // Width/zoom reflow and tab access for every list; table scroll regions are intentional.
 for(const width of [320,390,768,1280])for(const path of [...new Set(specs.map(s=>s[0])),'search.html','phoenix/search.html']){
  await page.setViewportSize({width,height:900});await page.goto(base+'/'+path);
  if(path==='phoenix/search.html')await page.waitForURL(base+'/search.html');
  if(width===1280)await page.evaluate(()=>{document.body.style.zoom='2';});
  assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),path+' overflow '+width);
  await page.keyboard.press('Tab');assert(await page.locator('.skip').evaluate(n=>document.activeElement===n));
  await page.keyboard.press('Enter');assert(await page.locator('main').evaluate(n=>document.activeElement===n));
  if(path==='search.html'){
   await selectSearchRegion(page,'tucson');
   await page.locator('#type').selectOption('Findings');
   await page.locator('#q').fill('F-007');
   const finding=page.locator('#groups article.card:visible');
   assert.equal(await finding.count(),1);assert.match(await finding.innerText(),/\bF-007\b/);
   assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),'Finding overflow '+width);
   const open=finding.locator('[data-open]');
   await open.focus();await page.keyboard.press('Enter');
   assert(await page.locator('#record-title').evaluate(n=>document.activeElement===n));
   await page.locator('#back').press('Enter');await open.waitFor();
   assert(await open.evaluate(n=>document.activeElement===n));
  }
 }
 assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 writeFileSync(output+'/results.json',JSON.stringify({baseline:fixture.commit,pdfs:saved,errors},null,2));
 console.log('PASS privacy, explicit sharing without consent, independent registers, Back/Forward, aliases, complete index, all category orders/scopes, widths 320/390/768/1280, 200% CSS zoom and keyboard. Native ChromeVox/dialog testing is separate.');
}finally{await browser?.close();server?.kill();}
