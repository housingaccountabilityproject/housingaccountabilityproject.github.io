(()=>{'use strict';
const dataset=window.HAP_CATEGORY_SEARCH_DATA,core=window.HAPPreviewCore,standard=window.HAPCardStandard;
const records=dataset?.records;
const $=id=>document.getElementById(id),names={all:'All records',funding:'Funding',sources:'Sources',questions:'Questions',updates:'Updates'},scopeNames={phoenix:'Phoenix and Maricopa County',tucson:'Tucson / Pima County'};
const fallbackRoot=document.body.dataset.searchScope==='phoenix'?'../':'';
let state={scope:document.body.dataset.searchScope||'tucson',category:'sources',query:'',year:'',sourceType:'',subject:''},page=1,found=[],pageSize=6,printMode='full',printScope='all',navigation,printReturnFocus;
if (!Array.isArray(records) || !core || !standard || !window.HAPSearchOptions) {
  $('count').textContent = 'Search could not load. Use the full evidence browser or the regional research pages below.';
  $('count').setAttribute('role', 'alert');
  $('search-form').hidden = true;
  $('empty').hidden = false;
  $('empty-text').textContent = 'The interactive index is unavailable. Browse the full evidence and regional research pages using their normal links.';
  $('empty-reset').hidden = true;
  document.querySelectorAll('[data-category], #print, #print-compact').forEach(button => { button.disabled = true; });
  $('full-search').textContent = 'Open the full evidence browser';
  $('full-search').href = fallbackRoot + (document.body.dataset.searchScope === 'phoenix' ? 'phoenix/records.html' : 'evidence.html');
  $('empty').append($('full-search'));
  return;
}
const options = window.HAPSearchOptions.register({
  surface: 'category-' + state.scope,
  mount: $('search-panel'),
  state: () => ({...state, page}),
  restore: shared => { applyShared(shared); render(); navigation?.commit(); }
});
const shared = window.HAPSearchOptions.incoming('category-' + state.scope);
let initialCategory = !shared;
function applyShared(shared) {
  if (!shared || shared.scope !== state.scope) return;
  state.category = 'sources';
  for (const key of ['query', 'year', 'sourceType', 'subject']) state[key] = '';
  if (Object.hasOwn(names, shared.category)) state.category = shared.category;
  for (const key of ['query', 'year', 'sourceType', 'subject']) {
    if (typeof shared[key] === 'string' && shared[key].length <= 4096) state[key] = shared[key];
  }
  page = Number.isSafeInteger(shared.page) && shared.page > 0 ? shared.page : 1;
  $('query').value = state.query;
}
$('query').value='';applyShared(shared);
const scopeControl=document.createElement('label');scopeControl.className='list-print-options screen-only';scopeControl.textContent='Records to print ';
const printScopeSelect=document.createElement('select');printScopeSelect.id='print-record-scope';
for(const [value,label] of [['all','All matches'],['current','Current page (up to six)']]){const option=document.createElement('option');option.value=value;option.textContent=label;printScopeSelect.append(option);}
scopeControl.append(printScopeSelect);$('print-compact').closest('.results-top').after(scopeControl);
const printHelp=document.createElement('p');printHelp.className='list-print-help screen-only';printHelp.textContent='The print buttons use the scope selected above. Ctrl+P on this search page prints all matches with Full evidence. In a print preview, Ctrl+P prints the selected scope and detail. Printing preserves the search, filters and page.';scopeControl.after(printHelp);

function node(tag,text,cls){let e=document.createElement(tag);if(text!==undefined)e.textContent=String(text).replace(/this preview/gi,'this search').replace(/preview supplies/g,'search supplies').replace(/four-category preview/g,'four-category search');if(cls)e.className=cls;return e;}
const historicalSrc100Url='https://cpd.hud.gov/cpd-public/api/env-reviews/downloads/8818?fileName=ERR_900000010528814_Craycroft-Towers-and-Lee-Street-Duplexes_Tucson_AZ_CEST_AN_09012027_1788285600223.docx';
function retainedHistoricalSrc100(url){const p=paragraph('Historical URL (not a source for this record): The former /8818 download returned unrelated reviews. It is retained below for the correction record only.','print-url');const value=node('code',url);value.style.overflowWrap='anywhere';p.append(' ',value);return p;}
function currentCoverage() {
  const unique = new Map(records.map(record => [record.key, record]));
  let placements = 0;
  let withYear = 0;
  let funding = 0;
  let fundingWithPeriod = 0;
  for (const record of unique.values()) {
    placements += new Set(record.regionalScopes || [record.scope]).size;
    if (record.years.length) withYear++;
    if (record.category !== 'funding') continue;
    funding++;
    if (core.searchYears(record).length) fundingWithPeriod++;
  }
  return `This categorized index has ${unique.size} unique records and ${placements} regional placements. Shared records can appear in both regions. ${withYear} records have at least one indexed year, and ${unique.size - withYear} have none. Funding uses a separate period filter. ${fundingWithPeriod} of ${funding} funding records have at least one year in that filter.`;
}
function canonicalDestination(href) {
  if (!href?.startsWith('https://housingaccountabilityproject.github.io/')) return href;
  const url = new URL(href);
  if (!window.HAP_VERIFIED_CATEGORY_DESTINATIONS?.has(url.pathname + url.hash)) return href;
  url.hostname = 'housingaccountabilityproject.org';
  return url.href;
}
function link(label,url,cls){if(url===historicalSrc100Url)return retainedHistoricalSrc100(url);let a=node('a',label,cls);a.href=canonicalDestination(url);a.target='_blank';a.rel='noopener';return a;}
function excerpt(s,n=210){s=String(s||'');if(s.length<=n)return s;let end=s.lastIndexOf(' ',n);return s.slice(0,end>n/2?end:n)+'…';}
function paragraph(text,cls){return node('p',text,cls);}
function fieldValue(r,label,value){
 const dd=node('dd',value),explanation=label==='Funding year / period'?window.HAPFundingPeriods?.get(r.scope,r.id)?.readerExplanation:null;
 if(explanation)dd.prepend(paragraph(explanation));
 return dd;
}
function cautionList(r){return r.caveats.filter(Boolean);}
function evidenceList(items,r,print){const ul=node('ul');for(const e of items){const li=node('li');if(e.quote)li.append(paragraph(e.quote));li.append(link(e.locator||'Open date evidence',e.url));if(print)li.append(paragraph(e.url,'print-url'));ul.append(li);}return ul;}
function periodLimits(box,p){
 for(const part of p.periods||[])if(part.yearMatches?.length)box.append(paragraph(part.label+' — Year matches: '+part.yearMatches.map(m=>m.year+' ('+(m.basis==='calendar_overlap'?'calendar overlap':m.label||'source year label')+')').join('; ')+'.'));
 for(const issue of p.issues||[])box.append(paragraph('Unresolved source issue: '+issue,'caution'));
 for(const next of p.nextSources||[])box.append(paragraph('Next evidence needed: '+next));
}
function body(r,print=false){let box=node('div');
  if(r.category==='funding'&&r.programPeriod){const annotation=window.HAPFundingPeriods?.get(r.scope,r.id)||r,p=annotation.programPeriod;box.append(node('h4','Funding year / period'),paragraph(standard.period(r)),paragraph(p.explanation||''));if(p.start||p.end)box.append(paragraph('Explicit interval: '+(p.start||'Start not established')+' to '+(p.end||'End not established')));if(p.periods?.length)for(const part of p.periods)box.append(paragraph(part.label||part.explanation||''));if(p.evidence?.length)box.append(node('h4','Period evidence'),evidenceList(p.evidence,r,print));if(annotation.periodLeads?.length){box.append(node('h4','Unverified period leads · excluded from year filter'));for(const lead of annotation.periodLeads){box.append(paragraph(lead.label||lead.description||''),paragraph(lead.explanation||lead.note||''));if(lead.evidence?.length)box.append(evidenceList(lead.evidence,r,print));}}if(annotation.knownDates?.length){box.append(node('h4','Known source / event dates · not active periods'));for(const d of annotation.knownDates){box.append(paragraph((d.date?d.date+' · ':'')+d.label),paragraph(d.explanation||''));if(d.evidence?.length)box.append(evidenceList(d.evidence,r,print));}}if(!r.tucsonFunding)box.append(paragraph('A stated reporting, planned or agreement period does not establish the full lifetime of a program. Earlier date-review context is retained below.'));}
  if(r.category==='funding')periodLimits(box,(window.HAPFundingPeriods?.get(r.scope,r.id)||r).programPeriod);
  if(r.yearBasis&&!r.tucsonFunding)box.append(node('h4',r.category==='funding'?'Source / event date-review context':'Year used by search'),paragraph((r.years.length?r.years.join(', '):'Year not established')+' · '+r.yearBasis),paragraph(r.yearNote||''));
  if(r.yearSourceCheck)box.append(node('h4','Date check status'),paragraph(r.yearSourceCheck));
  if(r.yearEvidence?.length){let evidence=node('ul');for(const item of r.yearEvidence){let li=node('li');const warning=r.linkWarnings?.find(w=>w.url===item.url);if(item.quote)li.append(paragraph(item.quote));li.append(link((warning?'Mismatched link · ':'')+(item.locator||'Open the date evidence'),item.url));if(warning)li.append(paragraph(warning.text,'caution'));if(print)li.append(paragraph(canonicalDestination(item.url),'print-url'));evidence.append(li);}box.append(node('h4','Date evidence & locators'),evidence);}
  if(r.label)box.append(node('h4','Published status / label'),paragraph(r.label));
  if(r.documentDate){box.append(node('h4','Document date and role'),paragraph(r.documentDate.date+' · '+r.documentDate.role));box.append(link(r.documentDate.locator,r.documentDate.url));}if(r.verificationChecks?.length){box.append(node('h4','Separate source-verification checks'));r.verificationChecks.forEach(check=>box.append(paragraph(standard.formatInstant(check.checked_at)+' · '+check.outcome+' · '+check.scope)));}if(r.metadata.length){let dl=node('dl');for(const [k,v] of r.metadata){dl.append(node('dt',k),node('dd',typeof v==='string'?standard.formatInstant(v):v));}box.append(dl);}
  if(r.displaySummary)box.append(node('h4','Corrected summary'),paragraph(r.displaySummary));
  if(r.summary.length){box.append(node('h4',r.displaySummary?'Earlier published summary · retained for comparison':'Record summary'));r.summary.forEach(v=>box.append(paragraph(v)));}
  if(r.caveats.length){box.append(node('h4','Qualifications & limits'));r.caveats.forEach(v=>box.append(paragraph(v)));}
  if(r.notes.length){box.append(node('h4','Full record notes & context'));if(r.yearSourceCheck)box.append(paragraph('Earlier review and access notes are retained below. See the date check above for the newer, date-specific check.'));r.notes.forEach(v=>box.append(paragraph(v)));}
  if(r.sourceIds.length){box.append(node('h4','Source / related record IDs'),paragraph(r.sourceIds.join(' · ')));}
  if(r.aliases.length)box.append(paragraph('Other published identifiers: '+r.aliases.join(' · ')));
  const links=[...(r.correctedSourceUrl?[{title:'Verified HUD environmental review (Craycroft/Lee Street)',url:r.correctedSourceUrl}]:[]),...r.originals,...r.links,{title:'Read this record on the live site',url:r.url},{title:'Read the finding in context',url:r.contextUrl}];let seen=new Set(),ul=node('ul');
  for(const l of links){if(seen.has(l.url))continue;seen.add(l.url);let li=node('li');const warning=r.linkWarnings?.find(w=>w.url===l.url);li.append(link(warning?'Mismatched source link · '+l.title:l.title,l.url));if(warning)li.append(paragraph(warning.text,'caution'));if(print&&l.url!==historicalSrc100Url)li.append(paragraph(canonicalDestination(l.url),'print-url'));ul.append(li);}
  box.append(node('h4','Original sources & linked context'),ul);return box;
}
// Funding records open in the same tab. The detached print view keeps its public URLs.
function fundingLinks(card, record) {
  for (const a of card.querySelectorAll('a[href]')) {
    if (a.pathname!=='/funding-explorer.html' || !a.hash ||
        !['housingaccountabilityproject.org','housingaccountabilityproject.github.io'].includes(a.hostname)) continue;
    a.href='funding-explorer.html'+a.hash;
    a.removeAttribute('target');
    if (a.classList.contains('record-id')) a.id='funding-link-'+record.anchor;
    a.addEventListener('click',()=>navigation?.replace());
  }
}
function card(r){const a=node('article',undefined,'card');a.dataset.recordKey=r.key;let m=node('div',undefined,'card-main'),head=node('div',undefined,'card-head');
  head.append(paragraph(recordScopeName(r)+' · '+(state.category==='all'?names[r.category]+' · ':'')+r.kind,'record-label'),link(r.id,r.url,'record-id'));m.append(head,node('h3',r.title));
  const dl=node('dl',undefined,'card-fields');for(const [label,value] of standard.fields(r,window.HAP_FUNDING_PROGRAM_NAMES?.[r.key]))dl.append(node('dt',label),fieldValue(r,label,value));m.append(dl);
  const summary=standard.summary(r),summaryLabel={funding:'Amount & what it represents',sources:'Source context',questions:'What we know',updates:'What changed'}[r.category];
  if(summary){const p=paragraph(undefined,'summary');if(r.category==='questions'&&!/^(Documented:|Resolved)/i.test(summary)){m.append(paragraph('What we know: this entry identifies a question or evidence need; no separate answer is labeled.','summary'));p.append(node('strong','Question context: '));}else p.append(node('strong',summaryLabel+': '));if(r.category==='funding'&&!/\$[\d]/.test(summary))p.append('A monetary amount is not established in this record. ');p.append(excerpt(summary,280));if(summary.length>280)p.append(' Full context in details.');m.append(p);}
  const caveats=cautionList(r);if(caveats.length){const label=r.category==='questions'?'What remains open':r.category==='updates'?'Remaining limits':'Key caveat';let p=paragraph(undefined,'caution');p.append(node('strong',label+': '),excerpt(caveats[0],280));if(caveats[0].length>280)p.append(' Full qualification in details.');m.append(p);}else m.append(paragraph(r.category==='questions'?'What remains open: see the question and evidence needs in details.':'Limits: no separate qualification is stated here; read the full record.','caution'));
  let detail=node('details',undefined,'record-detail'),summaryControl=node('summary','Full record, dates & source notes');detail.append(summaryControl);let detailBody=body(r);detailBody.className='detail-body';detail.append(detailBody);
  const source=standard.original(r),warning=r.linkWarnings?.some(w=>w.url===source.url);let actions=node('div',undefined,'card-actions');actions.append(link(r.correctedSourceUrl?'Open corrected source ↗':warning?'Inspect mismatched source link ↗':standard.isExternalEvidence(source.url)?'Original source ↗':'Source / evidence ↗',source.url));if(caveats.length>1)actions.append(node('span',`${caveats.length-1} more qualification${caveats.length>2?'s':''} in details`,'count'));m.append(actions,detail);a.append(m);
  if (r.scope==='tucson' && r.category==='funding') fundingLinks(a,r);
  window.HAPSearchText?.linkQuestionTracker?.(a,r.key);
  return a;
}
function appendPrintFields(a,r){
 const fields=node('dl',undefined,'print-fields');
 for(const [label,value] of standard.fields(r,window.HAP_FUNDING_PROGRAM_NAMES?.[r.key]))fields.append(node('dt',label),fieldValue(r,label,value));
 a.append(fields);
}
function compactRecord(r){
 const a=node('article',undefined,'print-record compact-record');a.dataset.recordKey=r.key;
 const annotation=r.category==='funding'?window.HAPFundingPeriods?.get(r.scope,r.id):null;
 a.append(paragraph(recordScopeName(r)+' · '+names[r.category]),node('h2',r.title),paragraph('Record ID: '+r.id));
 appendPrintFields(a,r);
 if(r.category==='funding'){
  const p=annotation?.programPeriod||r.programPeriod;a.append(paragraph(standard.period(r)));
  if(p?.explanation)a.append(paragraph(p.explanation));
  if(r.scope==='tucson'){
   const date=value=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',dateStyle:'long'}).format(new Date(value+'T00:00:00Z'));
   for(const term of p?.periods||[])if(term.kind==='agreement_term'&&term.start&&term.end)
    a.append(paragraph(term.label+': '+date(term.start)+'–'+date(term.end)));
  }
  periodLimits(a,p);
  const dates=annotation?.knownDates||r.knownDates;
  if(dates?.length)a.append(paragraph('Known source / event dates, not active periods: '+dates.map(d=>(d.date?d.date+' · ':'')+d.label).join('; ')));
 }else{a.append(paragraph((r.years.length?r.years.join(', '):'Year not established')+' · '+r.yearBasis));if(r.yearNote)a.append(paragraph(r.yearNote));}
 if(r.label)a.append(paragraph(r.label));
 a.append(paragraph(standard.summary(r)));
 for(const caution of r.caveats)a.append(paragraph(caution,'caution'));
 if(r.sourceIds.length)a.append(paragraph('Source / related IDs: '+r.sourceIds.join(' · ')));
 const links=[...(r.correctedSourceUrl?[{title:'Verified HUD environmental review (Craycroft/Lee Street)',url:r.correctedSourceUrl}]:[]),...r.originals,...r.links,...(annotation?.programPeriod?.evidence||[]).map(e=>({title:e.locator||'Period evidence',url:e.url})),...(r.programPeriod?.evidence||[]).map(e=>({title:e.locator||'Period evidence',url:e.url})),{title:'Full record and evidence notes',url:r.url},{title:'Finding in context',url:r.contextUrl}];
 const seen=new Set();for(const l of links){if(!l.url||seen.has(l.url))continue;seen.add(l.url);const warning=r.linkWarnings?.find(w=>w.url===l.url);const p=l.url===historicalSrc100Url?retainedHistoricalSrc100(l.url):paragraph((warning?'Mismatched historical link · ':'')+l.title+' ','print-url');if(l.url!==historicalSrc100Url)p.append(link(canonicalDestination(l.url),l.url));a.append(p);if(warning)a.append(paragraph(warning.text,'caution'));}
 window.HAPSearchText?.linkQuestionTracker?.(a,r.key);
 return a;
}
function recordScopeName(r){return r.regionalScopes?.length>1?'Arizona · Shared reference':scopeNames[r.scope];}
function printRecord(r){let a=node('article',undefined,'print-record');a.dataset.recordKey=r.key;a.append(paragraph(recordScopeName(r)+' · '+names[r.category]+' · '+r.kind),node('h2',r.title),paragraph('Record ID: '+r.id));appendPrintFields(a,r);a.append(body(r,true));window.HAPSearchText?.linkQuestionTracker?.(a,r.key);return a;}
function filterSpec() {
  if (state.category === 'all') return null;
  if (state.category === 'sources') return {key:'sourceType',label:'Source type',all:'All source types',values:r=>[r.sourceType],help:'Type year:2025 or year:unknown for source reporting / event years. Source years are separate from Funding year / period.'};
  if (state.category === 'questions') return {key:'subject',label:'Question subject',all:'All subjects',values:r=>r.topics,help:'Topics follow the public question tags. Type year:2025 or year:unknown for a year limit.'};
  return {key:'year',label:state.category==='updates'?'Update year':'Funding year / period',all:state.category==='funding'?'All funding years / periods':'All years',
    values:r=>state.category==='funding' ? window.HAPFundingPeriods.values(window.HAPFundingPeriods.get(r.scope,r.id),'__unindexed') : r.years.length ? r.years : ['__unindexed'],
    help:state.category==='funding'?window.HAPFundingPeriods.help:'Years follow the existing dated update records.'};
}
function describe(includeQuery=true){const spec=filterSpec(),value=spec ? state[spec.key] : '';return [scopeNames[state.scope],names[state.category],includeQuery?(state.query?'Search: “'+state.query+'”':'No search terms'):'',value?spec.label+': '+(value==='__not_applicable'?'Not applicable · guidance':value==='__unindexed'?(state.category==='funding'?'Unknown / not established':'Year not established'):value):spec?.all].filter(Boolean).join(' · ');}
function preparePrint(){const sheet=$('print-sheet');sheet.replaceChildren();const controls=node('div',undefined,'print-controls');let back=node('button','← Back to search'),printNow=node('button','Print / Save as PDF','primary');back.addEventListener('click',()=>{document.body.classList.remove('show-print-view');sheet.replaceChildren();options.leavePrint();(printReturnFocus||$(printMode==='compact'?'print-compact':'print')).focus();});printNow.addEventListener('click',()=>window.print());controls.append(back,printNow);const head=node('div',undefined,'print-header');head.append(node('h1','HAP research search'),paragraph((printMode==='compact'?'Compact results':'Full evidence')+' · '+describe(options.includeTerms())),paragraph(found.length+' matching records. '+(printScope==='current'?'Current page only: '+Math.min(pageSize,found.length-(page-1)*pageSize)+' records.':'All matches are included, not only the current page.')),paragraph('Public records with date-focused checks. Periods, source/event dates and qualifications remain separate. This is not a full financial audit.'));head.append(paragraph('Print prepared: '+window.HAPSearchOptions.preparedAt()+' · America/Phoenix, year-round. This is a print time, not a research update.'));if(dataset.researchSnapshots?.[state.scope])head.append(paragraph('Research snapshot: '+dataset.researchSnapshots[state.scope]+' (historical baseline). Records and later publications keep their own dates; this is not a last-updated date.'));sheet.append(controls,head);options.showPrint(sheet);(printScope==='current'?found.slice((page-1)*pageSize,page*pageSize):found).forEach(r=>sheet.append(printMode==='compact'?compactRecord(r):printRecord(r)));if(printMode==='compact')head.append(paragraph('Condensed records with essential qualifications and source links. Choose Full evidence print in search for every retained date check, note and source locator.'));}
function updateFilter(){$('search-form').dataset.fundingView=String(state.category==='funding');const spec=filterSpec(),select=$('category-filter');
  select.closest('.year-row').hidden = !spec;
  select.disabled = !spec;
  if (!spec) return;
  const base=records.filter(r=>(r.scope===state.scope||r.regionalScopes?.includes(state.scope))&&r.category===state.category),values=[...new Set(base.flatMap(spec.values))].sort((a,b)=>spec.key==='year'?b.localeCompare(a):a.localeCompare(b));select.replaceChildren();for(const value of ['',...values]){const count=core.search(records,{...state,[spec.key]:value}).length;const label=value===''?spec.all:value==='__not_applicable'?'Not applicable · guidance':value==='__unindexed'?(state.category==='funding'?'Unknown / not established':'Year not established'):value;const option=node('option',label+' ('+count+')');option.value=value;select.append(option);}select.value=state[spec.key];$('filter-label').textContent=spec.label;$('filter-help').textContent=spec.help;}
function renderAnnualCoverage() {
 const coverage=dataset.annualReportCoverage,region=coverage?.regions[state.scope];
 if(!region)return;
 const details=node('details');details.id='annual-report-coverage';
 details.append(node('summary','Selected annual report coverage · '+region.issuer),paragraph(coverage.scope));
 const add=row=>{
  const item=node('li');item.append(paragraph(row.target_period+' · '+row.status),link(row.source_label,row.url),paragraph(row.locator),paragraph(row.note||''));
  if(row.checked_at)item.append(paragraph('Separate source check: '+standard.formatInstant(row.checked_at)));
  return item;
 };
 const list=node('ul');region.reporting_periods.forEach(row=>list.append(add(row)));
 details.append(list,node('h4','Separate plan period'));
 const planned=node('ul');planned.append(add(region.separate_plan));details.append(planned);
 $('coverage-audit').append(details);
}
function render(focus=false,enteredQuery=false){options.clearLink();
  const matches = core.categoryResults(records,state);
  // The initial Sources tab does not contain every document cited by the Explorer.
  // Resolve exact IDs on entry only. Explicit category and filter changes still win.
  if (enteredQuery && initialCategory && state.scope==='tucson' && state.category==='sources' &&
      !state.sourceType && !matches.sources.length && matches.funding.length &&
      /^(?:fund-pub|src|f|q)-\d+$/i.test(state.query)) state.category='funding';
  found = matches[state.category];
  updateFilter();page=Math.min(page,Math.max(1,Math.ceil(found.length/pageSize)));document.querySelectorAll('[data-scope]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scope===state.scope)));document.querySelectorAll('[data-category]').forEach(button => {
    const category = button.dataset.category;
    button.setAttribute('aria-pressed', String(category === state.category));
    const count = button.querySelector('.category-count');
    if (count) count.textContent = `(${matches[category].length})`;
  });$('search-title').textContent='2. Search '+names[state.category];$('results-title').textContent=({all:'All record',sources:'Source',questions:'Question',updates:'Update',funding:'Funding'}[state.category])+' matches';$('active-search').textContent=describe();let start=(page-1)*pageSize,end=Math.min(start+pageSize,found.length);$('count').textContent=`${found.length} match${found.length===1?'':'es'} · ${scopeNames[state.scope]}${found.length?` · Showing ${start+1}–${end}`:''}`;$('results').replaceChildren(...found.slice(start,end).map(card));$('empty').hidden=found.length>0;$('empty-text').textContent=`Nothing matched this combination in ${names[state.category]} for ${scopeNames[state.scope]}. Try fewer words, clear the filter, or choose another category or area.`;$('pagination').hidden=false;$('page-count').textContent=`Page ${page} of ${Math.max(1,Math.ceil(found.length/pageSize))}`;$('previous').disabled=page===1;$('next').disabled=end>=found.length;$('print').disabled=!found.length;$('print-compact').disabled=!found.length;$('coverage-text').textContent=dataset.coverage[state.scope];$('coverage-audit').replaceChildren();for(const item of dataset.coverageAudit?.[state.scope]||[]){const coverage=window.HAP_FULL_SEARCH_COVERAGE;const text = item.text.startsWith('Across both regions, 187 of 215 entries') ? currentCoverage() :
  coverage && /public full-page index/.test(item.text) ?
    `The broader full-page search contains ${coverage.records} overlapping text chunks across ${coverage.pages} pages, including glossary, help and navigation. Its chunks are counted separately from categorized records.` : item.text;
let p=paragraph(text);if(item.url){p.append(' ',link('Open public page ↗',item.url));}$('coverage-audit').append(p);}if(state.scope==='phoenix'&&window.HAP_FULL_SEARCH_COVERAGE){const coverage=window.HAP_FULL_SEARCH_COVERAGE;$('coverage-audit').append(paragraph(`The broader full-page search contains ${coverage.records} overlapping text chunks across ${coverage.pages} pages, including glossary, help and navigation. Its chunks are counted separately from categorized records.`));}renderAnnualCoverage();$('full-search').href=fallbackRoot+(state.scope==='phoenix'?'phoenix/records.html':'search-all.html');$('print-sheet').replaceChildren();if(focus)$('results-title').focus();}
function reset(){options.reset();state.query='';state.year='';state.sourceType='';state.subject='';$('query').value='';page=1;render();}
document.querySelectorAll('[data-scope]').forEach(b=>b.addEventListener('click',()=>{state.scope=b.dataset.scope;reset();navigation?.commit();}));document.querySelectorAll('[data-category]').forEach(button => {
  button.addEventListener('click', () => {
    initialCategory = false;
    if (state.category === button.dataset.category) return;
    state.category = button.dataset.category;
    state.year = state.sourceType = state.subject = '';
    page = 1;
    render();
    navigation?.commit();
  });
});
$('search-form').addEventListener('submit',e=>{e.preventDefault();state.query=$('query').value.trim();page=1;render(false,true);navigation?.commit();});$('query').addEventListener('input',()=>{state.query=$('query').value.trim();page=1;render(false,true);navigation?.commit('typing');});$('category-filter').addEventListener('change',()=>{const filter=filterSpec();if (!filter) return;state[filter.key]=$('category-filter').value;page=1;render();navigation?.commit();});for(const id of ['reset','empty-reset'])$(id).addEventListener('click',()=>{reset();navigation?.commit();$('query').focus();});$('next').addEventListener('click',()=>{page++;render(true);navigation?.commit();$('results-title').scrollIntoView({block:'start'});});$('previous').addEventListener('click',()=>{page--;render(true);navigation?.commit();$('results-title').scrollIntoView({block:'start'});});$('print').addEventListener('click',()=>{printMode='full';printScope=printScopeSelect.value;printReturnFocus=$('print');preparePrint();document.body.classList.add('show-print-view');window.scrollTo({top:0,left:0,behavior:'instant'});$('print-sheet').querySelector('button').focus();});$('print-compact').addEventListener('click',()=>{printMode='compact';printScope=printScopeSelect.value;printReturnFocus=$('print-compact');preparePrint();document.body.classList.add('show-print-view');window.scrollTo({top:0,left:0,behavior:'instant'});$('print-sheet').querySelector('button').focus();});window.addEventListener('beforeprint',()=>{if(!document.body.classList.contains('show-print-view')){printMode='full';printScope='all';printReturnFocus=document.activeElement;preparePrint();}});window.addEventListener('afterprint',()=>{if(!document.body.classList.contains('show-print-view')){$('print-sheet').replaceChildren();options.leavePrint();printReturnFocus?.focus({preventScroll:true});}});
render();
const returnLink=history.state?.['hap-list-category-tucson']?.__focus;
navigation=window.HAPListBrowser.history({key:'category-'+state.scope,state:()=>({...state,page}),restore:s=>{if(['tucson','phoenix'].includes(s.scope))state.scope=s.scope;applyShared(s);render();}});
if (returnLink?.startsWith('funding-link-') && performance.getEntriesByType('navigation')[0]?.type==='back_forward') {
  $(returnLink)?.focus({preventScroll:true});
  navigation.replace();
}
})();
