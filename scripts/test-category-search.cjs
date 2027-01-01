const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const core=require('../assets/category-search-core.js');
const dataset=require('../data/category-search.json');
const records=dataset.records;
const base={scope:'tucson',category:'sources',query:'',year:'',sourceType:'',subject:''};
let assertions=0;
function check(value,message){assert(value,message);assertions++;}
for(const scope of ['tucson','phoenix'])for(const category of ['funding','sources','questions','updates']){
 const entries=records.filter(r=>(r.scope===scope||r.regionalScopes?.includes(scope))&&r.category===category);
 const field=category==='sources'?'sourceType':category==='questions'?'subject':'year';
 const values=[...new Set(entries.flatMap(r=>field==='year'?[...core.searchYears(r),'__unindexed']:field==='subject'?r.topics:[r.sourceType]))];
 for(const value of ['',...values])for(const query of ['','HOME','CDBG','year:unknown','HOME year:2026','zz-no-result',...new Set(entries.flatMap(r=>core.searchYears(r)).map(y=>'year:'+y))]){
  const expected=entries.filter(r=>(!value||(field==='year'?(value==='__not_applicable'?r.programPeriod?.status==='not_applicable':value==='__unindexed'?!core.searchYears(r).length&&r.programPeriod?.status!=='not_applicable':core.searchYears(r).includes(value)):field==='subject'?r.topics.includes(value):r.sourceType===value))&&core.terms(query).every(t=>t==='year:unknown'?!core.searchYears(r).length&&r.programPeriod?.status!=='not_applicable':/^year:(?:19|20)\d{2}$/.test(t)?core.searchYears(r).includes(t.slice(5)):core.fold(r.searchText).includes(t)));
  const actual=core.search(records,{...base,scope,category,query,[field]:value});check(actual.length===expected.length,'filter count');check(actual.every(r=>expected.includes(r)),'filter members');
 }
}
const ruralUpdateKey='tucson:research-updates.html#pima-rural-csbg-faq-2026-12-02';
const ruralUpdateRows=records.filter(r=>r.key===ruralUpdateKey);
const voucherKey='phoenix:PHX-HCV-001';
const vouchers=records.filter(r=>r.key===voucherKey);
check(vouchers.length===1&&vouchers[0].url==='https://housingaccountabilityproject.org/phoenix/housing-help.html#phoenix-hcv-payment-standards-2027','One Phoenix voucher result goes directly to the existing card');
for(const [scope,expected] of [['phoenix',[voucherKey]],['tucson',[]]])check(JSON.stringify(core.search(records,{...base,scope,query:'"payment standards effective january 1, 2027"'}).map(r=>r.key))===JSON.stringify(expected),'Voucher search scope: '+scope);
const newEntries = [
 ['phoenix','updates','ABC Mainstream','abc-mainstream-plan-public-comment','phoenix/housing-help.html'],
 ['phoenix','funding','CFI FY27-086-09','phoenix-home-rental-cfi-fy27-086-09','phoenix/index.html'],
 ['tucson','updates','Casitas on Park Avenue','casitas-on-park-homeownership','housing-help.html'],
];
for (const [scope,category,query,id,page] of newEntries) {
 const matches = core.search(records,{...base,scope,category,query});
 check(matches.length===1 && matches[0].id===id && matches[0].url===`https://housingaccountabilityproject.org/${page}#${id}`,'One canonical result for '+id);
}
const awards=records.filter(r=>r.tucsonFunding&&/^(?:FFY\d{4}-|CFP-AZ)/.test(r.id));
check(awards.length===64,'64 dated Tucson funding additions');
check(require('node:crypto').createHash('sha256').update(awards.map(r=>r.id.toLowerCase()).sort().join('\n')).digest('hex')==='d84c80e87501f31c9109d16b9eba76c21eb23b882f70320f1e1b25b7ec4c01b7','Exact reviewed Tucson funding IDs');
const dec16Ids=new Set(["TUC-D16-SHTF-26-PRIM", "TUC-D16-SHTF-26-SISTER", "TUC-D16-SHTF-27-TUCSON", "TUC-D16-SHTF-27-MAGNOTTO", "TUC-D16-HTF-568-24", "TUC-D16-HTF-503-26", "TUC-D16-CDBG19-CITY"]);
const dec16Rows=records.filter(r=>dec16Ids.has(r.id));
check(dec16Rows.length===7,'Seven reviewed Dec16 canonical Tucson funding additions');
const before=JSON.parse(require('node:child_process').execFileSync('git',
 ['show','b0971b92af96830dba3160354674e3f6f48ef363:data/category-search.json'],{maxBuffer:16*1024*1024})).records;
const addedKeys=['FQ-035',...['038','039','040'].map(n=>'tucson:questions-records.html#q-'+n)];
const expectedKeys=before.map(r=>r.key);
assert.equal(expectedKeys[255],'phoenix:PHX-WEB-051');
assert.equal(expectedKeys[256],'tucson:funding-explorer.html#fund-pub-028');
expectedKeys.splice(256,0,...addedKeys);
assert.deepEqual(records.map(r=>r.key),expectedKeys);
const previous=records.filter(r=>!addedKeys.includes(r.key));
const untouched=r=>r.category!=='questions'&&r.id!=='casitas-on-park-homeownership';
assert.deepEqual(records.filter(untouched),before.filter(untouched));
const qSource=require('../_data/january-questions.json');
const qRows=records.filter(r=>r.category==='questions');
assert.equal(qRows.length,40);
assert.equal(qRows.filter(r=>r.scope==='tucson').length,27);
assert.equal(qRows.filter(r=>r.scope==='phoenix').length,13);
assert.equal(new Set(qRows.map(r=>r.aliases[0])).size,40);
for(let n=1;n<=40;n++){
 const id='Q-'+String(n).padStart(3,'0'), source=qSource[id];
 const row=qRows.find(r=>r.aliases[0]===id);
 assert.equal(row.id,source.legacy);
 assert.equal(row.title,source.title);
 assert.deepEqual(row.summary,source.paragraphs);
 assert.deepEqual(row.caveats,[source.gap]);
 assert.deepEqual(row.years,source.years.map(String));
 assert.equal(row.scope,n>=24&&n<=37&&n!==35?'phoenix':'tucson');
}
check(previous.length-ruralUpdateRows.length-vouchers.length-newEntries.length-awards.length-dec16Rows.length===432,'Existing records plus the shared Arizona update');
check(ruralUpdateRows.length===1,'One reviewed rural grant addition');
check(new Set(previous.filter(r=>!dec16Ids.has(r.id)).map(r=>r.key)).size===501,'All prior stable keys retained');
assert.equal(new Set(records.map(r=>r.key)).size,512);
check(new Set(previous.map(r=>r.key)).size===508,'Unique stable keys including seven reviewed Dec16 additions');
check(!records.some(r=>r.id==='source-excerpts'),'The Tucson evidence guide is outside the record count');
for(let n=39;n<=51;n++){const id='PHX-WEB-'+String(n).padStart(3,'0');check(records.some(r=>r.scope==='phoenix'&&r.id===id&&r.originals?.length&&r.caveats?.length),'Sourced, qualified Phoenix row '+id)}
for (const scope of ['tucson','phoenix']) {
 const report = core.search(records,{...base,scope,category:'updates',query:'"Arizona housing research update"'});
 check(report.length===1&&report[0].key==='tucson:arizona-housing-research-2026-11-14'&&report[0].url==='https://housingaccountabilityproject.org/updates/2026-11-14-arizona-housing-research.html','One shared Arizona report in '+scope);
}
for(const [scope,expected] of [['tucson',[ruralUpdateKey]],['phoenix',[]]]) check(JSON.stringify(core.search(records,{...base,scope,category:'updates',query:'"Rural grant FAQ for organizations"'}).map(r=>r.key))===JSON.stringify(expected),'Rural grant Updates scope: '+scope);
check(JSON.stringify(core.search(records,{...base,category:'updates',query:'"Desert Cove"'}).map(r=>r.key))===JSON.stringify(['tucson:desert-cove-approvals-2026-11-19']),'One canonical Desert Cove story');
const desertFunding=core.search(records,{...base,category:'funding',query:'"Desert Cove"'});check(desertFunding.length===1&&desertFunding[0].id==='TUC-D16-SHTF-27-TUCSON','Desert Cove resolves only to the one combined Tucson six-site reservation, not a separate award');
check(core.search(records,{...base,category:'funding',query:'"September 2026"'}).some(r=>r.id==='county-price-funding-2026'),'September cutoff searchable on the existing PRICE funding entry');
const funding=records.filter(r=>r.category==='funding');check(funding.length-dec16Rows.length===280,'280 prior Funding entries plus seven reviewed additions');check(funding.filter(r=>r.programPeriod.years.length).length-dec16Rows.length===266,'266 prior supported periods plus seven reviewed additions');check(funding.filter(r=>!r.programPeriod.years.length&&r.programPeriod.status!=='not_applicable').length===13,'13 unknown periods');
for(const r of records){check(!!r.yearBasis&&!!r.yearNote,'Date basis retained');check(r.years.every(y=>/^(?:19|20)\d{2}$/.test(y)),'Date year format');}
for(const id of ['BELL-03','BELL-04','PHX-CFP-WEB-006','craycroft-financing-2026','PHX-CFP-WEB-003'])check(!core.searchYears(records.find(r=>r.id===id)).length,'No event/guidance year substitution '+id);
check(JSON.stringify(core.search(records,{...base,scope:'phoenix',category:'funding',query:'year:2023'}).map(r=>r.id))===JSON.stringify(['PHX-WEB-040']),'FY2023 pool label only matches Falcon; no inferred program periods');
check(['PHX-WEB-039','PHX-WEB-043','PHX-WEB-049'].every(id=>core.search(records,{...base,scope:'phoenix',category:'funding',query:'year:2021'}).some(r=>r.id===id)),'2021 source-pool labels are separately searchable');
const source=records.find(r=>r.id==='SRC-100');check(source.correctedSourceUrl.includes('/erlink?f=ERR_900000010528814_'),'Correct SRC-100');check(source.linkWarnings.some(w=>w.url.includes('/8818?')&&w.text.includes('Renton')),'Old mismatch retained visibly');
const context={window:{}};vm.runInNewContext(fs.readFileSync('assets/category-search-data.js','utf8'),context);check(JSON.stringify(context.window.HAP_CATEGORY_SEARCH_DATA)===JSON.stringify(dataset),'Committed browser bundle matches public snapshot');
check(!JSON.stringify(dataset).includes('/workspace/'),'No local paths');
console.log(`PASS: ${assertions} category-search assertions; 512 records, 287 funding entries, 273 supported period references, 13 unknown periods and one not-applicable guidance record.`);

vm.runInNewContext(fs.readFileSync('assets/category-search-coverage.js','utf8'),context);
const periods=require('../data/funding-periods.json');check(periods.records.length===34,'34 sanitized public period records');check(!('evidenceReports' in periods)&&!('preparedFor' in periods),'No internal report wrapper');check(context.window.HAP_FULL_SEARCH_COVERAGE.records===require('../data/search-coverage.json').reduce((n,p)=>n+p.records,0),'Current generated full-page count');

check(!records.some(r=>r.sourceType==='Reference indexes'),'No misleading fallback group label');

const standard=require('../assets/category-search-card.js');
for(const r of records){const fields=standard.fields(r);check(fields.length>0&&fields.every(([k,v])=>k&&v),'Every standard field is explicit');check(!!standard.original(r).url,'Each card has an evidence link');}
check(standard.publication(records.find(r=>r.id==='craycroft-council-vote-2026-11-09'))==='November 9, 2026 at 8:37:19 PM MST (UTC−7)','Use actual publication timestamp');
check(standard.publication(records.find(r=>r.id==='cdbg-reconciliation'))==='Publication date not established','Correction/review date is not publication');
check(standard.documentDate(records.find(r=>r.id==='PHX-CITY-027'))==='January 21, 2026','Document date distinct from FY2025 coverage');
check(standard.documentDate(records.find(r=>r.id==='SRC-100'))==='Not established in this index','Certification date is not document publication');
check(standard.summary(records.find(r=>r.id==='federal-allocations-2026')).includes('$9,613,482.81'),'Allocation amounts and measures retained');
const indexed=new Map(records.map(r=>[r.id,r]));
for(const [id,count,limit] of [['PHX-WEB-028','450 existing','household outcomes'],['PHX-WEB-029','104 apartments','109 rental units'],['PHX-WEB-030','$8 million','cash paid']]){
 const r=indexed.get(id);check(standard.summary(r).includes(count)&&r.caveats.join(' ').includes(limit),'New Phoenix scope and qualification '+id);
}
for(const id of ['PHX-WEB-029','PHX-WEB-030'])check(core.searchYears(indexed.get(id)).length===0,'Council action is not an active program period');
const laVictoria=indexed.get('PHX-WEB-029');
check(standard.summary(laVictoria).includes('opened and were leasing')&&laVictoria.caveats.join(' ').includes('Current rental vacancies')&&laVictoria.sourceIds.includes('PHX-AZ-003')&&laVictoria.originals.length===6,'La Victoria retains opening, count conflict and six dated citations');
check(standard.summary(laVictoria).includes('2023 Low-Income Housing Tax Credit awards')&&standard.summary(laVictoria).includes('$25,000,000')&&standard.summary(laVictoria).includes('$6,959,200')&&standard.summary(laVictoria).includes('nominal tax-credit amounts')&&laVictoria.originals.some(x=>x.url.endsWith('26-118_Report.pdf#page=89'))&&laVictoria.originals.some(x=>x.url.endsWith('26-118_Report.pdf#page=99')),'La Victoria search carries both 2023 award rows, nominal-credit caveat and exact PDF links');
check(standard.documentDate(indexed.get('PHX-TEMPE-001'))==='April 25, 2024','Verified agenda date');
check(standard.documentDate(indexed.get('PHX-R4-001'))==='Not established in this index','Undated profile stays undated');
for(const id of ['src-100-citation-correction','project-counts-and-shelter-funding']){
 const r=indexed.get(id);check(r.publicationPending===true?core.searchYears(r).length===0:!!r.raw?.feed_timestamps?.published,'Only the verified publication date populates update years '+id);
}

console.log('PASS approved card standard: explicit missing fields, source references, separate document/coverage/publication dates.');

check(core.search(records,{...base,scope:'phoenix',category:'funding',query:'year:2024'}).some(r=>r.id==='PHX-WEB-012'),'Verified FY2024 award is searchable separately from full performance period');
check(standard.period(records.find(r=>r.id==='PHX-CFP-WEB-006')).includes('not applicable'),'National guidance is not an unknown active period');
for(const [scope,query] of [['tucson','Tucson House'],['phoenix','La Victoria']]){check(JSON.stringify(core.search(records,{...base,scope,query:'“'+query+'”'}).map(r=>r.key))===JSON.stringify(core.search(records,{...base,scope,query:'"'+query+'"'}).map(r=>r.key)),'Curly and straight phrases agree '+scope);}
for(const [term,id] of [['Census Bureau','PHX-CITY-007'],['Arizona Department of Housing','PHX-LIHTC-001'],['Housing Authority of Maricopa County','PHX-HAMC-001'],['Housing Authority of Maricopa County','PHX-HAMC-002']])check(core.search(records,{...base,scope:'phoenix',query:term}).some(r=>r.id===id),'Visible issuer searchable '+id);

for(const scope of ['tucson','phoenix']){
 const coverage=dataset.annualReportCoverage.regions[scope];
 check(coverage.reporting_periods.length===7,'2019–20 through 2025–26 have explicit coverage / gap rows');
 check(coverage.separate_plan.target_period==='2026–27 · separate planning period','Planning year remains separate');
 check(coverage.reporting_periods.every(row=>row.url&&row.status&&row.locator),'Every selected period retains a source locator and check scope');
}
check(dataset.annualReportCoverage.regions.phoenix.reporting_periods[0].status.includes('unchecked'),'Broken 2019–20 locator is not treated as currently verified');

const oldSaaf=standard.summary(before.find(r=>r.id==='Q-020'));
const saaf=standard.summary(indexed.get('Q-020'));
for(const fact of ['payment-system lockout','SAAF’s reallocation was a separate decision','AZ0268D9T012501',
 'reallocated $792,695 for underspending','voluntarily reallocate the remaining $792,694',
 '$1,585,389','does not establish a direct transfer or final award'])check(saaf.includes(fact),fact);
check(oldSaaf.includes('fully reallocates')&&oldSaaf.includes('initial $792,695 partial'),'Short SAAF summary preserves the submitted full reallocation after the partial step');

const pchipKey='tucson:research-updates.html#pchip-qa-2026-11-24';
check(JSON.stringify(core.search(records,{...base,category:'updates',query:'PCHIP'}).map(r=>r.key))===JSON.stringify([pchipKey]),'One Tucson P-CHIP applicant-guidance update');
check(core.search(records,{...base,category:'funding',query:'PCHIP'}).length===0,'P-CHIP guidance is not a funding result');
check(core.search(records,{...base,scope:'phoenix',category:'updates',query:'PCHIP'}).length===0,'P-CHIP guidance stays Tucson-only');
const pchipRecord=records.find(r=>r.key===pchipKey);
check(JSON.stringify(pchipRecord.originals.map(source=>source.url)) === JSON.stringify([
  "https://tucsonaz.gov/files/sharedassets/public/v/1/hcd/hub-sites/pchip/pchip-fy28/fy28_pchip_hcdgrants_qa_nov_24_26-1.pdf",
  "https://p-chip.tucsonaz.gov/pages/call-for-projects",
  "https://tucsonaz.gov/files/sharedassets/public/v/1/hcd/hub-sites/pchip/pchip-fy28/fy28_pchip_hcdgrants_qa_dec_1_26-1.pdf",
  "https://www.tucsonaz.gov/files/sharedassets/public/v/2/hcd/hub-sites/pchip/pchip-fy28/fy28-cot-p-chip-cdbg-rfp.pdf#page=28",
  "https://www.tucsonaz.gov/files/sharedassets/public/v/1/hcd/hub-sites/pchip/pchip-fy28/fy28-cot-p-chip-esg-rfp.pdf#page=34"
]), 'Both dated City Q&As, the call page and the CDBG/ESG instructions retain their exact destinations');
check(pchipRecord.caveats.some(s=>s.includes('eligible organizations') && s.includes('Residents seeking housing')),'Organizational grant and resident-help distinction retained');
