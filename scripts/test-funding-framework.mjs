/* Browser checks of the draft UI and explicitly synthetic edge cases. No period research is verified here. */
import assert from 'node:assert/strict';
import {selectSearchRegion} from './browser-navigation.mjs';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {execPDF} from './pdf-tools.mjs';
import {decemberAdditions, verifyDecemberInventory} from '../.github/reader-qa/dec22-approved-inventory.mjs';
import {verifyJanuarySearch} from '../.github/reader-qa/january-transition.mjs';
import {verifyWordingSearch} from '../.github/reader-qa/wording-transition.mjs';
import {adohAdditions} from '../.github/reader-qa/adoh-q1-transition.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const base=process.env.FUNDING_TEST_BASE_URL||'http://127.0.0.1:8773';
const output=process.env.FUNDING_TEST_OUTPUT||'/tmp/hap-funding-framework';
mkdirSync(output,{recursive:true});
const phoenixRegister=JSON.parse(readFileSync(new URL('../_data/phoenix_funding.json',import.meta.url))).rows;
const approvedLists=JSON.parse(readFileSync(new URL('./fixtures/_nov19-approved-lists.json',import.meta.url)));
const reconciliationRecordIds=Array.from({length:13},(_,i)=>`PHX-WEB-${String(39+i).padStart(3,'0')}`);
const reviewedCleanupIds=['PHX-WEB-041','PHX-WEB-042','PHX-WEB-044','PHX-WEB-045','PHX-WEB-046','PHX-WEB-047','PHX-WEB-048','PHX-WEB-050','PHX-WEB-051'];
const cleanupReview=JSON.parse(readFileSync(new URL('../data/unified-nine-findings-review.json',import.meta.url)));
assert.deepEqual(cleanupReview.map(row=>row.id).sort(),[...reviewedCleanupIds].sort(),'exact nine approved Phoenix cleanup findings');
const approvedPhoenixSourceYearMatches=[
 {id:'PHX-WEB-039',years:['2021','2022'],unknown:true},
 {id:'PHX-WEB-040',years:['2022','2023'],unknown:true},
 {id:'PHX-WEB-043',years:['2021','2022'],unknown:true},
 {id:'PHX-WEB-049',years:['2021','2022'],unknown:true},
];
assert.deepEqual(approvedLists.candidatePeriodAdditions,approvedPhoenixSourceYearMatches,'Independent approved review list: exactly four mixed Phoenix source-year records');
const sourceYearEvidenceIds=new Set(approvedPhoenixSourceYearMatches.map(row=>row.id));
assert.deepEqual(reconciliationRecordIds.filter(id=>sourceYearEvidenceIds.has(id)),approvedPhoenixSourceYearMatches.map(row=>row.id),'Reviewed IDs retain the approved reconciliation order');
const baselineReviewedPeriodCount=23;
const expectedPhoenixReviewedPeriodCount=27;
assert.equal(baselineReviewedPeriodCount+approvedPhoenixSourceYearMatches.length,expectedPhoenixReviewedPeriodCount,'23 prior reviewed-period records plus exactly four approved IDs');
const expectedPhoenixFunding=[...reconciliationRecordIds,...approvedLists.phoenixFunding.expectedIds];
const mixedYearIds=new Set(['BELL-06','PHX-WEB-012',...sourceYearEvidenceIds]);
const log=[],pdfs=[],errors=[];
const yearsById={
 'MC-HOME-WEB-001':['2027','2028'],'PHX-WEB-012':['2024'],
 'PHX-CFP-WEB-001':['2026'],'PHX-CFP-WEB-002':['2026'],'PHX-CFP-WEB-004':['2025'],'PHX-CFP-WEB-005':['2026'],
 'BELL-06':['2019','2020'],
 'FUND-PUB-001':['2024','2025'],'FUND-PUB-002':['2026','2027'],'FUND-PUB-003':['2024','2025'],
 'FUND-PUB-004':['2025','2026'],'FUND-PUB-005':['2025','2026'],'FUND-PUB-006':['2024','2025'],'FUND-PUB-007':['2024','2025','2026'],
 'county-price-funding-2026':['2025','2026','2027','2028','2029','2030','2031','2032'],'county-funding-fy27-q1':['2026','2027'],
 'federal-allocations-2026':['2026','2027'],'coc-request-2026':['2026']
};
const cleanupYears={
 'PHX-WEB-041':['2022','2023'],'PHX-WEB-042':['2026'],'PHX-WEB-044':['2026'],
 'PHX-WEB-045':['2026'],'PHX-WEB-046':['2026'],'PHX-WEB-047':['2026'],
 'PHX-WEB-048':['2026'],'PHX-WEB-050':['2026'],'PHX-WEB-051':['2026'],
};
for(const {id,years} of approvedPhoenixSourceYearMatches)yearsById[id]=years;
for(const row of approvedLists.periodAdditions)if(row.years.length)yearsById[row.id]=row.years;
// These six joint reports identify two fiscal years, not a single award year.
for(const {id,year} of phoenixRegister)if(/^\d{4}$/.test(year))yearsById[id]=[year];
// Search uses reviewed reporting-period years for the nine added findings.
// The older records page has separate funding-period annotations; keep its
// expected values independent so a reporting year is not treated as an award year.
const fundingPageYearsById={...yearsById};
for(const [id,years] of Object.entries(cleanupYears))yearsById[id]=years;
// The Explorer filters on the reported label. Unified Search also supports
// calendar overlap for legacy dated periods, checked independently above.
const tucson=JSON.parse(readFileSync(new URL('../_data/tucson_funding.json',import.meta.url)));
const previous=JSON.parse(readFileSync(new URL('./fixtures/six-entry-baseline.json',import.meta.url)));
const legacy=previous.registers['funding-explorer.html'][0].map(row=>row.id);
const contextual=Object.keys(tucson.register).filter(id=>!legacy.includes(id));
const additional=tucson.records.map(row=>row.id.toLowerCase());
const explorerOrder=[...legacy,...additional,...contextual];
const cardId=id=>contextual.includes(id)?'summary-'+id:id;
const explorerYears=new Map(Object.entries(tucson.register).map(([id,row])=>[id,row.periods.map(pair=>pair[1])]));
for(const row of tucson.records){
 assert(!yearsById[row.id],'Funding IDs must be distinct');
 yearsById[row.id]=[row.year];
 explorerYears.set(row.id.toLowerCase(),[row.year]);
}
const addedIds=new Map(tucson.records.map(row=>[row.id.toLowerCase(),row.id]));
const normalize=id=>addedIds.get(id)||(id.startsWith('fund-pub-')?id.toUpperCase():id);
const phoenixNarratives=[...approvedLists.phoenixCategoryFundingBaselineIds,...approvedPhoenixSourceYearMatches.map(row=>row.id)];
const approvedSearchIds={
 tucson:[...legacy.map(normalize),...contextual,...additional.map(normalize)],
 phoenix:[...phoenixNarratives,...phoenixRegister.map(row=>row.id),...reviewedCleanupIds]
};
const priorSearchIds=structuredClone(approvedSearchIds);
for(const row of decemberAdditions.filter(row=>row.type==='Funding')){
 assert(!yearsById[row.id],'December Funding IDs are new');
 yearsById[row.id]=row.years.map(String);
 approvedSearchIds[row.scope].push(row.id);
}
const priorSearchYearsById=structuredClone(yearsById);
const adohFunding=adohAdditions.filter(row=>row.type==='Funding');
assert.deepEqual(adohFunding.map(row=>row.id),['PHX-D23-HTFQ1-412-24','PHX-D23-HTFQ1-912-26','TUC-D23-HTFQ1-917-26','TUC-D23-HTFQ1-920-24','TUC-D23-HTFQ1-925-24'],'exact five reviewed Q1 funding additions');
for(const row of adohFunding){
 assert(!yearsById[row.id],'ADOH Funding IDs are new');
 yearsById[row.id]=row.years.map(String);
 approvedSearchIds[row.scope].push(row.id);
}
// The original Q3 row is preserved above; its separate reviewed Q1 note adds
// calendar 2026 / SFY2027 search membership without replacing its primary period.
yearsById['PHX-D16-HTF-538-25']=['2026','2027'];
const searchKey=id=>[...decemberAdditions,...adohAdditions].find(row=>row.id===id)?.key||'tucson:tucson:funding-explorer.html#'+id.toLowerCase();
const reviewDate='Funding-period evidence checked: 2026-11-13.';
const priceExplanation='The two Pima County PRICE agreements cover July 1, 2026 through June 30, 2029. They are part of, not additional to, the City of Tucson’s broader federal PRICE award, which runs from January 15, 2025 through September 20, 2032.';
function match(id,value){id=normalize(id);return !value||(value==='__not_applicable'?id==='PHX-CFP-WEB-006':value==='__unknown'||value==='__unindexed'?(!yearsById[id]||mixedYearIds.has(id))&&id!=='PHX-CFP-WEB-006':(yearsById[id]||[]).includes(value));}
function matchFundingPage(id,value){id=normalize(id);return !value||(value==='__not_applicable'?id==='PHX-CFP-WEB-006':value==='__unknown'||value==='__unindexed'?(!fundingPageYearsById[id]||mixedYearIds.has(id))&&id!=='PHX-CFP-WEB-006':(fundingPageYearsById[id]||[]).includes(value));}
const note=(width,surface,label,matches)=>log.push({width,surface,label,...(matches===undefined?{}:{matches}),passed:true});
const focus=locator=>locator.evaluate(n=>n===document.activeElement);
let browser;
async function open(width,path){
 const page=await browser.newPage({viewport:{width,height:1100},...(width<600?{isMobile:true,hasTouch:true}:{})});
 page.on('pageerror',e=>errors.push({width,path,message:e.message}));
 await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 await page.goto(base+path);return page;
}
async function fits(page,label){assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),label+' fits viewport');}
async function share(page,expected){
 await page.locator('.search-options details > summary').click();
 await page.locator('#create-search-link').click();
 const url=new URL(await page.locator('#shared-search-link').inputValue());
 const payload=JSON.parse(decodeURIComponent(url.hash.slice('#hap-search='.length)));
 for(const [key,value] of Object.entries(expected))assert.equal(payload.state[key],value,'shared '+key);
 assert.equal(url.origin,'https://housingaccountabilityproject.org');
 await page.goto(base+url.pathname+url.hash);
 await page.reload(); // An explicit shared URL must also survive a fresh document load.
}
async function pdf(page,name,ids,format='Letter',period='',datedReview=reviewDate){
 const path=`${output}/${name}.pdf`;
 await page.pdf({path,format,printBackground:false,tagged:true,timeout:90000});
 const text=execPDF('pdftotext',[path,'-'],{encoding:'utf8',maxBuffer:8*1024*1024}).replace(/\s+/g,' ');
 if(period){
  assert(text.includes(period),name+' correct period and year basis in PDF');
  // PDF extraction inserts whitespace when Chromium wraps an ISO date after a hyphen.
  assert(text.replace(/(\d-)[ ]+(?=\d)/g,'$1').includes(datedReview),name+' dated period review in PDF');
 }else{
  assert(text.includes('Funding year / period'),name+' period label in PDF');
  assert(text.includes('Period evidence checked')||text.includes('funding-period review pending'),name+' period review status in PDF');
 }
 for(const id of ids)assert(text.includes('Record ID: '+id),name+' retains '+id);
 const links=execPDF('pdfinfo',['-url',path],{encoding:'utf8',maxBuffer:8*1024*1024});
 const audit=JSON.parse(execPDF('audit',[path],{encoding:'utf8',maxBuffer:80*1024*1024}));
 assert(audit.pages.every(p=>p.text.trim().length>25),name+' no blank/border-only pages');
 assert(!/file:\/\/|https?:\/\/(?:127\.0\.0\.1|localhost)/.test(links),name+' portable destinations');
 assert(links.includes('https://'),name+' clickable evidence');
 pdfs.push({file:name+'.pdf',records:ids.length,passed:true});
}
async function primary(width,scope){
 const phx=scope==='phoenix',surface=phx?'phoenix-evidence':'tucson-catalog';
 const page=await open(width,phx?'/phoenix/records.html':'/funding-explorer.html');
 const input=page.locator(phx?'#record-query':'#catalog-search'),select=page.locator(phx?'#funding-year':'#catalog-funding-year');
 await select.waitFor({state:'attached'});
 if(phx)await page.getByRole('button',{name:'Funding',exact:true}).click();
 const cards=page.locator(phx?'.record-card[data-group="funding"]':'[data-catalog-entry]');
 const ids=await cards.evaluateAll(ns=>ns.map(n=>n.id));
 const expectedIds=phx?expectedPhoenixFunding:explorerOrder;
 assert.deepEqual(ids,phx?expectedIds:expectedIds.map(cardId),'Independent approved Funding order');
 assert.equal(new Set(ids).size,expectedIds.length,'Unique approved Funding IDs');
 const originals=phx?cards:page.locator(expectedIds.map(id=>'#'+id).join(','));
 assert.equal(await originals.locator(':scope > .funding-period').count(),expectedIds.length,'period on every Funding record');
 assert.equal(await originals.locator(':scope > .funding-period > p').filter({hasText:'Period evidence checked'}).count(),phx ? expectedPhoenixReviewedPeriodCount : expectedIds.length);
 const matchesYear=(id,year)=>phx?matchFundingPage(id,year):!year||explorerYears.get(id).includes(year);
 if(phx)for(const id of reconciliationRecordIds){
  const row=page.locator('#'+id+' > .funding-period');
  const periodText=await row.textContent();
  const periodState=await page.evaluate(id=>{
   const api=window.HAPFundingPeriods,row=api.get('phoenix',id);
   return {years:api.years(row),values:api.values(row),hasUnknown:api.hasUnknown(row),review:api.reviewLabel(row)};
  },id);
  assert(periodText.includes('Unknown / not established'),id+' has no inferred active period');
  assert.equal(periodState.hasUnknown,true,id+' remains mixed or unknown');
  const reviewed=approvedPhoenixSourceYearMatches.find(item=>item.id===id);
  if(reviewed){
   assert.deepEqual(periodState.years,reviewed.years,id+' exact independently reviewed source-year matches');
   assert.deepEqual(periodState.values,[...reviewed.years,'__unknown'],id+' exact known and unknown filter values');
   assert(periodText.includes('Period evidence checked'),id+' source-year evidence is checked');
   assert(periodState.review.includes('Period evidence checked'),id+' review status is checked');
   assert(periodText.includes('active term or allocation unknown'),id+' active funding period remains unknown');
  }else{
   assert.deepEqual(periodState.years,[],id+' has no reviewed year match');
   assert.deepEqual(periodState.values,['__unknown'],id+' remains unknown only');
   assert(periodText.includes('funding-period review pending'),id+' unresearched period remains pending');
   assert(periodState.review.includes('funding-period review pending'),id+' is not included in the four reviewed IDs');
  }
 }
 assert.equal(await select.getAttribute('aria-describedby'),phx?'funding-year-help':'catalog-funding-help');
 const ax=await page.locator(phx?'#record-filters':'.funding-catalog-panel').ariaSnapshot();
 assert.match(ax,phx?/combobox "Funding year \/ period"/:/combobox "Year on record"/);assert.match(ax,/group "Filters"/);
 if(!phx){
  assert.match(ax,/combobox "Year basis"/);
  assert.equal(await page.locator('#catalog-basis').getAttribute('aria-describedby'),'catalog-funding-help');
 }
 writeFileSync(`${output}/${width}-${surface}-accessibility.txt`,ax);
 const count=page.locator(phx?'#record-count':'#catalog-count'),next=page.locator(phx?'#records-next':'#catalog-next');
 const state=async()=>({query:await input.inputValue(),year:await select.inputValue(),page:await page.locator(phx?'#records-page':'#catalog-page').textContent()});
 async function check(expected,label){
  assert((await count.textContent()).startsWith(`${expected.length} of ${expectedIds.length} `),surface+' '+label+' count');
  assert.deepEqual(await cards.filter({visible:true}).evaluateAll(ns=>ns.map(n=>n.id)),(phx?expected:expected.map(cardId)).slice(0,6),surface+' '+label+' records');
  assert.equal(await page.locator(phx?'#record-empty':'#catalog-empty').isVisible(),!expected.length);
  await fits(page,surface);note(width,surface,label,expected.length);
 }
 await check(expectedIds,'initial');
 for(const value of await select.locator('option').evaluateAll(ns=>ns.map(n=>n.value))){
  await select.selectOption(value);await check(expectedIds.filter(id=>matchesYear(id,value)),'period='+value);
 }
 const year=phx?'2028':'2025';
 await select.selectOption(year);
 const target=phx?'MC-HOME-WEB-001':'fund-pub-004';
 await input.fill(target);await check([target],'year plus identifier');
 await input.fill('no-funding-record-69325');await check([],'year plus no matches');assert.equal(await select.inputValue(),year);
 const clear=page.getByRole('button',{name:'Clear filters',exact:true});await clear.click();
 assert(await focus(phx?clear:input),surface+' retains the established clear-focus behavior');assert.equal(await select.inputValue(),'');assert.equal(await input.inputValue(),'');
 if(phx){assert.equal(await page.locator('.record-views [aria-pressed="true"]').getAttribute('data-view'),'all');await page.getByRole('button',{name:'Funding',exact:true}).click();}
 await check(expectedIds,'clear restores scope');
 await select.focus();await select.press('Home');await select.press('ArrowDown');
 const keyboardYear=await select.locator('option').nth(1).getAttribute('value');
 assert.equal(await select.inputValue(),keyboardYear,'native keyboard selection changes the funding filter');
 await check(expectedIds.filter(id=>matchesYear(id,keyboardYear)),'native keyboard year selection');
 await clear.press('Enter');if(phx)await page.getByRole('button',{name:'Funding',exact:true}).press('Enter');
 // Topic, year and query work together, including zero-count options that retain the selection.
 const topic=page.locator(phx?'#record-topic':'#catalog-filter');
 await select.selectOption(phx?'2027':'2025');await topic.selectOption(phx?'county':'home');
 const withTopic=phx?['MC-HOME-WEB-001']:['fund-pub-004','fund-pub-005',...tucson.records.filter(row=>row.program==='HOME'&&row.year==='2025').map(row=>row.id.toLowerCase())];
 await check(withTopic,'topic plus year');
 if(!phx){
  const basis=page.locator('#catalog-basis');
  await input.fill('F-009');
  await basis.selectOption('Federal fiscal year');await check([],'federal year excludes both carryforwards');
  await basis.selectOption('HUD program year');await check(['fund-pub-004','fund-pub-005'],'carryforwards use program year');
  await input.fill('FUND-PUB-005');await check(['fund-pub-005'],'recaptured funds only');
  await select.selectOption('2024');await input.fill('fund-pub-003');await check(['fund-pub-003'],'PY2024 HOME retains its reported label');
  await select.selectOption('2025');
 }
 await input.fill(withTopic[0]);await check([withTopic[0]],'topic plus year plus search');
 await clear.click();if(phx)await page.getByRole('button',{name:'Funding',exact:true}).click();
 // Full pagination preserves every record exactly once.
 const paged=[];do{paged.push(...await cards.filter({visible:true}).evaluateAll(ns=>ns.map(n=>n.id)));if(await next.isDisabled())break;await next.click();}while(true);
 assert.deepEqual(paged,phx?expectedIds:expectedIds.map(cardId));note(width,surface,'complete pagination',paged.length);
 await select.selectOption(phx?'__unknown':'2025');
 const selected=expectedIds.filter(id=>matchesYear(id,phx?'__unknown':'2025'));
 if(phx)await next.press('Enter');
 const saved=await state();
 await share(page,{fundingYear:saved.year,page:phx?2:1});
 assert.deepEqual(await state(),saved,'shared filters and page restored');
 note(width,surface,'share restores filters and page',selected.length);
 if(width===390||width===1280)await cards.filter({visible:true}).first().screenshot({path:`${output}/${width}-${scope}-primary-selected-record.png`});
 // Tab order includes the same search/reset row and native period control.
 await input.focus();await input.press('Tab');assert(await focus(clear));
 await page.keyboard.press('Tab');assert(await focus(topic));
 await page.keyboard.press('Tab');
 if(!phx)assert(await focus(page.locator('#catalog-basis')));
 await page.keyboard.press('Tab');assert(await focus(select));
 assert.equal(await select.evaluate(n=>getComputedStyle(n).outlineStyle),'solid');
 assert.equal(await select.evaluate(n=>n.getBoundingClientRect().height),48);
 for(const mode of ['full','compact']){
  await page.locator('#print-detail').selectOption(mode);
  await page.locator('#print-scope').selectOption(phx?'current':'all');
  await page.locator('#preview-print').press('Enter');
  const printed=phx?selected.slice(6,12):selected;
  assert.deepEqual(await page.locator('#search-print-output [data-print-record-id]').evaluateAll(ns=>ns.map(n=>n.dataset.printRecordId)),printed);
  assert.equal(await page.locator('#search-print-output .funding-period').count(),printed.length);
  assert((await page.locator('#search-print-output').textContent()).includes('Funding year / period: '));
  if(width===1280)await pdf(page,`${scope}-primary-${mode}`,printed);
  await page.locator('#close-print').press('Enter');assert.deepEqual(await state(),saved);assert(await focus(page.locator('#preview-print')));
  note(width,surface,mode+' print and return',printed.length);
 }
 // The direct print button invokes the same before/after-print path and preserves state.
 await page.evaluate(()=>{window.print=()=>{window.dispatchEvent(new Event('beforeprint'));window.__printIds=[...document.querySelectorAll('#search-print-output [data-print-record-id]')].map(n=>n.dataset.printRecordId);window.dispatchEvent(new Event('afterprint'));};});
 await page.locator('#print-search-results').press('Enter');
 assert.equal((await page.evaluate(()=>window.__printIds)).length,phx?6:selected.length);assert.deepEqual(await state(),saved);
 // Ctrl+P's native lifecycle on an ordinary list selects every match, independently of screen pagination.
 await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
 assert.equal(await page.locator('#search-print-output [data-print-record-id]').count(),selected.length);
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));assert.deepEqual(await state(),saved);
 note(width,surface,'print button and ordinary-list before/afterprint preserve filters and page');
 await clear.click();if(phx)await page.getByRole('button',{name:'Funding',exact:true}).click();
 if(width===390||width===1280){
  await page.locator('#print-scope').selectOption('all');await page.locator('#print-detail').selectOption('full');
  await page.locator(phx?'.records-workspace':'.funding-catalog-panel').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));
  await page.screenshot({path:`${output}/${width}-${scope}-primary-funding.png`});
 }
 if(phx){
  await page.getByRole('button',{name:'Sources',exact:true}).click();
  assert(await select.isHidden());assert(await page.getByLabel('Reporting / event year',{exact:true}).isVisible());
  assert((await page.locator('#source-year-help').textContent()).includes('separate from'));
 }else{
  assert.equal(await page.locator('.funding-period').count(),expectedIds.length,'every original annotated exactly once');
  await page.locator('#catalog-basis').selectOption('Year not established');
  await check(['craycroft-financing-2026'],'only the undated financing context lacks a funding year');
  assert.match(await page.locator('#catalog-funding-help').textContent(),/basis.*program year/);
 }
 assert.equal(new URL(page.url()).search,'');await page.close();
}
async function openSearch(width,scope){
 const page=await open(width,scope==='tucson'?'/search.html':'/phoenix/search.html');
 await page.waitForURL(base+'/search.html');
 await selectSearchRegion(page,scope);
 return page;
}
async function cardIds(page){
 const labels=await page.locator('#groups article.card').evaluateAll(cards=>cards.map(c=>c.querySelector('p.card-id').innerText));
 return labels.map(label=>{
  assert.match(label,/^Record ID: \S+$/);
  return label.slice('Record ID: '.length);
 });
}
async function fundingSearch(width,scope){
 const page=await openSearch(width,scope);
 await page.getByRole('button',{name:'Funding',exact:true}).click();
 await page.locator('#more-filters summary').click();
 assert.equal(await page.locator('#type').inputValue(),'Funding','shortcut visibly selects Funding');
 return page;
}
async function clearFunding(page){
 await page.locator('#clear').press('Enter');
 assert.equal(await page.locator('#type').inputValue(),'','Clear filters clears Record type');
 assert.equal(await page.locator('#q').inputValue(),'','Clear filters clears the query');
 assert.equal(await page.locator('#year').inputValue(),'','Clear filters clears the year');
 assert(await focus(page.locator('#q')),'Clear filters returns focus to search');
 await page.getByRole('button',{name:'Funding',exact:true}).click();
 assert.equal(await page.locator('#type').inputValue(),'Funding','Funding is explicitly reselected');
}
async function indexCoverage(scope){
 const page=await openSearch(1280,scope);
 const all=await page.evaluate(()=>window.HAP_UNIFIED_RECORDS);
 // Validate every old/new field before applying the unchanged historical
 // inventory, order and year checks to the original 2177-record projection.
 const rows=verifyDecemberInventory(all).filter(r=>r.scope===scope&&r.type==='Funding');
 const ids=rows.map(r=>r.id),expected=priorSearchIds[scope];
 assert.equal(new Set(ids).size,ids.length,scope+' unique Funding IDs in Unified Search');
 assert.equal(new Set(rows.map(r=>r.key)).size,ids.length,scope+' unique Funding keys');
 if(scope==='phoenix'){
  assert.equal(phoenixNarratives.length,23,'19 protected-main IDs plus exactly four reviewed-period additions');
  assert.deepEqual(ids.filter(id=>phoenixNarratives.includes(id)),phoenixNarratives,'original Phoenix records by ID in register order');
  // Approved PR head 749ab1e, UTF-8 IDs in lexical order, LF separators, no trailing LF.
  const expansion=ids.filter(id=>/^(?:FFY\d{4}-|CFP-AZ|HCV-AZ)/.test(id));
  assert.equal(expansion.length,116);
  assert.equal(createHash('sha256').update(expansion.sort().join('\n')).digest('hex'),
   'a8af78f9a5a0598a7987bc8f67b51909f637780275b02642c1957f5a40d9fd3d','exact additional Phoenix funding identities');
  const december16 = JSON.parse(readFileSync(new URL('./fixtures/dec16-verified-saves.json', import.meta.url)));
  const decemberIds = december16.records.filter(record => record.scope === 'phoenix').map(record => record.id);
  assert.equal(decemberIds.length, 24, 'Reviewed December 16 canonical Phoenix funding records');
  decemberIds.push('PHX-FM17-HSC-CEILING');
  const additions = new Set(decemberIds);
  assert.deepEqual(ids.filter(id => additions.has(id)), decemberIds, 'Exactly the reviewed December funding additions, in order');
  const priorIds = ids.filter(id => !additions.has(id) && !expansion.includes(id));
  assert.equal(createHash('sha256').update([...priorIds].sort().join('\n')).digest('hex'),
   '9a208c5afdc5ba78850e8ac438360afc437eff559d34dc91b1399f4600a2f5bd','approved expanded Phoenix Funding inventory including exactly nine reviewed findings');
  assert.equal(createHash('sha256').update(priorIds.join('\n')).digest('hex'),
   '9588950ecac35f3955da8bed69dc93c32dc5bb88f94cc166e157bfe8755193ed','original non-expansion Phoenix Funding IDs retain their independent order');
  const notices=rows.filter(row=>row.id==='phoenix-home-rental-cfi-fy27-086-09');
  assert.equal(notices.length,1,'One Phoenix HOME financing notice in Funding');
  assert.equal(notices[0].live,'https://housingaccountabilityproject.org/phoenix/index.html#phoenix-home-rental-cfi-fy27-086-09');
 }
 assert.deepEqual(ids,expected,scope+' original and annual records in approved index order');
 for(const row of rows){
  assert.deepEqual(row.years.map(String),priorSearchYearsById[row.id]||[],row.id+' reviewed predecessor funding years');
  assert.equal(row.unknownPeriod,match(row.id,'__unindexed'),row.id+' unknown-period classification');
  assert.equal(Boolean(row.notApplicable),match(row.id,'__not_applicable'),row.id+' not-applicable classification');
 }
 const current=all.filter(r=>r.scope===scope&&r.type==='Funding');
 assert.deepEqual(current.map(row=>row.id),approvedSearchIds[scope],scope+' predecessor plus exact December and ADOH Funding IDs in order');
 for(const row of current)assert.deepEqual(row.years.map(String),yearsById[row.id]||[],row.id+' exact current reviewed funding years');
 for(const row of current.filter(row=>!expected.includes(row.id))){
  assert.deepEqual(row.years.map(String),yearsById[row.id],row.id+' approved December funding years');
  assert.equal(Boolean(row.unknownPeriod),match(row.id,'__unindexed'),row.id+' December unknown-period classification');
  assert.equal(Boolean(row.notApplicable),match(row.id,'__not_applicable'),row.id+' December not-applicable classification');
 }
 note(1280,scope+'-funding-search','approved index IDs, order, unique keys and year basis',ids.length);
 await page.close();
}
async function pagination(width,scope){
 const page=await fundingSearch(width,scope),expected=approvedSearchIds[scope];
 const paged=[],titles=[],keys=[];
 for(let i=0;i<expected.length;i+=6){
  const cards=page.locator('#groups article.card');
  assert.equal(await cards.count(),Math.min(6,expected.length-i),'cards on page '+(i/6+1));
  paged.push(...await cardIds(page));
  titles.push(...await cards.locator('h3').allInnerTexts());
  keys.push(...await cards.evaluateAll(ns=>ns.map(n=>n.dataset.recordKey)));
  const next=page.locator('#next');
  assert.equal(await next.isDisabled(),i+6>=expected.length,'Next disabled only on final page');
  if(i+6<expected.length)await next.press('Enter');
 }
 assert.equal(new Set(paged).size,paged.length,'complete pagination has no duplicate IDs');
 assert.deepEqual([...paged].sort(),[...expected].sort(),'complete pagination retains every approved funding record');
 const ordered=await page.evaluate(scope=>window.HAP_UNIFIED_RECORDS.filter(r=>r.scope===scope&&r.type==='Funding')
  .sort((a,b)=>a.title.localeCompare(b.title)).map(({key,id,title})=>({key,id,title})),scope);
 assert.deepEqual(keys,ordered.map(r=>r.key),'paginated Funding keys in title order');
 assert.deepEqual(paged,ordered.map(r=>r.id),'visible IDs agree with their indexed keys');
 assert.deepEqual(titles,ordered.map(r=>r.title),'visible titles agree with their indexed keys');
 note(width,scope+'-funding-search','complete pagination',paged.length);
 await page.close();
}
async function checkSearch(page,width,scope,expected,label){
 const surface=scope+'-funding-search';
 assert.equal(Number((await page.locator('#count').innerText()).match(/^\d+/)?.[0]),expected.length,surface+' '+label);
 const visible=await cardIds(page);
 assert.equal(visible.length,Math.min(6,expected.length));
 for(const id of visible)assert(expected.includes(id),surface+' '+label+' unexpected visible ID '+id);
 if(expected.length<=6)assert.deepEqual([...visible].sort(),[...expected].sort(),surface+' '+label+' exact IDs');
 await fits(page,surface);note(width,surface,label,expected.length);
}
async function category(width,scope){
 const page=await fundingSearch(width,scope),ids=approvedSearchIds[scope];
 const select=page.locator('#year'),input=page.locator('#q');
 const check=(expected,label)=>checkSearch(page,width,scope,expected,label);
 assert.equal(await page.locator('label[for="year"]').innerText(),'Year');
 await check(ids,'initial');
 if(scope==='phoenix'){
  await select.selectOption('__unindexed');
  await input.fill('CFI FY27-086-09');
  await check(['phoenix-home-rental-cfi-fy27-086-09'],'new HOME solicitation without an established funding period');
  await clearFunding(page);
 }
 for(const category of ['Sources','Questions','Updates','Projects','Funding']){
  await page.locator('#type').selectOption(category);
  assert(await input.isVisible());assert(await select.isVisible());assert.equal(await select.inputValue(),'');
  assert.equal(await page.locator('#stagewrap').isVisible(),category==='Funding','Funding stage belongs only to Funding');
  if(width===390||width===1280){await page.locator('#search').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));await page.screenshot({path:`${output}/${width}-${scope}-category-${category}.png`});}
 }
 const values=await select.locator('option').evaluateAll(ns=>ns.map(n=>n.value));
 const years=[...new Set(ids.flatMap(id=>yearsById[id]||[]))].sort().reverse();
 assert.deepEqual(values,['',...years,'__unindexed',...(scope==='phoenix'?['__not_applicable']:[])],'all and only funding years');
 for(const value of values){await select.selectOption(value);await check(ids.filter(id=>match(id,value)),'period='+value);}
 const wanted=scope==='tucson'?'2028':'2027';await select.selectOption(wanted);
 const target=scope==='tucson'?'county-price-funding-2026':'MC-HOME-WEB-001';
 await input.fill(target);await check([target],'year plus search');
 await input.fill('no-funding-record-68937');await check([],'year plus no matches');assert.equal(await select.inputValue(),wanted);
 await clearFunding(page);
 await select.focus();await select.press('Home');await select.press('ArrowDown');
 const keyboardYear=await select.locator('option').nth(1).getAttribute('value');
 assert.equal(await select.inputValue(),keyboardYear,'native keyboard selection changes the regional Funding filter');
 await check(ids.filter(id=>match(id,keyboardYear)),'native keyboard year selection');
 await clearFunding(page);await check(ids,'clear and reselect restores full Funding scope');
 if(width===390||width===1280){await page.locator('#search').scrollIntoViewIfNeeded();await page.screenshot({path:`${output}/${width}-${scope}-funding-search.png`});}
 await page.locator('#type').selectOption('Sources');
 assert(await page.locator('#stagewrap').isHidden(),'funding stage is absent for source records');
 const sourceId=scope==='tucson'?'SRC-108':'PHX-CITY-027';
 await input.fill(sourceId);await select.selectOption('2025');
 await check([sourceId],'source reporting period');
 assert((await page.locator('#groups article .meta').first().innerText()).includes('2025'),'source reporting period is visible');
 await select.selectOption('2026');await check([],'auditor signature date is not the reporting period');
 await page.close();
}
async function searchPrint(width,scope){
 const page=await fundingSearch(width,scope),surface=scope+'-funding-search';
 const select=page.locator('#year'),year=scope==='tucson'?'__unindexed':'2028';
 await select.selectOption(year);
 const selected=approvedSearchIds[scope].filter(id=>match(id,year));
 await share(page,{region:scope==='tucson'?'Tucson & Pima County':'Phoenix & Maricopa County',type:'Funding',year,page:1});
 assert.equal(await select.inputValue(),year);
 await checkSearch(page,width,scope,selected,'shared filter restored');
 if(await page.locator('#more-filters').getAttribute('open')===null)await page.locator('#more-filters summary').click();
 const card=page.locator('#groups article.card').first();
 const period=scope==='tucson'?'Unknown / not established':'HUD PY2027–2028 HOME competitions';
 const cardPeriod=scope==='tucson'?'Funding/payment period not established':period;
 assert((await card.locator('.meta').first().innerText()).includes(cardPeriod),'visible period matches the chosen year basis');
 assert((await card.innerText()).includes(reviewDate),'period evidence review date remains distinct from action dates');
 if(width===390||width===1280)await card.screenshot({path:`${output}/${width}-${scope}-search-selected-record.png`});
 const ax=await page.locator('#search').ariaSnapshot();assert.match(ax,/combobox "Year"/);writeFileSync(`${output}/${width}-${surface}-accessibility.txt`,ax);
 await select.focus();assert.equal(await select.evaluate(n=>getComputedStyle(n).outlineStyle),'solid');
 for(const mode of ['compact','full']){
  const button=page.locator('#print-'+mode);await button.press('Enter');
  const printed=page.locator('#print-sheet .print-record');
  assert.equal(await printed.count(),selected.length);
  for(const id of selected)assert((await printed.innerText()).includes('Record ID: '+id+' ·'),'exact selected ID in print');
  assert((await printed.innerText()).includes(period),'print retains the chosen period basis');
  assert((await printed.innerText()).includes(reviewDate),'print retains the review date');
  if(width===1280)await pdf(page,`${scope}-search-${mode}`,selected,'Letter',period);
  await page.locator('#close-print').press('Enter');
  assert(await focus(button));assert.equal(await select.inputValue(),year);
  note(width,surface,mode+' print and return',selected.length);
 }
 await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));assert.equal(await page.locator('#print-sheet .print-record').count(),selected.length);
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));assert.equal(await select.inputValue(),year);
 await clearFunding(page);await checkSearch(page,width,scope,approvedSearchIds[scope],'clear and reselect after print');
 await page.close();
}
const priceId='county-price-funding-2026';
const priceTerms=[
 'PRICE home-repair packet agreement term: July 1, 2026–June 30, 2029',
 'PRICE eviction-prevention/legal-services packet agreement term: July 1, 2026–June 30, 2029'
];
const cityPeriod='City of Tucson full federal PRICE award: January 15, 2025–September 20, 2032';
function checkPrice(text,label){
 const compact=text.replace(/\s+/g,'');
 const wording=priceExplanation.replace(/\s+/g,'');
 assert.equal(compact.split(wording).length-1,1,label+' one PRICE explanation');
 const terms=priceTerms.map(term=>term.replace(/\s+/g,''));
 for(const term of terms)assert.equal(compact.split(term).length-1,1,label+' exact dated agreement term once per component');
 assert(compact.includes(wording+terms.join('')+cityPeriod.replace(/\s+/g,'')),label+' explanation immediately precedes both County terms and separate City award dates');
}
// Preserve the original two separately dated terms on the exact predecessor.
// Search now binds the same interval to both scopes in a single sentence.
const priceRaw=readFileSync(new URL('../assets/unified-search-data.js',import.meta.url));
const readPrice=raw=>JSON.parse(raw.toString().split('window.HAP_UNIFIED_RECORDS=')[1].split(';\n')[0]).find(row=>row.id===priceId);
const priorPrice=readPrice(verifyWordingSearch(priceRaw)),price=readPrice(priceRaw);
checkPrice(priorPrice.desc,'#214 PRICE');
assert(priorPrice.desc.endsWith(reviewDate));
const priceReviewDate='Funding-period evidence checked 2026-11-13.';
assert(price.desc.endsWith(priceReviewDate));
assert(priorPrice.desc.includes('The September figure does not establish Pima County spending or what services were delivered.'));
const priceScope='Two Pima County PRICE scopes: July 1, 2026–June 30, 2029 (both repair and eviction-prevention/legal-services packets), components not additional to full City federal award January 15, 2025–September 20, 2032.';
// Pin the complete #219 explanation at its original position in the
// predecessor, then require the exact Q-022 follow-up and intact history.
const decemberPrice=readPrice(verifyJanuarySearch(priceRaw));
assert(decemberPrice.desc.startsWith(priceScope));
const question22=JSON.parse(readFileSync(new URL('../_data/january-questions.json',import.meta.url)))['Q-022'];
const followup22=['January 1, 2027 follow-up ·',...question22.paragraphs,question22.gap].join(' ');
assert.equal(price.desc,followup22+'\n\nEarlier record · '+decemberPrice.desc);
assert.equal(price.period,decemberPrice.period);
assert.equal(price.limit,decemberPrice.limit);
assert.equal(price.citations.filter(c=>c.url==='https://housingaccountabilityproject.org/'+question22.path).length,1);
assert(followup22.includes('within the award, not additional funding'));
assert(followup22.includes('$78,172.27 in cumulative outlays through September 2026'));
function checkCurrentPrice(text,label,print=false,pdf=false){
 // Chromium collapses line breaks in HTML. Only extracted PDF text can wrap inside a word.
 const flat=s=>s.replace(/\s+/g,pdf?'':' ');
 const actual=flat(text);
 const once=s=>assert.equal(actual.split(flat(s)).length-1,1,label+' exact PRICE field once: '+s.slice(0,55));
 once(price.period);
 once(priceScope);
 once(followup22);
 once(decemberPrice.desc);
 once(price.desc);
 assert(actual.indexOf(flat(price.period))<actual.indexOf(flat(price.desc)),label+' period before full explanation');
 assert(!actual.includes(flat(priceExplanation)),label+' no duplicate predecessor explanation');
 if(print)for(const s of [price.limit,price.periodExplanation,...price.evidenceNotes,price.locator])once(s);
}
async function priceCards(width){
 const canonical=await open(width,'/funding-explorer.html');
 const annotation=canonical.locator('#county-price-funding-2026 > .funding-period');
 assert.equal(await annotation.getByText(priceExplanation,{exact:true}).count(),1,'PRICE explanation appears once in the canonical record');
 assert.equal(await annotation.locator(':scope > p').first().textContent(),priceExplanation);
 assert((await annotation.locator(':scope > p').nth(1).textContent()).startsWith('Funding year / period: '),'PRICE explanation immediately precedes canonical periods');
 await fits(canonical,'PRICE canonical record');
 await annotation.screenshot({path:`${output}/${width}-price-canonical-explanation.png`});
 await canonical.close();
 const search=await fundingSearch(width,'tucson');
 await search.locator('#year').selectOption('2025');
 const card=search.locator('#groups article.card').filter({has:search.getByText('Record ID: '+priceId,{exact:true})});
 assert.equal(await card.count(),1,'one PRICE card on the title-ordered first page');
 checkCurrentPrice(await card.innerText(),'PRICE search');
 await fits(search,'PRICE search record');
 await card.screenshot({path:`${output}/${width}-price-search-record.png`});
 note(width,'tucson-PRICE-explanation','canonical terms and exact reviewed Search explanation once with both periods',1);
 await search.close();
}
async function pricePrint(mode){
 const page=await fundingSearch(1280,'tucson');
 await page.locator('#year').selectOption('2025');
 const matches=approvedSearchIds.tucson.filter(id=>match(id,'2025'));
 const pages=Math.ceil(matches.length/6);
 assert.equal(await page.locator('#page-count').innerText(),'Page 1 of '+pages);
 assert((await page.locator('#count').innerText()).startsWith(matches.length+' of '));
 await page.locator('#print-scope').selectOption('current');
 const button=page.locator('#print-'+mode),report=page.locator('#print-sheet'),records=report.locator('.print-record');
 // Unified Search sorts by title. Exercise a later page independently of PRICE's new first-page position.
 await page.locator('#next').press('Enter');
 assert.equal(await page.locator('#page-count').innerText(),'Page 2 of '+pages);
 const secondPage=await cardIds(page);
 assert.equal(secondPage.length,6);
 assert(!secondPage.includes(priceId));
 await button.press('Enter');
 assert.deepEqual(await records.evaluateAll(ns=>ns.map(n=>n.dataset.recordKey)),secondPage.map(searchKey),mode+' prints only the current second page');
 assert(secondPage.includes('FUND-PUB-004'),'HOME carryforward moved to the second page');
 const carryforwardQualification='Current commitments, draw dates, restrictions and usable balances have not been independently established.';
 assert((await report.innerText()).includes(carryforwardQualification),mode+' retains HOME carryforward qualification on its current page');
 await page.locator('#close-print').press('Enter');
 assert.equal(await page.locator('#page-count').innerText(),'Page 2 of '+pages);
 await page.locator('#previous').press('Enter');
 const current=await cardIds(page);
 assert.deepEqual(current,['FUND-PUB-001','FUND-PUB-033',priceId,'FUND-PUB-006','FUND-PUB-075','TUC-D21-FSS25-AZ004'],'title-ordered 2025 page containing PRICE');
 await button.press('Enter');
 assert.deepEqual(await records.evaluateAll(ns=>ns.map(n=>n.dataset.recordKey)),current.map(searchKey),mode+' prints only the current PRICE page');
 checkCurrentPrice(await report.innerText(),mode+' preview',true);
 const name='tucson-2025-price-'+mode;
 // Match the saved Chromebook sample's A4 paper; other existing PDF cases retain Letter.
 await pdf(page,name,current,'A4','County FY2027 housing allocations',priceReviewDate);
 const text=execPDF('pdftotext',[`${output}/${name}.pdf`,'-'],{encoding:'utf8',maxBuffer:8*1024*1024});
 const compact=text.replace(/\s+/g,'');
 checkCurrentPrice(text,mode+' A4 PDF',true,true);
 const links=execPDF('pdfinfo',['-url',`${output}/${name}.pdf`],{encoding:'utf8'}).trim().split(/\s+/);
 for(const url of [price.url,price.live])assert(links.includes(url),mode+' exact PRICE destination '+url);
 assert.equal((compact.match(/RecordID:county-price-funding-2026/g)||[]).length,1,mode+' one primary PRICE record in PDF');
 assert(compact.includes(matches.length+'matchingrecords·'+current.length+'printed'),mode+' separates total matches from printed count');
 for(const qualification of [
  'County FY2027 housing allocations',
  'does not prove spending or services in every included year',
  'Reporting cutoff: September 2026 (FY2026 month 12), checked November 19, 2026.',
  'November 8 article · August snapshot',
  'September not County spending or delivered services.',
  'Later spending and the current available balance remain unverified.',
  'Full execution, reimbursements and actual household outcomes remain unverified.'
 ])assert(compact.includes(qualification.replace(/\s+/g,'')),mode+' retains '+qualification);
 note(1280,'tucson-PDF-01',mode+' current page and A4: both County terms, separate City period, one PRICE record and qualifications',current.length);
 await page.locator('#close-print').press('Enter');
 assert.equal(await page.locator('#year').inputValue(),'2025');
 assert.deepEqual(await cardIds(page),current);
 await page.close();
}
async function unifiedPricePeriods(width){
 const page=await open(width,'/search.html');
 await page.locator('#q').fill('county-price-funding-2026');
 const card=page.locator('#groups article').filter({hasText:'county-price-funding-2026'});
 assert.equal(await card.count(),1,'one exact PRICE result');
 checkCurrentPrice(await card.innerText(),'PRICE result');
 for(const mode of ['compact','full']){
  await page.locator(mode==='compact'?'#print-compact':'#print-full').click();
  const report=page.locator('#print-sheet');
  checkCurrentPrice(await report.innerText(),mode+' exact lookup print',true);
  assert.deepEqual(await report.locator('a').filter({hasText:price.locator}).evaluateAll(ns=>ns.map(n=>[n.innerText,n.href])),[[price.locator,price.url]]);
  assert.equal(await report.locator('.print-record').count(),1,'one exact PRICE record in '+mode);
  await page.locator('#close-print').click();
 }
 await page.close();
}
async function synthetic(width){
 const page=await open(width,'/scripts/fixtures/funding-period-framework.html');
 await page.locator('#test-tucson article').first().waitFor();
 assert((await page.getByRole('note').textContent()).includes('TEST DATA ONLY'));
 for(const scope of ['tucson','phoenix']){
  const region=page.locator('#test-'+scope),select=region.getByRole('combobox'),input=region.getByRole('searchbox');
  assert.equal(await region.locator('article').count(),4);
  assert.equal(await region.locator('option[value="2026"]').count(),0,'event year excluded');
  for(const [year,n] of [['2020',2],['2021',2],['2022',1],['2023',1],['2024',2],['2025',1],['__unknown',1]]){
   await select.selectOption(year);assert.equal(await region.locator('article').count(),n);note(width,scope+'-SYNTHETIC','period='+year,n);
  }
  assert((await region.locator('article').textContent()).includes('Unknown / not established'));
  assert((await region.locator('article').textContent()).includes('TEST DATA — not verified research'));
  await select.selectOption('2022');await input.fill('GAPS');assert.equal(await region.locator('article').count(),0,'no interpolation across gap');
  await region.getByRole('button',{name:'Clear filters'}).press('Enter');assert.equal(await region.locator('article').count(),4);assert(await focus(input));assert.equal(await select.inputValue(),'');
 }
 await fits(page,'synthetic fixture');
 if(width===390||width===1280)await page.screenshot({path:`${output}/${width}-TEST-DATA-ONLY.png`,fullPage:true});
 await page.close();
}
async function handoffPlumbing(scope){
 // Replace one row of the delivered index in this browser context only.
 const id=scope==='tucson'?'craycroft-financing-2026':'PHX-WEB-009';
 const key=scope+':'+JSON.parse(readFileSync(new URL('../data/funding-browser-periods.json',import.meta.url)))
  .records.find(r=>r.scope===scope&&r.id===id).key;
 const testURL='https://example.invalid/hap-pr30/TEST-ONLY-period-evidence';
 const testFields={
  period:'TEST DATA ONLY · grant fiscal year 2042',years:[2042],unknownPeriod:false,notApplicable:false,
  desc:'TEST DATA — not verified research',
  periodExplanation:'SYNTHETIC handoff plumbing check; not a verified funding finding.',
  knownDates:['2099-01-01 TEST source/event 2099 · excluded from Funding years'],
  citations:[{url:testURL,label:'TEST source reference · not research'}]
 };
 const page=await openSearch(1280,scope);
 await page.route('**/assets/unified-search-data.js',async route=>{
  const response=await route.fetch();
  const body=await response.text()+'\nObject.assign(window.HAP_UNIFIED_RECORDS.find(r=>r.key==='+JSON.stringify(key)+'),'+JSON.stringify(testFields)+');';
  await route.fulfill({response,body});
 });
 await page.reload();
 await selectSearchRegion(page,scope);
 await page.getByRole('button',{name:'Funding',exact:true}).click();
 await page.locator('#more-filters summary').click();
 assert.equal(await page.locator('#year option[value="2099"]').count(),0,'test event date never becomes a funding year');
 await page.locator('#year').selectOption('2042');
 await checkSearch(page,1280,scope,[id],'synthetic period handoff');
 assert.equal(await page.locator('#groups article').getAttribute('data-record-key'),key);
 assert((await page.locator('#groups article').innerText()).includes(testFields.desc));
 for(const mode of ['compact','full']){
  await page.locator('#print-'+mode).click();
  const report=page.locator('#print-sheet');
  assert((await report.innerText()).includes(testFields.period));
  assert((await report.innerText()).includes(testFields.desc));
  assert((await report.innerText()).includes('TEST source/event 2099'));
  assert(await report.locator(`a[href="${testURL}"]`).count()>0,'current test period evidence reaches '+mode+' print');
  await page.locator('#close-print').click();
  assert.equal(await page.locator('#year').inputValue(),'2042');
  note(1280,scope+'-TEST-ONLY-handoff-plumbing',mode+' current period, event distinction and evidence reference',1);
 }
 await page.close();
}
const failures=[];
async function group(name,run){
 try{
  await run();
  console.log('PASS',name);
 }catch(error){
  failures.push({name,message:error.message,stack:error.stack});
  console.error('FAIL',name,error.stack);
  for(const [i,page] of browser.contexts().flatMap(c=>c.pages()).entries()){
   await page.screenshot({path:`${output}/failure-${failures.length}-${i}.png`}).catch(()=>{});
  }
 }finally{
  for(const context of browser.contexts())await context.close();
 }
}
const server=process.env.FUNDING_TEST_BASE_URL?null:spawn('python3',['-m','http.server','8773','--bind','127.0.0.1'],{cwd:root,stdio:'ignore'});
try{
 for(let i=0;i<50;i++){try{assert((await fetch(base+'/search.html')).ok);break;}catch(e){if(i===49)throw e;await new Promise(r=>setTimeout(r,100));}}
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)});
 for(const scope of ['tucson','phoenix']){
  await group(scope+' funding inventory',()=>indexCoverage(scope));
  await group(scope+' synthetic period handoff',()=>handoffPlumbing(scope));
 }
 for(const width of [390,1280]){
  await group(width+' PRICE exact lookup',()=>unifiedPricePeriods(width));
  await group(width+' PRICE canonical and filtered cards',()=>priceCards(width));
 }
 for(const mode of ['compact','full'])await group('PRICE '+mode+' A4',()=>pricePrint(mode));
 for(const width of [320,390,768,1280]){
  for(const scope of ['tucson','phoenix']){
   for(const test of [primary,category,pagination,searchPrint])await group(`${width} ${scope} ${test.name}`,()=>test(width,scope));
  }
  await group(width+' synthetic fixture',()=>synthetic(width));
 }
 await group('no browser errors',()=>assert.deepEqual(errors,[]));
 assert.equal(failures.length,0,'Failed groups: '+failures.map(f=>f.name).join(', '));
 writeFileSync(`${output}/results.json`,JSON.stringify({status:'passed',researchHandoffsAccepted:30,supplementalScopeRecord:1,syntheticDataIsNotResearch:true,checks:log,pdfs,errors},null,2));
 console.log(`PASS ${log.length} regional UI states at 320/390/768/1280px; ${pdfs.length} PDFs. Thirty research handoff records plus one scope check; synthetic edge cases remain test-only.`);
}catch(error){writeFileSync(`${output}/failure.json`,JSON.stringify({message:error.message,stack:error.stack,failures,checks:log,pdfs,errors},null,2));throw error;}
finally{await browser?.close();server?.kill();}
