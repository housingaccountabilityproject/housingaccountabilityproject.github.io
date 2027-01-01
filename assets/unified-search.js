
'use strict';
const core=window.HAP_UNIFIED_RECORDS, passages=window.HAP_PUBLIC_PASSAGES;
if (!Array.isArray(core)) {
 const status=document.getElementById('count');
 status.setAttribute('role','alert');
 status.textContent='Search could not load. Use the regional evidence links below.';
 document.getElementById('search').hidden=true;
} else {
const $=id=>document.getElementById(id), q=$('q'), region=$('region'), type=$('type'), year=$('year'), program=$('program'), stage=$('stage'), facet=$('facet'), subject=$('subject');
// Existing records keep their identity, evidence and filters. Additional sections
// are searchable on that record instead of becoming duplicate results.
const rows=core.concat(passages?.cards||[]).map(r=>{
 const extra=r.passage?r:passages?.extensions?.[r.key];
 if(!extra)return r;
 const sections=extra.sections||[];
 const published=[extra.notice,r.passage?null:extra.terms,...sections.flatMap(s=>[s.label,s.terms])].filter(Boolean).join(' ');
 return {...r,published,sections,sourceAliases:extra.sourceAliases,notice:extra.notice};
});
const types=[...type.options].map(o=>o.value).filter(Boolean), byKey=new Map(rows.flatMap(r=>[r.key,...(r.aliasKeys||[])].map(key=>[key,r])));
// The archive supplies exact memberships. Never infer them from publication years.
const batches=JSON.parse($('date-added-keys').textContent);
const batchByKey=new Map(Object.entries(batches).flatMap(([batch,keys])=>keys.map(key=>[key,batch])));
const collections={original:'Original December archive','2026-12-29':'December 29 collection',
 '2026-12-30':'December 30 collection',december:'All December records'};
let collection='',linked=null;
const inBatch=r=>(!linked||linked.keys.has(r.key))&&(!collection||(collection==='december'?batchByKey.has(r.key):batchByKey.get(r.key)===collection));
const collectionLabel=()=>collections[collection]||'';
const controls=[region,program,type,year,facet,stage,subject];
function showSelections(){
 const container=$('active-filters');
 container.replaceChildren();
 function add(label,control,provider=false){
  const button=document.createElement('button');
  button.type='button';
  if(provider)button.dataset.providerId=linked.id;else if(control)button.dataset.filterId=control.id;else button.dataset.collection=collection;
  button.textContent=label+' · Remove\u00a0×';
  button.setAttribute('aria-label','Remove '+label);
  button.onclick=()=>{
   if(control){
    control.value='';
    if(control===type){stage.value='';subject.value=''}
   }else if(provider)linked=null;else collection='';
   updateFilters(true);pageNo=1;render();
   if(control?.closest('details'))control.closest('details').open=true;
   (control||q).focus();
  };
  container.append(button);
 }
 if(collection)add(collectionLabel());
 if(linked)add('Linked records · '+linked.name,null,true);
 for(const el of controls)if(el.value)add(el.labels[0].textContent+' · '+el.selectedOptions[0].textContent,el);
}
const inSelectedRegion=r=>!region.value||r.scope==='shared'||r.region===region.value;
const escape=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/(\d),(?=\d)/g,'$1').replace(/fy\s*(\d{4})/g,'$1').replace(/py\s*(\d{4})/g,'$1')
 // Keep a decimal and its cents in one token. A row number cannot supply missing cents.
 .replace(/(?<!\d)\.|\.(?!\d)|[^a-z0-9.]+/g,' ')
 .replace(/\b(\d+)\.(\d{1,2})\b/g,(_,whole,cents)=>Number(cents)?whole+'.'+cents.padEnd(2,'0'):whole)
 .replace(/ +/g,' ').trim();
const exactId=s=>norm(s).replace(/ /g,'');
const fillers=new Set(['the','what','where','how','is','was','are','on','in','for','of','a','and','did','do','show','me','spent','spend','find','much','money']);
const voc=s=>norm(s).split(' ').filter(Boolean).map(w=>({vouchers:'voucher',expenditure:'spending',expenditures:'spending',spend:'spending',spent:'spending',hcv:'voucher'}[w]||w)).filter(w=>!fillers.has(w));
const labels=[['Title',x=>x.title],['Record ID',x=>x.id],['Location',x=>x.place+' '+x.region],['Period',x=>x.period+' '+x.years.join(' ')],['Program',x=>x.program],['Amount or status',x=>x.lead+' '+x.stage],['Description',x=>x.desc+' '+x.limit],['Source details',x=>x.locator+' '+x.related.join(' ')],['Related search terms',x=>x.terms+' '+(x.evidenceNotes||[]).join(' ')+' '+(x.citations||[]).map(c=>c.label).join(' ')]];
labels.push(['Published section',x=>x.published]);
const sets=rows.map(x=>({...x,match:labels.map(([label,fn])=>[label,voc(fn(x))])}));
const sourceTypes=['Audits','Plans & performance reports','Board & council records','Award tables & datasets','Notices','Certificates & inspections','Guidance'];
function replaceOptions(el,label,values,previous){el.replaceChildren(new Option(label,''));for(const v of values)el.add(new Option(v,v));el.value=values.includes(previous)?previous:'';return Boolean(previous&&!el.value)}
function updateFilters(announce=false,requested=null){
 const old=requested||{facet:facet.value,program:program.value,year:year.value,stage:stage.value,subject:subject.value};
 const inRegion=rows.filter(r=>inSelectedRegion(r)&&inBatch(r));
 const typesAvailable=sourceTypes.filter(t=>inRegion.some(r=>(r.filterSourceTypes||[]).includes(t)));
 const cleared=[];if(replaceOptions(facet,'All source types',typesAvailable,old.facet))cleared.push('Source type');
 const options=[...new Set(inRegion.flatMap(r=>facet.value?(r.filterPairs||[]).filter(p=>p[0]===facet.value).map(p=>p[1]):(r.filterPrograms||[])))].sort((a,b)=>a.localeCompare(b));
 if(replaceOptions(program,'All programs',options,old.program))cleared.push('Program');
 const matchesPrimary=r=>(!facet.value||(r.filterSourceTypes||[]).includes(facet.value))&&(!program.value||(facet.value?(r.filterPairs||[]).some(p=>p[0]===facet.value&&p[1]===program.value):(r.filterPrograms||[]).includes(program.value)));
 const eligible=inRegion.filter(r=>matchesPrimary(r)&&(!type.value||r.type===type.value));
 const years=[...new Set(eligible.flatMap(r=>r.years.map(String)))].sort((a,b)=>b.localeCompare(a));
 if(eligible.some(r=>r.type==='Funding'?r.unknownPeriod:!r.years.length))years.push('__unindexed');
 if(eligible.some(r=>r.notApplicable))years.push('__not_applicable');
 if(replaceOptions(year,'All years',years,old.year))cleared.push('Year');
 for(const o of year.options)if(o.value==='__unindexed')o.textContent='Unknown / not established';else if(o.value==='__not_applicable')o.textContent='Not applicable';
 const funding=!type.value||type.value==='Funding';$('stagewrap').hidden=!funding;
 const fundingRows=eligible.filter(r=>r.type==='Funding'&&(!year.value||(year.value==='__unindexed'?r.unknownPeriod:year.value==='__not_applicable'?r.notApplicable:r.years.includes(+year.value))));
 const stages=[...new Set(fundingRows.map(r=>r.stage).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 if(replaceOptions(stage,'All stages',funding?stages:[],old.stage))cleared.push('Funding stage');
 const questions=!type.value||type.value==='Questions';$('subjectwrap').hidden=!questions;
 const topics=[...new Set(eligible.filter(r=>r.type==='Questions').flatMap(r=>r.facetValues||[]))].sort((a,b)=>a.localeCompare(b));
 if(replaceOptions(subject,'All subjects',questions?topics:[],old.subject))cleared.push('Question subject');
 if(announce)$('filter-notice').textContent=cleared.length?'Cleared incompatible selection'+(cleared.length===1?'':'s')+': '+cleared.join(', ')+'.':'Selections retained.';
}
const pageSize=$('page-size');
let visibleMatches=[];
let savedScroll=0, returnKey='', cameFromList=false, foundMatches=[], pageNo=1, printReturnFocus, printScroll=0;
if ('scrollRestoration' in history) history.scrollRestoration='manual';
// Limit spelling help to one letter edit in project titles; IDs, years and amounts remain exact.
function near(a,b){
 if(a.length<4||b.length<4||!/^[a-z]+$/.test(a+b)||Math.abs(a.length-b.length)>1||a===b)return false;
 if(a.length===b.length){const d=[...a].map((c,i)=>c!==b[i]?i:-1).filter(i=>i>=0);return d.length===1||(d.length===2&&d[1]===d[0]+1&&a[d[0]]===b[d[1]]&&a[d[1]]===b[d[0]])}
 const [short,long]=a.length<b.length?[a,b]:[b,a];let i=0;while(short[i]===long[i]&&i<short.length)i++;
 return short.slice(i)===long.slice(i+1);
}
const caperPeriods={
 'Q-005':['2025/2026'],
 'Where are the final Phoenix annual performance reports?':['2021/2022','2023/2024','2024/2025','2025/2026'],
 'Where is the final Maricopa County PY2025 performance report?':['2025/2026']
};
// Currency markers distinguish dollars from dates, record numbers and unit counts.
// Scale decimal strings to cents without floating point rounding or truncation.
const money=/(?:\bUS\s*\$|\$|\bUSD)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?:\s*(million|thousand|m|k)\b)?(?!\w|[.,]\d|\s*%)/gi;
function cents([,number,unit]){
 const [whole,fraction='']=number.replace(/,/g,'').split('.');
 const places=unit?(/^m/i.test(unit)?8:5):2;
 if(fraction.length>places)return null;
 return (whole+fraction.padEnd(places,'0')).replace(/^0+(?=\d)/,'');
}
function dollarQuery(raw){
 const m=raw.matchAll(money).next().value;
 if(m&&m[0]===raw)return cents(m);
 // Incomplete or malformed amounts must not fall through to ordinary numeric tokens.
 if(/^(?:US\s*\$|\$|USD(?=\s*\d))[\d.,\s/–—-]*(?:[a-z]*|%)$/i.test(raw))return null;
}
const amounts=new WeakMap();
function hasAmount(x,wanted){
 if(!amounts.has(x)){
  const values=new Set();
  const fields=[x.lead,x.desc,x.limit,x.title,x.stage,x.period,x.place,x.locator,x.terms,x.published,...(x.evidenceNotes||[]),...(x.citations||[]).map(c=>c.label)];
  // Flattened historical tables can join a value to the next capitalized heading.
  for(const field of fields)if(field)for(const m of String(field).replace(/(\d)(?=[A-Z][a-z]{2,})/g,'$1 ').matchAll(money)){
   const value=cents(m);
   if(value!==null)values.add(value);
  }
  amounts.set(x,values);
 }
 return amounts.get(x).has(wanted);
}
function match(x,tokens,raw,approx=false,wanted){
 if(wanted!==undefined)return wanted!==null&&hasAmount(x,wanted)?{x,score:1,why:['exact amount']}:null;
 if(!tokens.length) return {x,score:0,why:[]};
 if(x.id && exactId(x.id)===exactId(raw)) return {x,score:10000,why:['exact ID']};
 const hits=tokens.map(t=>x.match.filter(([_, words])=>words.some(w=>w===t||(/^[a-z]{4,}$/.test(t)&&w.startsWith(t)))).map(([label])=>label));
 const misses=hits.map((h,i)=>h.length?null:tokens[i]).filter(Boolean);
 if(misses.length){
  const title=voc(x.title);
  if(!approx||x.type!=='Projects'||misses.length!==1||!tokens.some(t=>title.includes(t))||!title.some(w=>near(misses[0],w)))return null;
  return {x,score:0,why:['close spelling in project name']};
 }
 const heading=x.passage&&norm(x.title)===norm(raw)?1000:x.sections?.some(s=>norm(s.label)===norm(raw))?500:0;
 const why=[...new Set(hits.flat())];return {x,score:heading+hits.reduce((s,h)=>s+(h.includes('Title')?8:0)+(h.includes('Program')?4:0)+(h.includes('Period')?3:0)+1,0),why};
}
function filterSnapshot(){return {q:q.value,region:region.value,type:type.value,...(collection?{added:collection}:{}),...(linked?{linked:linked.id}:{}),year:year.value,program:program.value,stage:stage.value,facet:facet.value,subject:subject.value,page:pageNo,size:Number(pageSize.value)}}
// Restore the status line's height after a trip to a source without sharing the notice.
function historyFilters(){return {...filterSnapshot(),notice:$('filter-notice').textContent}}
function hash(){const p=new URLSearchParams(location.hash.slice(1));return p}
function link(key){const p=new URLSearchParams();if(key)p.set('record',key);return '#'+p.toString()}
const options=window.HAPSearchOptions?.register({surface:'unified-search',mount:document.querySelector('.panel'),state:filterSnapshot,restore:shared=>{applyFilters(history.state?.hapFilters||shared);render()}});
// Restore both previous menu values from shared links and history.
const programAliases=new Map([
 ['Lead hazard reduction','Lead Hazard Reduction'],
 ['LIHTC','Low-Income Housing Tax Credit (LIHTC)']
]);
function applyFilters(f){
 if(!f)return;
 pageSize.value=[6,12,25,50].includes(f.size)?String(f.size):'6';
 linked=directory?.linked(f.linked);
 collection=typeof f.added==='string'&&Object.hasOwn(collections,f.added)?f.added:'';
 for(const el of [q,region,type])if(typeof f[el.id]==='string'&&f[el.id].length<=4096)el.value=f[el.id];updateFilters(false,{facet:f.facet||'',program:programAliases.get(f.program)||f.program||'',year:f.year||'',stage:f.stage||'',subject:f.subject||''});pageNo=Number.isSafeInteger(f.page)&&f.page>0?f.page:1;}
function reset(){collection='';linked=null;for(const el of [q,...controls])if(el!==region)el.value='';updateFilters();$('filter-notice').textContent='';options?.reset()}
// Use the verified card address in print and link names. Keep the original place otherwise.
function referencePlace(r){
 return facts(r).place || r.place;
}
function meta(r){
 return [r.type==='Questions'?facts(r).place:referencePlace(r),r.period].filter(Boolean).map(escape).join(' · ');
}
// Display only: transcribed from the existing Bell records and their linked evidence.
// Authorization, HUD activity amounts and recovery-report statements are distinct.
const bellCardFacts={
 'BELL-02':{program:'HOME',recordDate:'2026 · HUD activity administrative completions'},
 'BELL-03':{program:'HOME',recordDate:'April 28, 2026 · HUD activity administrative completion',amount:'$1,000,000',meaning:'HUD-reported total HOME funding'},
 'BELL-04':{program:'HOME',recordDate:'August 5, 2026 · HUD activity administrative completion',amount:'$1,082,181.40',meaning:'HUD-reported total HOME funding'},
 'BELL-06':{program:'HOME',recordDate:'April 1, 2020 · Council authorization',amount:'Up to $1,000,000',meaning:'Authorized, not a verified payment'},
 'BELL-07':{program:'ARPA',recordDate:'June 14, 2023 · Council authorization',amount:'Up to $896,564',meaning:'Authorized, not a verified payment'},
 'BELL-08':{program:'ARPA',recordDate:'2025 · City recovery report edition',amount:'$896,564',meaning:'City-reported allocation, not a verified payment'}
};
function facts(r) {
 const bell=r.scope==='phoenix' && r.live.endsWith('#'+r.id) &&
  r.live.startsWith('https://housingaccountabilityproject.org/phoenix/records.html#BELL-') ?
  bellCardFacts[r.id] : null;
 const period=r.period==='Unknown / not established' && r.type==='Funding'?
  'Funding/payment period not established':r.period;
 return {place:r.place==='Not separately tagged'?(bell?'16801 N. 25th Street · Phoenix':''):r.place,
  program:bell?.program || r.program || (r.filterPrograms||[]).join(' · '),
  recordDate:bell?.recordDate || '',period,amount:bell?.amount || r.lead,
  meaning:bell?.meaning || ''};
}
function cardFields(r,detail=false) {
 const f=facts(r);
 const rows=[['Place',f.place],['Program',f.program],['Record date',f.recordDate],
  ...(f.recordDate&&!detail?[]:[['Period / context',f.period]])].filter(([,v])=>v);
 return rows.length?'<p class="meta">'+rows.map(([k,v])=>'<span>'+(k==='Period / context'&&v.startsWith('Period:')?'':'<strong>'+k+':</strong> ')+escape(v)+'</span>').join('')+'</p>':'';
}
function cardAmount(r) {
 const f=facts(r);
 return f.amount?'<div class="hero-val">'+escape(f.amount)+'</div>'+
  (f.meaning?'<p class="meta">'+escape(f.meaning)+'</p>':''):'';
}
function hasDescription(r,shownAmount){
 return r.desc&&r.desc!==shownAmount;
}
// Apply reviewed prose only to the rendered copy. Search, roles and citations
// continue to use the original rows, including dates omitted as duplicate text.
const display=JSON.parse($('record-display').textContent);
function presentation(r){
 const values=display.entries[r.key]||{}, flags=display.layout[r.key]||[];
 // A cached page or a later data refresh can have a newer field under the same key.
 // Show it unchanged, even if other fields on that record still match.
 const shown={...r};
 for(const [field,text] of Object.entries(values)){
  if(r[field]===display.expected?.[r.key]?.[field])shown[field]=text;
 }
 if(flags.includes('id')&&shown.desc.startsWith(r.id+' · '))shown.desc=shown.desc.slice(r.id.length+3);
 if(shown.period && (shown.period===shown.desc ||
     (shown.title.includes(shown.period)&&(flags.includes('period')||values.period))))shown.period='';
 shown.groupClaim=flags.includes('long');
 return shown;
}
function claim(x){
 if(x.type==='Questions')return '<p>'+escape(x.desc)+'</p><div class="limits"><strong>'+escape(x.gapLabel)+'</strong><p>'+escape(x.limit)+'</p></div>'+
   (x.context||[]).map(note=>'<p>'+escape(note)+'</p>').join('')+
   '<details><summary>Evidence and source notes</summary>'+x.evidenceNotes.map(note=>'<p>'+escape(note)+'</p>').join('')+'</details>';
 const body=(x.desc!==x.limit&&hasDescription(x,facts(x).amount)?'<p>'+escape(x.desc)+'</p>':'')+
   (x.limit?'<p class="limits">'+(x.passage||x.limit.startsWith('Limit:')?'':'<strong>What the record does not establish:</strong> ')+escape(x.limit)+'</p>':'');
 return x.groupClaim?'<section class="claim" aria-label="Evidence and qualifications">'+body+'</section>':body;
}
const directory=window.HAPProviderDirectory?.({rows,escape,link,openPrint,presentation});
function card({x,why}){
 x=presentation(x);
 return '<article class="card" data-record-key="'+escape(x.key)+'"><div class="row"><span class="badge">'+escape(x.type==='Sources'?'Source':x.type==='Projects'?'Project':x.type==='Questions'?'Question':x.type==='Updates'?'Update':x.type==='Findings'?'Finding':x.type==='Reports'?'Report':x.type==='Guides'?'Guide':x.type)+'</span><span class="badge stage">'+escape(x.stage || 'Status not stated')+'</span></div><h3>'+escape(x.title)+'</h3>'+cardFields(x)+cardAmount(x)+(hasDescription(x,facts(x).amount)?'<p class="desc">'+escape(x.desc)+'</p>':'')+(why.length?'<p class="why"><strong>Matched:</strong> '+escape(why.slice(0,3).join(', '))+'</p>':'')+(x.id?'<p class="meta card-id">Record ID: '+escape(x.id)+'</p>':'<p class="meta card-id">Published section · no separate record ID</p>')+(x.pitReport?'<a class="link regional-report" href="'+escape(new URL(x.live,location.href).pathname+new URL(x.live,location.href).hash)+'">View regional report <span aria-hidden="true">→</span></a> ':'')+'<a class="link" data-open="'+escape(x.key)+'" href="'+escape(link(x.key))+'">Read the record <span aria-hidden="true">→</span><span class="sr">: '+escape(x.title)+' · '+escape(referencePlace(x))+'</span></a>'+(directory?.backlinks(x)||'')+'</article>'
}
// Decorate only rendered card text. Keep the index, links and print data untouched.
function highlight(root){
 const term=q.value.trim();
 if(!term)return;
 const pattern=new RegExp(term.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&'),'giu');
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 const nodes=[];
 while(walker.nextNode()){
  const node=walker.currentNode;
  if(!node.parentElement.closest('.sr,[hidden],[aria-hidden="true"],mark'))nodes.push(node);
 }
 for(const node of nodes){
  const text=node.data;
  let start=0;
  const content=document.createDocumentFragment();
  for(const match of text.matchAll(pattern)){
   const mark=document.createElement('mark');
   mark.textContent=match[0];
   content.append(text.slice(start,match.index),mark);
   start=match.index+match[0].length;
  }
  if(start)node.replaceWith(content,text.slice(start));
 }
}
function render(){
 // The search form stays available on a record. Any new search exits that detail.
 if(!$('detail').hidden){
  $('detail').hidden=true;$('list').hidden=false;
  savedScroll=0;returnKey='';cameFromList=false;
  history.replaceState({hapFilters:historyFilters()},'',location.pathname+location.search);
 }
 $('regional-evidence').hidden=!region.value;
 $('phoenix-evidence').hidden=true;
 const phoenix=region.value==='Phoenix & Maricopa County';
 $('full-search').href=phoenix?$('phoenix-evidence').href:'https://housingaccountabilityproject.org/evidence.html';
 $('full-search').textContent=phoenix?$('phoenix-evidence').textContent:'Tucson & Pima County evidence';
 const raw=q.value.trim();
 const yearTerm=raw.match(/(?:^|\s)year:(unknown|(?:19|20)\d{2})(?=\s|$)/i);
 const searchRaw=yearTerm?raw.replace(yearTerm[0],' ').trim():raw;
 const phrases=[...searchRaw.matchAll(/[\"“]([^\"”]+)[\"”]/g)].map(m=>norm(m[1]));
 const fundingBrowse=norm(raw)==='funding';
 const range=/\b(20\d{2})\s*(?:[-–—/]|to)\s*(20\d{2}|\d{2})\b/i.exec(raw);
 const caperRange=range&&voc(raw).includes('caper')?range[1]+'/'+(range[2].length===2?range[1].slice(0,2)+range[2]:range[2]):'';
 // Explicit currency takes priority over numeric aliases such as 160325.
 const wanted=dollarQuery(searchRaw);
 const tokens=[...new Set(voc(caperRange?searchRaw.replace(range[0],''):searchRaw))], isId=wanted===undefined&&(/^(?:(?:fund-pub|phx-fund|q|f|bell)-[a-z0-9-]+)$/i.test(raw)||rows.some(r=>((r.type==='Funding'||r.passage)&&r.id&&exactId(r.id)===exactId(raw))||(r.recordAliases||[]).some(id=>exactId(id)===exactId(raw)))), sourceId=(/^[a-z]+-[a-z0-9-]+$/i.test(raw)&&rows.some(r=>r.type==='Sources'&&r.id&&r.id.toLowerCase()===raw.toLowerCase()))||/^(?:src-\d+|phx-[a-z0-9]+(?:-[a-z0-9]+)*-\d+)$/i.test(raw);
 const queryId=exactId(raw);
 const canonicalSource=sourceId && rows.find(r=>r.type==='Sources' && r.recordAliases?.length && exactId(r.id)===queryId);
 function sourceIdMatch(r){
  if(exactId(r.id)===queryId)return {x:r,score:10000,why:['source ID']};
  // A cited source links back to its canonical record for navigation. Its
  // backlink alone should not make it another result for that record's ID.
  const citedSource=canonicalSource && canonicalSource.scope===r.scope && r.type==='Sources' && canonicalSource.related.includes(r.id);
  const byReference=!citedSource && r.related.some(id=>exactId(id)===queryId);
  return r.sourceAliases?.includes(raw.toUpperCase()) || byReference ? {x:r,score:100,why:['source ID']} : null;
 }
 const activeType=type.value;
 // PIT-specific intent opens the two consolidated report cards. Mixed records
 // remain indexed and available to ordinary queries and their existing URLs.
 const pitIntent=/(?:\bpit\b|\bpoint[\s-]+in[\s-]+time\b|\bhomeless(?:ness)?\s+counts?\b)/i.test(searchRaw);
 const searchRows=sets.filter(r=>inBatch(r)&&(!pitIntent||r.pitReport||r.id==='Q-039')&&(!yearTerm||(yearTerm[1].toLowerCase()==='unknown'?(r.type==='Funding'?Boolean(r.unknownPeriod):!r.years.length):r.years.includes(+yearTerm[1])))&&phrases.every(p=>norm([r.title,r.id,r.place,r.period,r.program,r.stage,r.lead,r.desc,r.limit,r.locator,r.terms,r.published].join(' ')).includes(p))&&inSelectedRegion(r)&&(!activeType||r.type===activeType)&&(!year.value||(year.value==='__unindexed'?(r.type==='Funding'?Boolean(r.unknownPeriod):!r.years.length):year.value==='__not_applicable'?r.notApplicable:r.years.includes(+year.value)))&&(!facet.value||(r.filterSourceTypes||[]).includes(facet.value))&&(!program.value||(facet.value?(r.filterPairs||[]).some(p=>p[0]===facet.value&&p[1]===program.value):(r.filterPrograms||[]).includes(program.value)))&&(!subject.value||(r.facetValues||[]).includes(subject.value))&&(!stage.value||r.stage===stage.value)&&(!caperRange||norm([r.title,r.period,r.desc,r.limit,r.terms,r.published].join(' ')).includes(norm(range[0]))||((r.years||[]).includes(+range[1])&&(r.years||[]).includes(+(range[2].length===2?range[1].slice(0,2)+range[2]:range[2])))));
 const collect=(approx=false)=>searchRows.map(r=>fundingBrowse?{x:r,score:0,why:[]}:isId?(exactId(r.id)===exactId(raw)||(r.recordAliases||[]).some(id=>exactId(id)===exactId(raw))?{x:r,score:10000,why:['exact ID']}:null):sourceId?sourceIdMatch(r):match(r,tokens,raw,approx,wanted)).filter(Boolean).sort((a,b)=>b.score-a.score||a.x.title.localeCompare(b.x.title));
 let found=collect(), close=false;
 if(!found.length&&!isId&&!sourceId&&!caperRange&&!fundingBrowse){found=collect(true);close=found.length>0}
 // The combined register follows question numbers. Regional catalogs retain title order.
 if(!raw&&!region.value&&activeType==='Questions')found.sort((a,b)=>a.x.readerId.localeCompare(b.x.readerId));
 foundMatches=found;
 const size=Number(pageSize.value);
 const pages=Math.max(1,Math.ceil(found.length/size));
 pageNo=Math.min(pageNo,pages);
 const visible=found.slice((pageNo-1)*size,pageNo*size);
 // Rank sets the page boundary. Current results prints that page in its displayed category order.
 visibleMatches=[];
 $('page-count').textContent='Page '+pageNo+' of '+pages;
 $('previous').disabled=pageNo===1;
 $('next').disabled=pageNo===pages;
 $('pagination').hidden=!found.length;
 $('print-compact').disabled=$('print-full').disabled=!found.length;
 $('list-title').textContent=fundingBrowse?'Browse funding records':close?'Close matches':raw?'Search results':'Browse records';
 $('count').textContent=found.length+' of '+rows.length+' indexed records · '+(region.value||'All regions')+(collection?' · '+collectionLabel():'')+(raw?' · “'+raw+'”':'')+(fundingBrowse?' · Funding records only':'');
 $('groups').innerHTML=found.length?types.map(t=>{const v=visible.filter(r=>r.x.type===t);visibleMatches.push(...v);return v.length?'<section class="group"><h2>'+t+' · '+v.length+' on this page</h2><div class="cards">'+v.map(x=>card(x)).join('')+'</div></section>':''}).join(''):'<div class="empty"><p>No indexed records match'+(region.value?' in '+escape(region.value):'')+' with these filters. A missing result does not establish whether a final report exists.</p><button class="plain" id="widen">Clear filters in this region</button></div>';
 $('groups').querySelectorAll('.card').forEach(highlight);
 showSelections();
 directory?.suggest(raw,region.value,Boolean(collection||linked)||controls.some(el=>el!==region&&el.value));
 const w=$('widen'); if(w)w.onclick=()=>{collection='';linked=null;for(const el of controls)if(el!==region)el.value='';updateFilters();$('filter-notice').textContent='Filters cleared; search and region retained.';pageNo=1;render()};
}
function publishedSections(r){
 const sections=(r.sections||[]).filter(s=>s.url&&s.url!==r.live&&s.url!==r.url);
 if(!sections.length)return '';
 return '<div class="block"><h3>Published sections</h3><ul>'+sections.map(s=>
  '<li><a href="'+escape(s.url)+'" rel="noopener noreferrer">'+escape(s.label||r.title)+'</a></li>'
 ).join('')+'</ul></div>';
}
function recordDateNotes(x){
 const dates=facts(x).recordDate?[]:(x.knownDates||[]);
 if(!dates.length&&!x.periodExplanation)return '';
 return '<div class="block"><h3>Dates and funding period</h3>'+
  (dates.length?'<ul>'+dates.map(d=>'<li>'+escape(d)+'</li>').join('')+'</ul>':'')+
  (x.periodExplanation?'<p>'+escape(x.periodExplanation)+'</p>':'')+'</div>';
}
function additionalEvidence(row) {
 const citations=window.HAP_EVIDENCE_CITATIONS?.[row.key]||[];
 if(row.readerId==='Q-038')return [...citations,{label:'FQ-049 · Broader Tucson House follow-up',url:'https://housingaccountabilityproject.org/questions-records.html#FQ-049'}];
 return citations;
}
function sourceGroups(sources) {
 const groups=[];
 for(const source of sources){
  if(!source.url)continue;
  let group=groups.find(item=>item.url===source.url);
  if(!group){group={url:source.url,labels:[]};groups.push(group)}
  const label=source.label||'Source';
  if(!group.labels.includes(label))group.labels.push(label);
 }
 return groups;
}
function sourceLabels(labels) {return labels.map(escape).join(' · ')}
// Funding-register sources can carry the source URL in both url and live.
// Only a HAP destination belongs under a HAP label. SRC-297 and SRC-298
// already link to their December articles in the citation groups.
function publicationUrl(r) {
 const site='https://housingaccountabilityproject.org/';
 if(r.live?.startsWith(site))return r.live;
 if(r.key==='tucson:SRC-295' && r.title==='City of Tucson FY2011 CAPER' &&
    r.live===r.url && r.url==='https://www.tucsonaz.gov/files/sharedassets/public/v/1/living-and-working/housing-community-development/documents/caper_yr1_final_rev.pdf'){
   return site+'december-evidence.html#SRC-295';
 }
 return '';
}
function showRecord(x){
 x=presentation(x);
 showSelections();
 $('list').hidden=true; $('detail').hidden=false;
 const primary=x.url||x.live, publication=publicationUrl(x);
 const relatives=rows.filter(y=>y.scope===x.scope && y.key!==x.key && (y.id&&x.related.includes(y.id)||x.id&&y.related.includes(x.id))).slice(0,40);
 $('detail').innerHTML='<div class="backrow"><button class="plain" id="back">← Back to results</button><button class="plain" id="copy">Copy record link</button><span id="copymsg" class="meta" role="status"></span></div><article class="record"><p class="kicker">'+escape(x.region)+' · '+escape(x.type)+'</p><h2 id="record-title" tabindex="-1">'+escape(x.title)+'</h2>'+cardFields(x,true)+'<span class="badge stage">'+escape(x.stage || 'Status not stated')+'</span>'+cardAmount(x)+claim(x)+'<div class="sourceblock"><h3>Source or evidence</h3><p>'+escape(x.locator)+'</p><a class="link" href="'+escape(primary)+'" rel="noopener noreferrer">'+(x.passage&&primary===x.live?'Open published section':primary.endsWith('.xlsx')?'Open official workbook':'Open source or evidence')+' ↗</a>'+sourceGroups([...(x.citations||[]),...(x.extraSources||[]).map(c=>({url:c.url,label:c.id+' · '+c.locator})),...additionalEvidence(x)]).map(group=>group.url===primary?(group.labels.some(label=>label!==x.locator)?'<p>'+sourceLabels(group.labels.filter(label=>label!==x.locator))+'</p>':''):'<p><a href="'+escape(group.url)+'">'+sourceLabels(group.labels)+'</a></p>').join('')+'</div>'+(x.id||x.program?'<div class="block"><h3>Record details</h3><p>'+[x.id,facts(x).program].filter(Boolean).map(escape).join(' · ')+'</p></div>':'')+recordDateNotes(x)+(relatives.length?'<div class="block"><h3>Related records</h3><ul class="related">'+relatives.map(y=>'<li><a data-related="'+escape(y.key)+'" href="'+escape(link(y.key))+'">'+escape(y.title)+' · '+escape(y.id)+'</a></li>').join('')+'</ul></div>':'')+(x.notice?'<p class="block">'+escape(x.notice)+'</p>':'')+publishedSections(x)+(publication&&(!x.passage||publication!==primary)?'<p class="block"><a href="'+escape(publication)+'" rel="noopener noreferrer">See on the current HAP site ↗</a></p>':'')+'</article>';
 $('detail').querySelector('.record').insertAdjacentHTML('beforeend',directory?.backlinks(x)||'');
 // Question links stay in the reader’s edition. Print keeps canonical URLs.
 if(x.type==='Questions')for(const a of $('detail').querySelectorAll('a[href^="https://housingaccountabilityproject.org/"]')){
  const u=new URL(a.href);
  a.setAttribute('href',u.pathname+u.search+u.hash);
 }
 highlight($('detail').querySelector('.record'));
 $('back').onclick=()=>{if(cameFromList)history.back();else {history.replaceState({...history.state,hapFilters:historyFilters()},'',location.pathname+location.search);showList()}};
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);$('copymsg').textContent='Record link copied.'}catch{$('copymsg').textContent='Use your browser’s address bar to copy this preview location.'}};
 $('record-title').focus({preventScroll:true});
 $('detail').scrollIntoView({block:'start',behavior:'instant'});
}
function showList(){
 $('detail').hidden=true; $('searcharea').hidden=false; $('list').hidden=false;render();
 if(returnKey) {const a=document.querySelector('[data-open="'+CSS.escape(returnKey)+'"]');if(a)a.focus({preventScroll:true});requestAnimationFrame(()=>window.scrollTo({top:savedScroll,behavior:'instant'}))}
 cameFromList=false;
}
function incomingSearch(){
 if(hash().has('questions'))return {type:'Questions',page:1};
 if(hash().has('linked'))return {linked:hash().get('linked')};
 const shared=window.HAPSearchOptions?.incoming('unified-search');
 if(shared)return shared;
 // Older links, including Funding Explorer's shortcut, used regional categories.
 for(const scope of ['tucson','phoenix']){
  const old=window.HAPSearchOptions?.incoming('category-'+scope);
  if(old?.scope!==scope)continue;
  const type=types.find(t=>t.toLowerCase()===old.category);
  if(type)return {region:scope==='phoenix'?'Phoenix & Maricopa County':'Tucson & Pima County',
   type,q:old.query,year:old.year,subject:old.subject,facet:old.sourceType,page:old.page};
 }
}
function selectedRecord(){
 const id=hash().get('record');
 return byKey.get(id)||(id&&rows.find(r=>r.type==='Questions' && r.recordAliases?.includes(id)));
}
function restore(event){
 if(directory?.route(hash()))return;
 // Chromium may carry history.state across a fresh visit to the same URL.
 // Only a history traversal should restore the previous unshared search.
 const traversal=event || performance.getEntriesByType('navigation')[0]?.type==='back_forward';
 const entry=traversal ? history.state : null;
 const saved=entry?.hapFilters;
 const f=saved||incomingSearch();
 $('filter-notice').textContent=saved?.notice||'';
 collection='';linked=null;for(const el of [q,...controls])el.value='';
 pageSize.value='6';
 if(f)applyFilters(f);else {updateFilters();pageNo=1}
 savedScroll=entry?.hapScroll||0;returnKey=entry?.hapReturnKey||'';cameFromList=Boolean(entry?.hapFromList);
 const x=selectedRecord();if(x)showRecord(x);else showList();
}
pageSize.onchange=()=>{pageNo=1;render()};
$('search').onsubmit=e=>{e.preventDefault();pageNo=1;render()};
q.addEventListener('input',()=>{pageNo=1;if(norm(q.value)==='funding'&&type.value!=='Funding'){type.value='Funding';updateFilters(true);}render()});
for(const el of controls)el.onchange=()=>{
 if(el===stage&&stage.value)type.value='Funding';
 if(el===subject&&subject.value)type.value='Questions';
 if(el===type&&!type.value){stage.value='';subject.value=''}
 updateFilters(true);pageNo=1;render();
};
$('clear').onclick=()=>{reset();pageNo=1;render();q.focus()};
document.querySelectorAll('.eg').forEach(b=>b.onclick=()=>{if(norm(b.textContent)==='funding'){type.value='Funding';q.value='';updateFilters(true)}else q.value=b.textContent;pageNo=1;render();q.focus()});
document.addEventListener('click',e=>{const a=e.target.closest('a[data-open],a[data-related]');if(!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)return;e.preventDefault();const key=a.dataset.open||a.dataset.related;if(a.dataset.open){savedScroll=window.scrollY;returnKey=key;history.replaceState({...history.state,hapFilters:historyFilters(),hapScroll:savedScroll,hapReturnKey:key,hapFromList:false},'',location.pathname+location.search);history.pushState({...history.state,hapFilters:historyFilters(),hapScroll:savedScroll,hapReturnKey:key,hapFromList:true},'',link(key));cameFromList=true}else history.replaceState(history.state,'',link(key));showRecord(byKey.get(key))});
window.addEventListener('popstate',restore);restore();
$('questions').querySelector('a[href="#questions"]').addEventListener('click',e=>{
 if(location.hash==='#questions'){
  e.preventDefault();
  region.value='';reset();
  type.value='Questions';updateFilters();pageNo=1;render();
  $('list-title').focus();
 }
});

function printRecord(r, full) {
 r=presentation(r);
 const sources=(r.citations||[{url:r.url,label:r.locator}]).concat((r.extraSources||[]).map(s=>({url:s.url,label:s.id+' · '+s.locator})),additionalEvidence(r));
 // A register citation can give only a document title. Keep the exact page
 // locator on that same link, including when the report is printed compactly.
 if(r.live===r.url && r.locator && !r.live?.startsWith('https://housingaccountabilityproject.org/')){
   sources.push({url:r.url,label:r.locator});
 }
 const groups=sourceGroups(sources);
 const links=groups.map(group=>'<li><a href="'+escape(group.url)+'">'+sourceLabels(group.labels)+'</a></li>').join('');
 const periodInfo=(r.periodExplanation?'<p>'+escape(r.periodExplanation)+'</p>':'')+((r.knownDates||[]).length?'<h3>Known source / event dates</h3>'+r.knownDates.map(d=>'<p>'+escape(d)+'</p>').join(''):'');
 const noteItems=[...(r.context||[]),...(r.evidenceNotes||[])].map(n=>'<p>'+escape(n)+'</p>');
 const identifiers=r.type==='Questions'?[...new Set([...r.recordAliases,...r.related])].filter(v=>v!==r.readerId&&v!==r.id):r.related;
 const related=full&&identifiers.length?'<p><strong>Related IDs:</strong> '+escape(identifiers.join(' · '))+'</p>':'';
 const history=(r.historicalLinks||[]).map(u=>'<p>Historical URL, retained as text only: '+escape(u)+'</p>').join('');
 const publication=publicationUrl(r);
 const published=publication&&(!r.passage||!sources.some(source=>source.url===publication))?'<p><a href="'+escape(publication)+'">Published HAP record</a></p>':'';
 const keepTail=!full&&r.type==='Sources'&&!history&&Boolean(published)&&groups.length===1&&noteItems.length>0;
 const notes=noteItems.slice(0,keepTail?-1:undefined).join('');
 const sourceBlock='<h3>Sources and locators</h3><ul>'+links+'</ul>';
 const tail=keepTail?'<div style="break-inside:avoid;page-break-inside:avoid">'+noteItems.at(-1)+sourceBlock+published+'</div>':sourceBlock;
 return '<article class="print-record" '+(r.type==='Questions'?'data-question="'+escape(r.readerId)+'" ':'')+'data-record-key="'+escape(r.key)+'"><h2>'+escape(r.title)+'</h2><p>'+(r.id?'Record ID: '+escape(r.id)+' · ':'')+escape(r.region)+' · '+escape(r.type)+'</p><p>'+meta(r)+'</p><p>'+[r.stage,r.program].filter(Boolean).map(escape).join(' · ')+'</p>'+(r.lead?'<p>'+escape(r.lead)+'</p>':'')+(r.desc!==r.limit&&hasDescription(r,r.lead)?'<p>'+escape(r.desc)+'</p>':'')+(r.limit?'<p>'+(r.limit.startsWith('Limit:')?'':'<strong>Qualification:</strong> ')+escape(r.limit)+'</p>':'')+related+periodInfo+notes+tail+(full?publishedSections(r):'')+history+(keepTail?'':published)+'</article>';
}
function preparePrint(full) {
 const sheet=$('print-sheet');
 const record=!$('detail').hidden&&selectedRecord();
 const chosen=record?[{x:record}]:$('print-scope').value==='current'?visibleMatches:foundMatches;
 const summary=record?'1 record printed · '+escape(record.region):foundMatches.length+' matching records · '+chosen.length+' printed · '+escape(region.value||'All regions');
 const providerPrint=directory?.print(full,printRecord);
 sheet.innerHTML='<div class="print-controls"><button id="print-now" type="button">Print / Save PDF</button> <button id="close-print" type="button">Return to results</button></div><h1>Housing Accountability Project</h1>'+(providerPrint||('<h2>'+(full?'Full evidence':'Compact')+(record?' · Open record':' results')+'</h2><p>'+summary+'</p><p>Filters: '+[collectionLabel(),linked?.name,facet.value,program.value,type.value,year.value,stage.value,subject.value].filter(Boolean).map(escape).join(' · ')+'</p>'+(options?.includeTerms()?'<p>Search: “'+escape(q.value)+'”</p>':'')+'<p>Print prepared: '+escape(window.HAPSearchOptions?.preparedAt?.()||'')+'</p>'+((region.value&&window.HAP_UNIFIED_META?.researchSnapshots)?'<p>Research snapshot: '+escape(window.HAP_UNIFIED_META.researchSnapshots[region.value.startsWith('Phoenix')?'phoenix':'tucson']||'Not established')+' (historical baseline); this is not a last-updated date.</p>':'')+'<p>Public records with their periods and qualifications. '+(options?.includeTerms()?'Search terms included by choice.':'Search terms are omitted.')+' PDF text is not indexed.</p>'+chosen.map(m=>printRecord(m.x,full)).join('')));
 sheet.hidden=false;options?.showPrint(sheet);document.body.classList.add('printing-preview');
 $('print-now').onclick=()=>window.print();$('close-print').onclick=closePrint;
}
function openPrint(full){printReturnFocus=document.activeElement;printScroll=scrollY;preparePrint(full);$('print-now').focus({preventScroll:true});window.scrollTo({top:0,left:0,behavior:'instant'})}
function closePrint(){options?.leavePrint();document.body.classList.remove('printing-preview');$('print-sheet').hidden=true;$('print-sheet').replaceChildren();printReturnFocus?.focus({preventScroll:true});window.scrollTo({top:printScroll,behavior:'instant'})}
$('print-compact').onclick=()=>openPrint(false);$('print-full').onclick=()=>openPrint(true);
function movePage(nextPage){history.replaceState({...history.state,hapFilters:historyFilters()},'',location.href);pageNo=nextPage;history.pushState({...history.state,hapFilters:historyFilters()},'',location.href);render();$('list-title').focus({preventScroll:true});$('list-title').scrollIntoView({block:'start',behavior:'instant'})}
$('next').onclick=()=>movePage(pageNo+1);$('previous').onclick=()=>movePage(pageNo-1);
let directPrint=false;window.addEventListener('beforeprint',()=>{if($('print-sheet').hidden){printReturnFocus=document.activeElement;printScroll=scrollY;directPrint=true;preparePrint(true)}});window.addEventListener('afterprint',()=>{if(directPrint){directPrint=false;closePrint()}});

}
