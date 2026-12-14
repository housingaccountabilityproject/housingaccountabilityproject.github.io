
'use strict';
const rows=window.HAP_UNIFIED_RECORDS;
if (!Array.isArray(rows)) { const status=document.getElementById('count'); status.setAttribute('role','alert');status.textContent='Search could not load. Browse the public regional research pages using the navigation.';document.getElementById('search').hidden=true;document.getElementById('full-search').href=document.body.dataset.searchScope==='phoenix'?'https://housingaccountabilityproject.org/phoenix/records.html':'https://housingaccountabilityproject.org/evidence.html'; } else {
const $=id=>document.getElementById(id), q=$('q'), region=$('region'), type=$('type'), year=$('year'), program=$('program'), stage=$('stage'), facet=$('facet'), subject=$('subject');
const types=['Funding','Projects','Questions','Sources','Updates'], byKey=new Map(rows.map(r=>[r.key,r]));
const escape=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/(\d),(?=\d)/g,'$1').replace(/fy\s*(\d{4})/g,'$1').replace(/py\s*(\d{4})/g,'$1').replace(/[^a-z0-9]+/g,' ').trim();
const exactId=s=>norm(s).replace(/ /g,'');
const fillers=new Set(['the','what','where','how','is','was','are','on','in','for','of','a','and','did','do','show','me','spent','spend','find','much','money']);
const voc=s=>norm(s).split(' ').filter(Boolean).map(w=>({vouchers:'voucher',expenditure:'spending',expenditures:'spending',spend:'spending',spent:'spending',hcv:'voucher'}[w]||w)).filter(w=>!fillers.has(w));
const labels=[['Title',x=>x.title],['Record ID',x=>x.id],['Location',x=>x.place+' '+x.region],['Period',x=>x.period+' '+x.years.join(' ')],['Program',x=>x.program],['Amount or status',x=>x.lead+' '+x.stage],['Description',x=>x.desc+' '+x.limit],['Source details',x=>x.locator+' '+x.related.join(' ')],['Related search terms',x=>x.terms+' '+(x.evidenceNotes||[]).join(' ')+' '+(x.citations||[]).map(c=>c.label).join(' ')]];
const sets=rows.map(x=>({...x,match:labels.map(([label,fn])=>[label,voc(fn(x))])}));
const sourceTypes=['Audits','Plans & performance reports','Board & council records','Award tables & datasets','Notices','Certificates & inspections','Guidance'];
function replaceOptions(el,label,values,previous){el.replaceChildren(new Option(label,''));for(const v of values)el.add(new Option(v,v));el.value=values.includes(previous)?previous:'';return Boolean(previous&&!el.value)}
function updateFilters(announce=false,requested=null){
 const old=requested||{facet:facet.value,program:program.value,year:year.value,stage:stage.value,subject:subject.value};
 const inRegion=rows.filter(r=>!region.value||r.region===region.value);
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
 const funding=type.value==='Funding';$('stagewrap').hidden=!funding;
 const fundingRows=eligible.filter(r=>r.type==='Funding'&&(!year.value||(year.value==='__unindexed'?r.unknownPeriod:year.value==='__not_applicable'?r.notApplicable:r.years.includes(+year.value))));
 const stages=[...new Set(fundingRows.map(r=>r.stage).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 if(replaceOptions(stage,'All stages',funding?stages:[],old.stage))cleared.push('Funding stage');
 const questions=type.value==='Questions';$('subjectwrap').hidden=!questions;
 const topics=[...new Set(eligible.filter(r=>r.type==='Questions').flatMap(r=>r.facetValues||[]))].sort((a,b)=>a.localeCompare(b));
 if(replaceOptions(subject,'All subjects',questions?topics:[],old.subject))cleared.push('Question subject');
 if(announce)$('filter-notice').textContent=cleared.length?'Cleared incompatible selection'+(cleared.length===1?'':'s')+': '+cleared.join(', ')+'.':'Selections retained.';
}
let savedScroll=history.state?.hapScroll||0, returnKey=history.state?.hapReturnKey||'', cameFromList=Boolean(history.state?.hapFromList), foundMatches=[], pageNo=1, printReturnFocus, printScroll=0;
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
function match(x,tokens,raw,approx=false){
 if(!tokens.length) return {x,score:0,why:[]};
 if(x.id && exactId(x.id)===exactId(raw)) return {x,score:10000,why:['exact ID']};
 const hits=tokens.map(t=>x.match.filter(([_, words])=>words.some(w=>w===t||(/^[a-z]{4,}$/.test(t)&&w.startsWith(t)))).map(([label])=>label));
 const misses=hits.map((h,i)=>h.length?null:tokens[i]).filter(Boolean);
 if(misses.length){
  const title=voc(x.title);
  if(!approx||x.type!=='Projects'||misses.length!==1||!tokens.some(t=>title.includes(t))||!title.some(w=>near(misses[0],w)))return null;
  return {x,score:0,why:['close spelling in project name']};
 }
 const why=[...new Set(hits.flat())];return {x,score:hits.reduce((s,h)=>s+(h.includes('Title')?8:0)+(h.includes('Program')?4:0)+(h.includes('Period')?3:0)+1,0),why};
}
function filterSnapshot(){return {q:q.value,region:region.value,type:type.value,year:year.value,program:program.value,stage:stage.value,facet:facet.value,subject:subject.value,page:pageNo}}
function hash(){const p=new URLSearchParams(location.hash.slice(1));return p}
function link(key){const p=new URLSearchParams();if(key)p.set('record',key);return '#'+p.toString()}
const options=window.HAPSearchOptions?.register({surface:'unified-search',mount:document.querySelector('.panel'),state:filterSnapshot,restore:shared=>{applyFilters(shared);render()}});
function applyFilters(f){if(!f)return;for(const el of [q,region,type])if(typeof f[el.id]==='string'&&f[el.id].length<=4096)el.value=f[el.id];updateFilters(false,{facet:f.facet||'',program:f.program||'',year:f.year||'',stage:f.stage||'',subject:f.subject||''});pageNo=Number.isSafeInteger(f.page)&&f.page>0?f.page:1;}
function reset(){for(const el of [q,type,year,program,stage,facet,subject])el.value='';updateFilters();$('filter-notice').textContent='';options?.reset()}
function card({x,why}){
 return '<article class="card" data-record-key="'+escape(x.key)+'"><div class="row"><span class="badge">'+escape(x.type==='Sources'?'Source':x.type==='Projects'?'Project':x.type==='Questions'?'Question':x.type==='Updates'?'Update':'Funding')+'</span><span class="badge stage">'+escape(x.stage)+'</span></div><h3>'+escape(x.title)+'</h3><p class="meta">'+escape(x.place)+' · '+escape(x.period)+'</p><div class="hero-val">'+escape(x.lead)+'</div><p class="desc">'+escape(x.desc)+'</p>'+(why.length?'<p class="why"><strong>Matched:</strong> '+escape(why.slice(0,3).join(', '))+'</p>':'')+(x.id?'<p class="meta">'+escape(x.id)+'</p>':'')+'<a class="link" data-open="'+escape(x.key)+'" href="'+escape(link(x.key))+'">Read the record <span aria-hidden="true">→</span><span class="sr">: '+escape(x.title)+' · '+escape(x.place)+'</span></a></article>'
}
function render(){
 $('full-search').href=region.value==='Phoenix & Maricopa County'?'https://housingaccountabilityproject.org/phoenix/records.html':'https://housingaccountabilityproject.org/search-all.html';
 const raw=q.value.trim();
 const yearTerm=raw.match(/(?:^|\s)year:(unknown|(?:19|20)\d{2})(?=\s|$)/i);
 const searchRaw=yearTerm?raw.replace(yearTerm[0],' ').trim():raw;
 const phrases=[...searchRaw.matchAll(/[\"“]([^\"”]+)[\"”]/g)].map(m=>norm(m[1]));
 const fundingBrowse=norm(raw)==='funding';
 const range=/\b(20\d{2})\s*(?:[-–—/]|to)\s*(20\d{2}|\d{2})\b/i.exec(raw);
 const caperRange=range&&voc(raw).includes('caper')?range[1]+'/'+(range[2].length===2?range[1].slice(0,2)+range[2]:range[2]):'';
 const tokens=[...new Set(voc(caperRange?searchRaw.replace(range[0],''):searchRaw))], isId=/^(?:(?:fund-pub|phx-fund|q|f|bell)-[a-z0-9-]+)$/i.test(raw)||rows.some(r=>r.type==='Funding'&&exactId(r.id)===exactId(raw)), sourceId=/^(?:src-\d+|phx-[a-z0-9]+(?:-[a-z0-9]+)*-\d+)$/i.test(raw);
 const activeType=type.value;
 const searchRows=sets.filter(r=>(!yearTerm||(yearTerm[1].toLowerCase()==='unknown'?(r.type==='Funding'?Boolean(r.unknownPeriod):!r.years.length):r.years.includes(+yearTerm[1])))&&phrases.every(p=>norm([r.title,r.id,r.place,r.period,r.program,r.stage,r.lead,r.desc,r.limit,r.locator,r.terms].join(' ')).includes(p))&&(!region.value||r.region===region.value)&&(!activeType||r.type===activeType)&&(!year.value||(year.value==='__unindexed'?(r.type==='Funding'?Boolean(r.unknownPeriod):!r.years.length):year.value==='__not_applicable'?r.notApplicable:r.years.includes(+year.value)))&&(!facet.value||(r.filterSourceTypes||[]).includes(facet.value))&&(!program.value||(facet.value?(r.filterPairs||[]).some(p=>p[0]===facet.value&&p[1]===program.value):(r.filterPrograms||[]).includes(program.value)))&&(!subject.value||(r.facetValues||[]).includes(subject.value))&&(!stage.value||r.stage===stage.value)&&(!caperRange||norm([r.title,r.period,r.desc,r.limit,r.terms].join(' ')).includes(norm(range[0]))||((r.years||[]).includes(+range[1])&&(r.years||[]).includes(+(range[2].length===2?range[1].slice(0,2)+range[2]:range[2])))));
 const collect=(approx=false)=>searchRows.map(r=>fundingBrowse?{x:r,score:0,why:[]}:isId?(exactId(r.id)===exactId(raw)?{x:r,score:10000,why:['exact ID']}:null):sourceId?(exactId(r.id)===exactId(raw)||(r.related||[]).some(id=>exactId(id)===exactId(raw))?{x:r,score:exactId(r.id)===exactId(raw)?10000:100,why:['source ID']}:null):match(r,tokens,raw,approx)).filter(Boolean).sort((a,b)=>b.score-a.score||a.x.title.localeCompare(b.x.title));
 let found=collect(), close=false;
 if(!found.length&&!isId&&!sourceId&&!caperRange&&!fundingBrowse){found=collect(true);close=found.length>0}
 foundMatches=found; pageNo=Math.min(pageNo,Math.max(1,Math.ceil(found.length/6)));const visible=found.slice((pageNo-1)*6,pageNo*6);$('page-count').textContent='Page '+pageNo+' of '+Math.max(1,Math.ceil(found.length/6));$('previous').disabled=pageNo===1;$('next').disabled=pageNo*6>=found.length;$('pagination').hidden=!found.length; $('print-compact').disabled=$('print-full').disabled=!found.length;
 $('list-title').textContent=fundingBrowse?'Browse funding records':close?'Close matches':raw?'Search results':'Browse records';
 $('count').textContent=found.length+' of '+rows.length+' indexed records · '+(region.value||'All regions')+(raw?' · “'+raw+'”':'')+(fundingBrowse?' · Funding records only':'');
 $('groups').innerHTML=found.length?types.map(t=>{const v=visible.filter(r=>r.x.type===t);return v.length?'<section class="group"><h2>'+t+' · '+v.length+'</h2><div class="cards">'+v.map(x=>card(x)).join('')+'</div></section>':''}).join(''):'<div class="empty"><p>No indexed records match'+(region.value?' in '+escape(region.value):'')+' with these filters. A missing result does not establish whether a final report exists.</p><button class="plain" id="widen">Clear filters in this region</button></div>';
 const w=$('widen'); if(w)w.onclick=()=>{for(const el of [type,year,program,stage,facet,subject])el.value='';updateFilters();$('filter-notice').textContent='Filters cleared; search and region retained.';pageNo=1;render()};
}
function showRecord(x){
 $('list').hidden=true; $('detail').hidden=false;
 const relatives=rows.filter(y=>y.scope===x.scope && y.key!==x.key && (x.related.includes(y.id)||y.related.includes(x.id))).slice(0,40);
 $('detail').innerHTML='<div class="backrow"><button class="plain" id="back">← Back to results</button><button class="plain" id="copy">Copy record link</button><span id="copymsg" class="meta" role="status"></span></div><article class="record"><p class="kicker">'+escape(x.region)+' · '+escape(x.type)+'</p><h2 id="record-title" tabindex="-1">'+escape(x.title)+'</h2><p class="meta">'+escape(x.place)+' · '+escape(x.period)+'</p><span class="badge stage">'+escape(x.stage)+'</span><div class="hero-val">'+escape(x.lead)+'</div><p>'+escape(x.desc)+'</p><p class="limits"><strong>What the record does not establish:</strong> '+escape(x.limit)+'</p><div class="sourceblock"><h3>Source or evidence</h3><p>'+escape(x.locator)+'</p><a class="link" href="'+escape(x.url)+'" rel="noopener noreferrer">'+(x.url.endsWith('.xlsx')?'Open official workbook':'Open source or evidence')+' ↗</a>'+[...(x.citations||[]),...(x.extraSources||[]).map(c=>({url:c.url,label:c.id+' · '+c.locator}))].filter(c=>c.url&&c.url!==x.url).map(c=>'<p><a href="'+escape(c.url)+'">'+escape(c.label||'Source')+'</a></p>').join('')+'</div>'+(x.id||x.program?'<div class="block"><h3>Record details</h3><p>'+[x.id,x.program].filter(Boolean).map(escape).join(' · ')+'</p></div>':'')+(relatives.length?'<div class="block"><h3>Related records</h3><ul class="related">'+relatives.map(y=>'<li><a data-related="'+escape(y.key)+'" href="'+escape(link(y.key))+'">'+escape(y.title)+' · '+escape(y.id)+'</a></li>').join('')+'</ul></div>':'')+(x.live?'<p class="block"><a href="'+escape(x.live)+'" rel="noopener noreferrer">See on the current HAP site ↗</a></p>':'')+'</article>';
 $('back').onclick=()=>{if(cameFromList)history.back();else {history.replaceState({...history.state,hapFilters:filterSnapshot()},'',location.pathname+location.search);showList()}};
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);$('copymsg').textContent='Record link copied.'}catch{$('copymsg').textContent='Use your browser’s address bar to copy this preview location.'}};
 $('record-title').focus();window.scrollTo(0,0);
}
function showList(){
 $('detail').hidden=true; $('searcharea').hidden=false; $('list').hidden=false;render();
 if(returnKey) {const a=document.querySelector('[data-open="'+CSS.escape(returnKey)+'"]');if(a)a.focus({preventScroll:true});requestAnimationFrame(()=>window.scrollTo({top:savedScroll,behavior:'instant'}))}
 cameFromList=false;
}
function restore(){
 const shared=window.HAPSearchOptions?.incoming('unified-search');
 const navigationType=performance.getEntriesByType('navigation')[0]?.type;
 const f=(navigationType==='reload'?null:history.state?.hapFilters) || shared;
 for(const el of [q,region,type,year,program,stage,facet,subject])el.value='';updateFilters();pageNo=1;
 if(f)applyFilters(f);else {region.value=document.body.dataset.searchScope==='phoenix'?'Phoenix & Maricopa County':'Tucson & Pima County';updateFilters()}
 if(history.state?.hapReturnKey){savedScroll=history.state.hapScroll||0;returnKey=history.state.hapReturnKey;cameFromList=Boolean(history.state.hapFromList)}
 const x=byKey.get(hash().get('record'));if(x)showRecord(x);else showList();
}
$('search').onsubmit=e=>{e.preventDefault();pageNo=1;render()};
q.addEventListener('input',()=>{pageNo=1;if(norm(q.value)==='funding'&&type.value!=='Funding'){type.value='Funding';updateFilters(true);}if(!$('detail').hidden){$('detail').hidden=true;$('list').hidden=false}render()});
for(const el of [region,type,year,program,stage,facet,subject])el.onchange=()=>{if([region,type,facet,program,year].includes(el))updateFilters(true);pageNo=1;render()};
$('clear').onclick=()=>{reset();pageNo=1;render();q.focus()};
document.querySelectorAll('.eg').forEach(b=>b.onclick=()=>{if(norm(b.textContent)==='funding'){type.value='Funding';q.value='';updateFilters(true)}else q.value=b.textContent;pageNo=1;render();q.focus()});
document.addEventListener('click',e=>{const a=e.target.closest('a[data-open],a[data-related]');if(!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)return;e.preventDefault();const key=a.dataset.open||a.dataset.related;if(a.dataset.open){savedScroll=window.scrollY;returnKey=key;history.replaceState({...history.state,hapFilters:filterSnapshot(),hapScroll:savedScroll,hapReturnKey:key,hapFromList:false},'',location.pathname+location.search);history.pushState({...history.state,hapFilters:filterSnapshot(),hapScroll:savedScroll,hapReturnKey:key,hapFromList:true},'',link(key));cameFromList=true}else history.replaceState(null,'',link(key));showRecord(byKey.get(key))});
window.addEventListener('popstate',restore);restore();

function printRecord(r, full) {
 const sources=(r.citations||[{url:r.url,label:r.locator}]).concat((r.extraSources||[]).map(s=>({url:s.url,label:s.id+' · '+s.locator})));
 const links=sources.filter((s,i,a)=>s.url&&a.findIndex(x=>x.url===s.url)===i).map(s=>'<li><a href="'+escape(s.url)+'">'+escape(s.label||'Source')+'</a></li>').join('');
 const periodInfo=(r.periodExplanation?'<p>'+escape(r.periodExplanation)+'</p>':'')+((r.knownDates||[]).length?'<h3>Known source / event dates</h3>'+r.knownDates.map(d=>'<p>'+escape(d)+'</p>').join(''):'');
 const notes=(r.evidenceNotes||[]).map(n=>'<p>'+escape(n)+'</p>').join('');
 const related=full&&r.related.length?'<p><strong>Related IDs:</strong> '+escape(r.related.join(' · '))+'</p>':'';
 const history=(r.historicalLinks||[]).map(u=>'<p>Historical URL, retained as text only: '+escape(u)+'</p>').join('');
 return '<article class="print-record" data-record-key="'+escape(r.key)+'"><h2>'+escape(r.title)+'</h2><p>Record ID: '+escape(r.id)+' · '+escape(r.region)+' · '+escape(r.type)+'</p><p>'+escape(r.place)+' · '+escape(r.period)+'</p><p>'+escape(r.stage)+' · '+escape(r.program)+'</p><p>'+escape(r.lead)+'</p><p>'+escape(r.desc)+'</p><p><strong>Qualification:</strong> '+escape(r.limit)+'</p>'+related+periodInfo+notes+'<h3>Sources and locators</h3><ul>'+links+'</ul>'+history+(r.live?'<p><a href="'+escape(r.live)+'">Published HAP record</a></p>':'')+'</article>';
}
function preparePrint(full) {
 const sheet=$('print-sheet');const chosen=$('print-scope').value==='current'?foundMatches.slice((pageNo-1)*6,pageNo*6):foundMatches;
 sheet.innerHTML='<div class="print-controls"><button id="print-now" type="button">Print / Save PDF</button> <button id="close-print" type="button">Return to results</button></div><h1>Housing Accountability Project</h1><h2>'+(full?'Full evidence':'Compact')+' results</h2><p>'+foundMatches.length+' matching records · '+chosen.length+' printed · '+escape(region.value||'All regions')+'</p><p>Filters: '+[facet.value,program.value,type.value,year.value,stage.value,subject.value].filter(Boolean).map(escape).join(' · ')+'</p>'+(options?.includeTerms()?'<p>Search: “'+escape(q.value)+'”</p>':'')+'<p>Print prepared: '+escape(window.HAPSearchOptions?.preparedAt?.()||'')+'</p>'+((region.value&&window.HAP_UNIFIED_META?.researchSnapshots)?'<p>Research snapshot: '+escape(window.HAP_UNIFIED_META.researchSnapshots[region.value.startsWith('Phoenix')?'phoenix':'tucson']||'Not established')+' (historical baseline); this is not a last-updated date.</p>':'')+'<p>Public records with their periods and qualifications. '+(options?.includeTerms()?'Search terms included by choice.':'Search terms are omitted.')+' PDF text is not indexed.</p>'+chosen.map(m=>printRecord(m.x,full)).join('');
 sheet.hidden=false;options?.showPrint(sheet);document.body.classList.add('printing-preview');
 $('print-now').onclick=()=>window.print();$('close-print').onclick=closePrint;
}
function openPrint(full){printReturnFocus=document.activeElement;printScroll=scrollY;preparePrint(full);window.scrollTo({top:0,behavior:'instant'});$('print-now').focus()}
function closePrint(){options?.leavePrint();document.body.classList.remove('printing-preview');$('print-sheet').hidden=true;$('print-sheet').replaceChildren();printReturnFocus?.focus({preventScroll:true});window.scrollTo({top:printScroll,behavior:'instant'})}
$('print-compact').onclick=()=>openPrint(false);$('print-full').onclick=()=>openPrint(true);
function movePage(nextPage){history.replaceState({...history.state,hapFilters:filterSnapshot()},'',location.href);pageNo=nextPage;history.pushState({...history.state,hapFilters:filterSnapshot()},'',location.href);render();$('list-title').focus()}
$('next').onclick=()=>movePage(pageNo+1);$('previous').onclick=()=>movePage(pageNo-1);
let directPrint=false;window.addEventListener('beforeprint',()=>{if($('print-sheet').hidden){printReturnFocus=document.activeElement;printScroll=scrollY;directPrint=true;preparePrint(true)}});window.addEventListener('afterprint',()=>{if(directPrint){directPrint=false;closePrint()}});

}
