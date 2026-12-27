/* Organization identities are a separate directory. Records and evidence stay in Search. */
'use strict';
window.HAPProviderDirectory = function({rows,escape:esc,link,openPrint}) {
 const data=window.HAP_PROVIDER_REGISTRY, searchTitle=document.title;
 if (!data) return;
 const el=id=>document.getElementById(id);
 const root=el('providers'), main=el('main');
 const byKey=new Map(rows.map(r=>[r.key,r]));
 const roles={renewal_recipient:'HUD renewal recipient',esg_named:'Named ESG subrecipient or contractor',site_operator:'Site operator',approving_agency:'Approving agency',
   plan_proponent:'Plan revision proponent',reservation:'Named in a funding reservation',
   developer:'Project developer',county_draw:'Named in a County draw',
   selected_partner:'Selected leasing partner',center_operator:'Assistance center operator'};
 const programFor=(r,role)=>r.program||({county_draw:'County CDBG',center_operator:'Housing assistance',
   selected_partner:'Master leasing',developer:'Housing development'}[role])||r.title.split(':')[0];
 const relationshipId=e=>[e.provider,e.record,e.role].join('|');
 function qualification(item){
   if(item.roles.includes(roles.county_draw))return 'County CDBG activity '+item.activity+' is included in reported County spending. The draw does not establish a payment to this provider.';
   if(item.roles.includes(roles.center_operator))return 'Native American Connections runs the assistance center. Phoenix Rescue Mission operates the shelter units separately.';
   if(item.roles.includes(roles.selected_partner))return 'The City selected a partner. The reports do not establish an executed agreement or move-ins.';
   if(item.roles.includes(roles.developer))return item.r.terms.includes('UMOM Housing 9, LLC')?
      'UMOM New Day Centers developed the apartments. The HOME certificate names UMOM Housing 9, LLC separately.':
      'Native American Connections describes development and announced a supporting grant. Opening and operating results remain unverified.';
   if(item.roles.includes(roles.reservation))return 'The State listed a reservation. Execution and payment require separate evidence.';
   return '';
 }
 const supplemental=i=>data.publishedSources?.[i.r.key]||[];
 const roleNote=i=>qualification(i)?'<p>'+esc(qualification(i))+'</p>':'';
 const supportLinks=i=>supplemental(i).map(c=>'<a href="'+esc(c.url)+'">'+esc(c.label)+'</a>').join(' · ');
 const normalize=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const unique=xs=>[...new Set(xs)];
 const cutoff=new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(data.reviewedThrough));
 const organizations=data.providers.map(p=>{
   const records=new Map();
   for(const rel of data.links.filter(x=>x.provider===p.id && x.status==='verified')){
     const r=byKey.get(rel.record);
     if(!r)continue;
     if(!records.has(r.key)) records.set(r.key,{r,roles:[],pointers:[],relations:[],program:programFor(r,rel.role),
       period:rel.period==='record'?r.period.split(' · ')[0]:rel.period});
     const item=records.get(r.key);
     item.roles.push(roles[rel.role]);
     item.relations.push(relationshipId(rel));
     if(rel.role==='county_draw')item.activity=rel.event.split(':')[1];
     item.pointers=unique(item.pointers.concat(rel.evidence));
   }
   const items=[...records.values()];
   return {...p,items,regions:unique(items.map(i=>i.r.region)),roles:unique(items.flatMap(i=>i.roles))};
 });
 // Keep a skip-link activation inside the current bookmarked view.
 document.querySelector('a.skip[href="#main"]')?.addEventListener('click',event=>{
   if(!root.hidden){event.preventDefault();el('org-title').focus();el('org-title').scrollIntoView()}
 });
 const href=p=>'#provider='+encodeURIComponent(p.id);
 const count=n=>n+' linked record'+(n===1?'':'s');
 const label=(p,q)=>[p.id,p.name,...p.aliases].some(a=>normalize(a).includes(normalize(q)));
 const scopes=unique(organizations.flatMap(p=>p.regions)).sort();
 const opts=(all,values)=>'<option value="">'+all+'</option>'+values.map(v=>'<option>'+esc(v)+'</option>').join('');
 const metadata=p=>'<p class="org-alias">'+(p.aliases.includes('UMOM')?'Names in these records · ':'Also known as ')+p.aliases.map(esc).join(' · ')+'</p>';
 const regions=p=>p.regions.map(r=>'<span class="org-region">'+esc(r)+'</span>').join('');
 const initials=p=>'<span class="org-initial" aria-hidden="true">'+esc(p.aliases[0].length>4?p.aliases[0].split(' ').map(w=>w[0]).join(''):p.aliases[0])+'</span>';
 function compact(p){
   return '<article class="org-card">'+initials(p)+'<div class="org-name"><h2>'+esc(p.name)+'</h2>'+metadata(p)+
     '<div class="org-tags">'+regions(p)+'</div><p class="org-roles">'+p.roles.map(esc).join(' · ')+'</p></div>'+
     '<div class="org-action"><strong>'+count(p.items.length)+'</strong><a class="org-primary" href="'+href(p)+'">View funding &amp; outcomes <span aria-hidden="true">→</span></a></div></article>';
 }
 function backlinks(r){
   const found=organizations.filter(p=>p.items.some(i=>i.r.key===r.key));
   return found.length?'<p class="org-reciprocal">'+found.map(p=>'<a href="'+href(p)+'">Provider profile · '+esc(p.name)+'</a>').join(' · ')+'</p>':'';
 }
 function suggest(value,region,otherFilters){
   const matches=normalize(value).length>=3&&!otherFilters?organizations.filter(p=>label(p,value)&&(!region||p.regions.includes(region))):[];
   el('org-match').innerHTML=matches.length?'<p class="kicker">Organizations &amp; Providers</p>'+matches.map(compact).join(''):'';
 }
 let profile=null,visible=[],directoryState={q:'',region:''},profileState={},pages={};
 el('org-match').addEventListener('click',e=>{
   const a=e.target.closest('.org-primary');if(!a)return;
   const id=new URLSearchParams(a.hash.slice(1)).get('provider');
   pages[id]=0;profileState[id]=[el('region').value,'',''];
 });
 const regionOk=(p,region)=>!region||p.regions.includes(region);
 function bar(back,title){
   return '<div class="org-nav"><a href="'+back+'">← '+title+'</a><span>Coverage through '+esc(cutoff)+'</span></div>';
 }
 function directory(){
   root.innerHTML='<div class="shell org-inner">'+bar('#records','Search records')+
     '<p class="kicker">Research library</p><h1 id="org-title" tabindex="-1">Organizations &amp; Providers</h1>'+
     '<p class="org-lead">Find an organization and follow its roles across public records.</p>'+
     '<div class="org-directory-filters"><label>Organization name or alias<input type="search" id="org-q" autocomplete="off" placeholder="Try Community Bridges or CBI"></label>'+
     '<label>Region<select id="org-area">'+opts('All regions',scopes)+'</select></label></div>'+
     '<p id="org-total" role="status"></p><div id="org-results"></div>'+
     '<p class="org-hint">This directory covers reviewed links only. A missing organization or record does not mean there was no activity. <a href="#records">Search all records</a></p></div>';
   const q=el('org-q'),area=el('org-area');
   q.value=directoryState.q;area.value=directoryState.region;
   function update(){
     directoryState={q:q.value,region:area.value};
     const found=organizations.filter(p=>regionOk(p,area.value)&&(!q.value.trim()||(normalize(q.value)&&label(p,q.value))));
     el('org-total').textContent=found.length+' organization'+(found.length===1?'':'s');
     el('org-results').innerHTML=found.length?found.map(compact).join(''):'<p>No matching organization. Try a different name or region.</p>';
   }
   q.oninput=update;area.onchange=()=>{profileState={};pages={};update()};update();
 }
 const term=i=>i.r.period===i.period||i.r.period.startsWith(i.period+' · ')?i.r.period:i.period;
 function evidence(item){
   return item.pointers.map(ptr=>{
     const [kind,index]=ptr.split(':'),c=item.r[kind][index];
     return '<li><a rel="noopener noreferrer" href="'+esc(c.url)+'">'+esc((c.id?c.id+' · ':'')+(c.label||c.locator))+'</a></li>';
   }).join('')+supplemental(item).map(c=>'<li><a href="'+esc(c.url)+'">'+esc(c.label)+'</a></li>').join('');
 }
 const isAward=i=>i.roles.includes(roles.renewal_recipient);
 const isPSH=i=>isAward(i)&&/\bPSH\b/.test(i.r.desc);
 const project=i=>isAward(i)?i.r.desc:i.roles.includes(roles.reservation)?i.r.desc.split(';')[0]:i.r.title;
 const pshNote='Permanent Supportive Housing (PSH) project numbers are labels. They do not count households or units.';
 const extra=(s)=>'<span class="org-sr"> for '+esc(s)+'</span>';
 function row(i){
   const r=i.r,title=project(i),operator=i.roles.includes(roles.site_operator);
   const context=!isAward(i)&&r.desc&&r.desc!==profile.name?'<p>'+esc(r.desc)+'</p>':'';
   const contextRole=i.roles.some(s=>[roles.county_draw,roles.center_operator,roles.selected_partner,roles.developer].includes(s));
   const basis=operator?'Agreement cap · '+i.roles.join(' / '):contextRole?
     (i.activity?'County CDBG draw · activity '+i.activity:i.roles.join(' / ')):r.stage;
   const timing=operator?i.period+' · '+r.stage:contextRole&&!i.activity?r.stage:i.period;
   return '<article class="org-row" data-linked="'+esc(r.key)+'" data-relationship="'+esc(i.relations.join(' '))+'">'+
     '<div class="org-row-head"><h3>'+esc(title)+'</h3>'+(r.lead?'<strong class="org-value">'+esc(r.lead)+'</strong>':'')+'</div>'+
     '<div class="org-meta"><p class="org-stage">'+esc(basis)+'</p>'+
     '<p>'+esc(timing)+'</p><p>'+esc(r.region)+'</p></div>'+
     '<div class="org-row-links"><a href="'+esc(link(r.key))+'">Open record'+extra(title)+' <span aria-hidden="true">→</span></a></div>'+
     '<details class="org-proof"><summary>Evidence ('+(i.pointers.length+supplemental(i).length)+')'+extra(title)+'</summary>'+
     '<div class="org-notes"><p><strong>'+esc(i.roles.join(' / '))+'</strong> · '+esc(term(i))+'</p>'+roleNote(i)+context+
     '<p class="org-limit">'+esc(r.limit.replace('Inc.. ','Inc. '))+'</p>'+
     '<p><a href="'+esc(r.live)+'">Published section · '+esc(r.id)+'</a></p>'+
     '<h4>Sources and locators</h4><ul>'+evidence(i)+'</ul></div></details></article>';
 }
 const gaps=[
   ['Expenditures & payments','These records do not verify a provider payment, federal outlay or audited expenditure for the linked activity. An award or agreement cap is a different measure. Missing payment information does not mean zero.'],
   ['Performance & outcomes','The linked records do not establish how many people received services, moved into housing or stayed housed. Capacity cannot show how many people were served.'],
   ['Open questions & evidence','What did the provider receive and spend for each agreement or award? Which aggregate outcomes cover the same project and period? Check the evidence under each record for the issuing agency, original document and locator.']
 ];
 function overview(p){
   const parts=[];
   if(p.roles.includes(roles.renewal_recipient))parts.push('HUD names this organization as a Continuum of Care renewal recipient. Each project counts once, even when both a round announcement and a project summary list it.');
   if(p.roles.includes(roles.esg_named))parts.push('The Emergency Solutions Grants (ESG) form lists subrecipients and contractors together. It does not specify which role applies here.');
   for(const item of p.items.filter(i=>i.roles.includes(roles.site_operator))) {
     parts.push(item.r.place.split(' / ').at(-1)+' identifies '+p.aliases[0]+' as the operator of '+item.program+'. The County and City approvals cover one agreement cap. They do not show a payment to the operator.');
   }
   if(p.roles.includes(roles.plan_proponent))parts.push('The Mainstream notice concerns a proposed plan revision. It does not open a waitlist.');
   if(p.roles.includes(roles.county_draw))parts.push('The County report identifies two activities on one source card. Each organization is linked only to its own activity.');
   if(p.roles.includes(roles.reservation))parts.push('The State reservation list identifies proposed funding. It does not verify a payment.');
   if(p.roles.includes(roles.center_operator))parts.push('The assistance center and shelter have separate operators.');
   if(p.roles.includes(roles.selected_partner))parts.push('The City reported its choice of partner while the contract was still being finalized.');
   return parts.join(' ');
 }
 const pageSize=5;
 function expanded(p){
   const select=(id,title,prop)=>'<label>'+title+'<select id="'+id+'">'+opts('All '+title.toLowerCase()+'s',unique(p.items.map(prop)).sort())+'</select></label>';
   const mixed=p.items.some(i=>i.r.type!=='Funding'&&!i.roles.includes(roles.site_operator));
   const shortcuts=[['funding',mixed?'Records':'Funding'],['services','Projects'],['payments','Payments'],['outcomes','Outcomes'],['questions','Open questions']];
   const head=(id,title)=>'<h2 tabindex="-1" id="org-'+id+'">'+esc(title)+'</h2>';
   const jump=([id,title])=>'<button type="button" data-jump="org-'+id+'" aria-controls="org-'+id+'">'+title+'</button>';
   root.innerHTML='<div class="shell org-inner org-profile">'+
     '<div class="org-top"><a href="#providers">← Providers</a><details id="org-print-options"><summary>Print options</summary>'+
     '<p id="org-print-note"></p><div class="org-tools"><button class="plain" id="org-short">Compact print</button><button class="plain" id="org-full">Full evidence print</button></div></details></div>'+
     '<section class="org-overview" aria-label="Overview">'+
     '<div class="org-heading">'+initials(p)+'<div><p class="kicker">'+p.items.length+' verified record link'+(p.items.length===1?'':'s')+'</p><h1 id="org-title" tabindex="-1">'+esc(p.name)+'</h1>'+metadata(p)+'</div></div>'+
     '<div class="org-tags">'+regions(p)+'</div>'+
     '<div class="org-status"><div><strong>Payments</strong> Unverified</div><div><strong>Outcomes</strong> Unverified</div>'+
     '<p>Missing evidence does not mean zero.</p></div></section>'+
     '<nav class="org-quick" aria-label="Jump to a profile section">'+shortcuts.map(jump).join('')+'</nav>'+
     '<p class="org-asof">Coverage through '+esc(cutoff)+'</p>'+
     '<section class="org-funding" aria-labelledby="org-funding">'+head('funding',mixed?'Funding & other records':'Funding & contracts')+
     '<p class="org-caution">'+(mixed?'The role and stage apply only to the listed record. Awards and other amounts cannot be added together.':'Awards and caps cover different stages and periods. They cannot be added together.')+'</p>'+
     '<details id="org-filter-panel"><summary>Filter records<span id="org-applied"></span></summary><div class="org-filters">'+
     select('org-region','Region',i=>i.r.region)+select('org-program','Program',i=>i.program)+select('org-period','Period',i=>i.period)+
     '<button class="plain" id="org-reset">Reset filters</button></div></details>'+
     '<p id="org-showing" role="status" tabindex="-1"></p><p class="org-psh" id="org-psh" hidden>'+pshNote+'</p>'+
     '<div id="org-items"></div><div id="org-pages" hidden><button class="plain" id="org-prev">Previous</button><span></span><button class="plain" id="org-next">Next</button></div></section>'+
     '<section class="org-services" aria-labelledby="org-services">'+head('services','Projects & services')+
     '<div id="org-projects"></div><details class="org-roles-note"><summary>How the roles were verified</summary><p>'+esc(overview(p))+'</p></details></section>'+
     '<div class="org-gaps">'+gaps.map(([h,t],k)=>'<section>'+head(shortcuts[k+2][0],h)+'<p>'+esc(t)+'</p></section>').join('')+'</div>'+
     '<div class="org-foot"><button class="plain" data-jump="org-title">Back to overview ↑</button><a href="#records">Search records</a>'+
     '<a href="'+href(p)+'">Permanent profile link</a></div></div>';
   const fields=['org-region','org-program','org-period'].map(el);
   const saved=profileState[p.id]||[directoryState.region,'',''];
   let offset=0;
   function focus(id){
     const h=el(id);
     h.focus({preventScroll:true});
     if(id==='org-title')window.scrollTo({top:0,behavior:'instant'});
     else h.scrollIntoView({block:'start',behavior:'instant'});
   }
   function display(){
     pages[p.id]=offset;
     const items=visible.slice(offset,offset+pageSize),paged=visible.length>pageSize;
     const info=paged?(offset+1)+'–'+(offset+items.length)+' of '+visible.length+' matches':visible.length+' of '+count(p.items.length);
     el('org-showing').textContent='Showing '+info;
     el('org-psh').hidden=!items.some(isPSH);
     el('org-items').innerHTML=items.length?items.map(row).join(''):'<p>No linked records match these filters. <button class="plain" id="org-clear">Reset filters</button></p>';
     if(!items.length)el('org-clear').onclick=()=>{el('org-filter-panel').open=true;el('org-reset').click()};
     el('org-pages').hidden=!paged;
     el('org-pages').querySelector('span').textContent=(1+offset/pageSize)+' / '+Math.ceil(visible.length/pageSize);
     el('org-prev').disabled=!offset;el('org-next').disabled=offset+pageSize>=visible.length;
     const programs=unique(items.map(i=>i.program));
     el('org-projects').innerHTML=(paged?'<p>Projects on this page · '+info+'</p>':'')+(items.some(isPSH)?'<p>'+pshNote+'</p>':'')+(programs.map(pr=>{
       const list=items.filter(i=>i.program===pr);
       return '<p><strong>'+esc(pr==='ESG'?'Emergency Solutions Grants (ESG)':pr)+'</strong> '+list.map(i=>'<a href="'+esc(link(i.r.key))+'">'+esc(project(i))+'</a>').join(' · ')+'</p>';
     }).join('')||'<p>No projects in this selection.</p>');
   }
   function update(restore=false){
     const [area,program,period]=profileState[p.id]=fields.map(f=>f.value);
     const selected=[area,program,period].filter(Boolean);
     el('org-applied').textContent=selected.length?' · '+selected.join(' · '):'';
     visible=p.items.filter(i=>(!area||area===i.r.region)&&(!program||program===i.program)&&(!period||period===i.period));
     offset=restore&&pages[p.id]<visible.length?pages[p.id]:0;display();
     el('org-short').disabled=el('org-full').disabled=!visible.length;
     el('org-print-note').textContent=visible.length?'Print all '+visible.length+' matching record'+(visible.length===1?'':'s')+'.':'No matching records to print.';
   }
   fields.forEach((f,i)=>{f.value=saved[i];f.onchange=()=>update()});
   el('org-prev').onclick=()=>{offset-=pageSize;display();focus('org-showing')};
   el('org-next').onclick=()=>{offset+=pageSize;display();focus('org-showing')};
   el('org-reset').onclick=()=>{fields.forEach(f=>f.value='');update();fields[0].focus()};
   root.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>focus(b.dataset.jump));
   root.querySelector('.org-profile').onkeydown=e=>{
     const d=e.target.closest('details');
     if(e.key==='Escape'&&d?.open){e.stopPropagation();d.open=false;d.querySelector('summary').focus()}
   };
   el('org-short').onclick=()=>openPrint(false);el('org-full').onclick=()=>openPrint(true);update(true);
 }
 function route(params){
   const id=params.get('provider'),active=params.has('providers')||id!==null;
   profile=id?organizations.find(p=>p.id===id):null;
   if(!active&&!main.classList.contains('org-active'))return false;
   main.classList.toggle('org-active',active);root.hidden=!active;
   if(!active){document.title=searchTitle;root.replaceChildren();if(params.has('records')){el('q').focus();window.scrollTo(0,0)}return false}
   if(profile)expanded(profile);else if(id!==null)root.innerHTML='<div class="shell org-inner"><h1 id="org-title" tabindex="-1">Unknown organization</h1><a href="#providers">Browse organizations</a></div>';else directory();
   document.title=el('org-title').textContent+' | Housing Accountability Project';
   el('org-title').focus({preventScroll:true});window.scrollTo(0,0);return true;
 }
 function compactSources(i){
   return i.pointers.map(ptr=>{
     const [kind,index]=ptr.split(':'),s=i.r[kind][index],label=s.label||s.locator;
     const page=label.match(/PDF (?:page |pp?\. ?)[0-9–-]+/i);
     let title=s.id||label.split(' · ')[0].split(',')[0];
     if(isAward(i)&&!s.id)title='HUD '+(label.match(/Round \d+/)||['award'])[0];
     if(i.roles.includes(roles.esg_named))title='Phoenix CAPER';
     if(i.roles.includes(roles.reservation))title='State reservation list';
     if(i.roles.includes(roles.county_draw))title='County CAPER';
     if(i.roles.includes(roles.developer))title='Project source';
     if(i.roles.includes(roles.plan_proponent))title='ABC notice';
     if(title==='City approval and agreement materials')title='City bulletin';
     if(title==='County approval')title=label.split(',')[0];
     return '<a href="'+esc(s.url)+'">'+esc(title+(page?' '+page[0].replace('PDF page ','p. ').replace('PDF ',''):''))+'</a>';
   }).join(' · ');
 }
 function print(full,printRecord){
   if(root.hidden)return '';
   if(!profile)return '<h2>Organizations &amp; Providers</h2>'+el('org-results').innerHTML;
   const p=profile;
   const selection=['org-region','org-program','org-period'].map(id=>el(id).selectedOptions[0].text).join(' · ');
   const records=visible.map(i=>{
     const r=i.r;
     if(full)return '<div class="org-print-entry"><strong>'+esc(i.roles.join(' / '))+'</strong>'+roleNote(i)+printRecord(r,true)+(supplemental(i).length?'<p>'+supportLinks(i)+'</p>':'')+'</div>';
     return '<article class="org-brief"><b>'+esc(project(i)+(r.lead?' · '+r.lead:''))+'</b> · '+esc(r.region)+
       '<br>'+esc(r.stage+' · '+i.period)+'<br>'+esc(i.roles.join(' / '))+' · '+esc(r.limit.replace('Inc.. ','Inc. '))+
       '<br><a href="'+esc(r.live)+'">'+esc(r.id)+'</a> · '+compactSources(i)+(supplemental(i).length?' · '+supportLinks(i):'')+roleNote(i)+'</article>';
   }).join('');
   return '<div class="org-print"><h2>'+esc(p.name)+' · '+(full?'Full evidence':'Compact')+'</h2><p>'+esc(p.id+' · '+p.aliases.join(' / ')+' · Showing '+visible.length+' of '+count(p.items.length)+' · '+cutoff)+'</p><p>'+esc(selection)+'</p>'+
     (visible.some(isPSH)?'<p>'+pshNote+'</p>':'')+(full?'<p>'+esc(overview({...p,items:visible,roles:unique(visible.flatMap(i=>i.roles))}))+'</p>':'')+records+
     '<p>No combined total. Missing evidence does not mean zero. Payment, spending and outcomes are unverified for these records.</p>'+(full?gaps.map(([h,t])=>'<h3>'+esc(h)+'</h3><p>'+esc(t)+'</p>').join(''):'')+'</div>';
 }
 return {route,backlinks,suggest,print};
};
