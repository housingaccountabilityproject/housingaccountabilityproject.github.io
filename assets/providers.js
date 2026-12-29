/* Organization identities are a separate directory. Records and evidence stay in Search. */
'use strict';
window.HAPProviderDirectory = function({rows,escape:esc,link,openPrint}) {
 const data=window.HAP_PROVIDER_REGISTRY, searchTitle=document.title;
 if (!data) return;
 const reviewed=window.HAP_PROVIDER_OVERVIEWS;
 if(!reviewed || reviewed.reviewedThrough!==data.reviewedThrough || reviewed.profiles.length!==data.providers.length)throw Error('Reviewed provider overview missing or out of date');
 const detailById=new Map(reviewed.profiles.map(p=>[p.id,p]));
 if(detailById.size!==data.providers.length || data.providers.some(p=>detailById.get(p.id)?.name!==p.name))throw Error('Provider overview identity mismatch');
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
   if(item.view?.note)return item.view.note;
   if(item.roles.includes(roles.county_draw))return 'County CDBG activity '+item.activity+' is included in reported County spending. The draw does not establish a payment to this provider.';
   if(item.roles.includes(roles.center_operator))return 'Native American Connections runs the assistance center. Phoenix Rescue Mission operates the shelter units separately.';
   if(item.roles.includes(roles.selected_partner))return 'The City selected a partner. The reports do not establish an executed agreement or move-ins.';
   if(item.roles.includes(roles.developer))return item.r.terms.includes('UMOM Housing 9, LLC')?
      'UMOM New Day Centers developed the apartments. The HOME certificate names UMOM Housing 9, LLC separately.':
      'Native American Connections describes development and announced a supporting grant. Opening and operating results remain unverified.';
   if(item.roles.includes(roles.reservation))return 'The State listed a reservation. Execution and payment require separate evidence.';
   return '';
 }
 const edgeById=new Map(data.links.map(e=>[relationshipId(e),e]));
 const supplemental=i=>{
   if(!i.view?.mapped)return data.publishedSources?.[i.r.key]||[];
   const refs=i.relations.flatMap(id=>edgeById.get(id).evidence.map(pointer=>{
     const [kind,index]=pointer.split(':');
     if(kind!=='roleSources')throw Error('Mapped relationship requires role source pointers');
     const ref=data.roleSources[i.r.key]?.[Number(index)];
     if(!ref)throw Error('Missing mapped relationship source');
     return ref;
   }));
   return [...new Map(refs.map(ref=>[JSON.stringify(ref),ref])).values()];
 };
 const roleNote=i=>qualification(i)?'<p>'+esc(qualification(i))+'</p>':'';
 const supportLinks=i=>supplemental(i).map(c=>'<a href="'+esc(c.url)+'">'+esc(c.label)+'</a>').join(' · ');
 const normalize=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const unique=xs=>[...new Set(xs)];
 const cutoff=new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(data.reviewedThrough));
 const {byRelationship,questionIndex}=data.accountability;
 const categories={all:'All records',funding:'Funding',projects:'Projects',payments:'Payments',outcomes:'Outcomes',questions:'Open questions'};
 const decisions=i=>i.relations.map(id=>byRelationship[id]);
 const questionsFor=i=>unique(decisions(i).flatMap(a=>a.questions));
 const questionKeys=items=>unique(items.flatMap(questionsFor));
 const applies=(i,mode)=>mode==='all'||(mode==='questions'?questionsFor(i).length>0:
   decisions(i).some(a=>mode==='payments'?a.spendingContext:a.categories.includes(mode)));
 const areaFor=i=>i.region||i.r.region;
 const mapped=p=>p.items.some(i=>i.view?.mapped);
 const organizations=data.providers.map(p=>{
   const records=new Map();
   for(const rel of data.links.filter(x=>x.provider===p.id && x.status==='verified')){
     const r=byKey.get(rel.record);
     if(!r)continue;
     if(!records.has(r.key)) records.set(r.key,{r,roles:[],pointers:[],relations:[],program:programFor(r,rel.role),
       period:rel.period==='record'?r.period.split(' · ')[0]:rel.period});
     const item=records.get(r.key);
     const view=byRelationship[relationshipId(rel)];
     if(view.label)item.view=view;
     if(view.mapped){
       item.period=view.period;
       item.region=view.region;
       item.program=r.program||view.label;
     }
     item.roles.push(view.roleLabel||roles[rel.role]);
     item.relations.push(relationshipId(rel));
     if(rel.role==='county_draw')item.activity=rel.event.split(':')[1];
     if(!view.mapped)item.pointers=unique(item.pointers.concat(rel.evidence));
   }
   const items=[...records.values()];
   return {...p,items,regions:unique(items.map(areaFor)),roles:unique(items.flatMap(i=>i.roles))};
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
 const metadata=p=>!p.aliases.length?'':'<p class="org-alias">'+(mapped(p)||p.aliases.includes('UMOM')||p.id==='ORG-AZ-PRIMAVERA'?'Names in these records · ':'Also known as ')+p.aliases.map(esc).join(' · ')+'</p>';
 const regions=p=>p.regions.map(r=>'<span class="org-region">'+esc(r)+'</span>').join('');
 function publicOverview(p,printing=false){
   const info=detailById.get(p.id);
   const line=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>';
   const text=x=>esc(x||'Not independently verified');
   const address=info.addressStatus==='safety_withheld'?'Withheld for location safety':
     info.addressStatus==='not_verified'?'Administrative or mailing address not independently verified':
     (info.addressStatus==='affiliate_contact'?'Affiliate contact · ':info.addressStatus==='partial'?'Partial address · ':'')+
     (info.addressLabel?info.addressLabel+' · ':'')+info.administrativeAddress;
   const phone=info.phone?'<a href="tel:'+esc(info.phone.replace(/[^+\d]/g,''))+'">'+esc(info.phone)+'</a>'+
     (info.phoneStatus==='affiliate_contact'?' · affiliate contact':''):'Phone not independently verified';
   const website=info.website?'<a href="'+esc(info.website)+'" rel="noopener noreferrer">Official website</a>':'Independent website not verified';
   const email=info.generalEmail?'<a href="mailto:'+esc(info.generalEmail)+'">'+esc(info.generalEmail)+'</a>':'No verified general inbox';
   return '<section class="org-facts" aria-labelledby="'+(printing?'org-facts-print-title':'org-facts-title')+'"><h2 id="'+(printing?'org-facts-print-title':'org-facts-title')+'">Organization overview</h2><dl>'+
     line('Organization type',text(info.organizationType))+line('Purpose',text(info.purpose))+
     line('Service area',text(info.serviceArea))+line('Public administrative or mailing address',esc(address))+
     line('General phone',phone)+line('Website',website)+line('General inbox',email)+
     line('Official contact or identity source','<a href="'+esc(info.contactOrIdentitySource)+'" rel="noopener noreferrer">Open official source</a>')+
     (info.additionalSource?line('Additional source','<a href="'+esc(info.additionalSource)+'" rel="noopener noreferrer">Open supporting source</a>'):'')+
     '</dl><p class="org-facts-note">'+esc(info.notes)+' General contact is not housing intake. Verified '+esc(info.verifiedDate)+'.</p></section>';
 }
 const initials=p=>'<span class="org-initial" aria-hidden="true">'+esc(mapped(p)?p.name.split(' ').slice(0,3).map(w=>w[0]).join(''):!p.aliases.length?p.name.split(' ').slice(0,3).map(w=>w[0]).join(''):p.id==='ORG-AZ-ADOH'?'AZ':p.aliases[0].length>4?p.aliases[0].split(' ').map(w=>w[0]).join(''):p.aliases[0])+'</span>';
 function compact(p){
   return '<article class="org-card">'+initials(p)+'<div class="org-name"><h2>'+esc(p.name)+'</h2>'+metadata(p)+
     '<div class="org-tags">'+regions(p)+'</div><p class="org-roles">'+p.roles.map(esc).join(' · ')+'</p></div>'+
     '<div class="org-action"><strong>'+count(p.items.length)+'</strong><a class="org-primary" href="'+href(p)+'">View funding &amp; outcomes <span aria-hidden="true">→</span></a></div></article>';
 }
 function backlinks(r){
   const found=organizations.filter(p=>p.items.some(i=>i.r.key===r.key||questionsFor(i).includes(r.key)));
   return found.length?'<p class="org-reciprocal">'+found.map(p=>'<a href="'+href(p)+(questionIndex[r.key]?'&amp;view=questions':'')+'">'+(questionIndex[r.key]?'Related project · ':'Provider profile · ')+esc(p.name)+'</a>').join(' · ')+'</p>':'';
 }
 function suggest(value,region,otherFilters){
   const matches=normalize(value).length>=3&&!otherFilters?organizations.filter(p=>label(p,value)&&(!region||p.regions.includes(region))):[];
   el('org-match').innerHTML=matches.length?'<p class="kicker">Organizations &amp; Providers</p>'+matches.map(compact).join(''):'';
 }
 let profile=null,visible=[],directoryState={q:'',region:''},profileState={},pages={},modes={},eligible=[];
 el('org-match').addEventListener('click',e=>{
   const a=e.target.closest('.org-primary');if(!a)return;
   const id=new URLSearchParams(a.hash.slice(1)).get('provider');
   modes[id]='all';pages[id]=0;profileState[id]=[el('region').value,'',''];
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
   q.oninput=update;area.onchange=()=>{profileState={};pages={};modes={};update()};update();
 }
 const term=i=>i.view?.mapped?i.period:i.r.period===i.period||i.r.period.startsWith(i.period+' · ')?i.r.period:i.period;
 function evidence(item){
   return item.pointers.map(ptr=>{
     const [kind,index]=ptr.split(':'),c=item.r[kind][index];
     return '<li><a rel="noopener noreferrer" href="'+esc(c.url)+'">'+esc((c.id?c.id+' · ':'')+(c.label||c.locator))+'</a></li>';
   }).join('')+supplemental(item).map(c=>'<li><a href="'+esc(c.url)+'">'+esc(c.label)+'</a></li>').join('');
 }
 const isAward=i=>i.roles.includes(roles.renewal_recipient);
 const isPSH=i=>isAward(i)&&/\bPSH\b/.test(i.r.desc);
 const sister=i=>i.r.key==='tucson:tucson:funding-explorer.html#tuc-d16-shtf-26-sister';
 const project=i=>i.view?i.view.label:sister(i)?'Overnight Shelter Operations':isAward(i)?i.r.desc:i.roles.includes(roles.reservation)?i.r.desc.split(';')[0]:i.r.title;
 const pshNote='Permanent Supportive Housing (PSH) project numbers are labels. They do not count households or units.';
 const extra=(s)=>'<span class="org-sr"> for '+esc(s)+'</span>';
 function linkedItem(i,printing=false,full=false){
   const r=i.r,title=project(i),role=i.view.roleLabel;
   const amount=i.relations.some(id=>id.endsWith('|state_pass_through'))?'':r.lead;
   const facts='<p class="org-stage">'+esc(role)+'</p><p>'+esc(r.stage)+'</p><p>'+esc(i.period)+' · '+esc(areaFor(i))+'</p>';
   const route='<a href="'+esc(r.live)+'">'+esc(r.id||r.title)+'</a>';
   const info=roleNote(i);
   if(printing){
     const refs=full?'<h4>Sources and locators</h4><ul>'+evidence(i)+'</ul>':supportLinks(i);
     const detail=full?'<p>Record scope · '+esc(r.region)+' · '+esc(r.key)+'</p>':'';
     return '<article class="'+(full?'org-print-entry':'org-brief')+'"><b>'+esc(title+(amount?' · '+amount:''))+'</b>'+facts+
       info+detail+'<p>'+esc(i.view.categories.map(k=>categories[k]).join(' · '))+'</p><p>'+route+'</p>'+refs+'</article>';
   }
   return '<article class="org-row" data-linked="'+esc(r.key)+'" data-relationship="'+esc(i.relations.join(' '))+'">'+
     '<div class="org-row-head"><h3>'+esc(title)+'</h3>'+(amount?'<strong class="org-value">'+esc(amount)+'</strong>':'')+'</div>'+
     '<div class="org-meta">'+facts+'</div>'+info+
     '<div class="org-row-links"><a href="'+esc(link(r.key))+'">Open record'+extra(title)+' <span aria-hidden="true">→</span></a></div>'+
     '<details class="org-proof"><summary>Evidence ('+supplemental(i).length+')'+extra(title)+'</summary>'+
     '<div class="org-notes"><p>Original source or section · '+route+'</p><h4>Sources and locators</h4><ul>'+evidence(i)+'</ul></div></details></article>';
 }
 function row(i){
   const r=i.r,title=project(i),operator=i.roles.includes(roles.site_operator);
   if(i.view?.mapped)return linkedItem(i);
   const context=!i.view&&!sister(i)&&!isAward(i)&&r.desc&&r.desc!==profile.name?'<p>'+esc(r.desc)+'</p>':'';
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
 const descriptions={
   all:'Each record appears once here. Categories overlap. Do not add amounts across stages or periods.',
   funding:'Check the stage on each record. A reservation, an award and an agreement cap mean different things. None proves payment.',
   projects:'Named projects, programs and services. A program listing alone cannot establish facility-level results.',
   payments:'Provider payments remain unverified. Look for a dated disbursement with a payee, or a separate audited expenditure or federal outlay for the same activity.',
   outcomes:'No verified provider outcomes in this selection. Move-ins, exits and retention need a defined group, a denominator and a reporting period. Capacity and project labels cannot supply those results.',
   questions:'Only published questions tied to the selected projects appear here. A project question makes no finding about its developer.'
 };
 function questionPanel(items,printing=false){
   return questionKeys(items).map(key=>{
     const q=byKey.get(key),ref=questionIndex[key];
     const titles=items.filter(i=>questionsFor(i).includes(key)).map(project);
     return '<article class="org-inquiry"><strong>'+esc(ref.id)+' · '+esc(ref.status)+'</strong>'+
       '<h3>'+esc(q.title)+'</h3><p>'+esc(titles.join(' / '))+'</p><p>'+esc(q.stage)+'</p>'+
       '<p>'+esc(ref.needed)+'</p><p><a href="'+esc(printing?q.live:link(key))+'">'+(printing?'Published question':'Open question record')+'</a> · '+
       '<a href="'+esc(ref.tracker)+'">Question tracker</a></p></article>';
   }).join('');
 }
 function contextNote(i){
   const context=decisions(i).find(a=>a.spendingContext)?.spendingContext;
   if(!context)return '';
   if(context==='role_context')return '';
   if(context==='state_report')return '<p class="org-context">ADOH reports state expenditure. The report does not establish that ADOH paid or received cash.</p>';
   const label=context==='county_draw'?'County draw · activity '+i.activity:
     'Project expenditure reported by the recipient through March 31, 2026';
   return '<p class="org-context">'+esc(label)+'. Provider receipt is unverified.</p>';
 }
 function overview(p){
   if(p.items[0]?.view?.mapped)return 'Each role applies only to the linked record and period. Regions describe records. A shared report does not establish that the organization received the funds or delivered every service described.';
   if(p.items[0]?.view)return p.items.length===1?p.items[0].view.note:'The state reports these records. Regions describe the records. They do not establish the service area, the payee or a housing outcome.';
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
 function guide(p,mode){
   if(!mapped(p))return descriptions[mode];
   if(mode==='payments')return 'Check whether the source reports an expense, invoice, draw or disbursement. These measures do not by themselves prove receipt.';
   if(mode==='outcomes')return 'Read each measure with its period and population. Service counts, referrals and occupancy do not establish housing retention.';
   return descriptions[mode];
 }
 function status(p){
   if(!mapped(p))return '<div><strong>Payments</strong> Unverified</div><div><strong>Outcomes</strong> Unverified</div>';
   return ['payments','outcomes'].map(k=>'<div><button class="plain" data-gap="'+k+'" aria-controls="org-results-panel">'+categories[k]+'</button> '+
     (p.items.some(i=>applies(i,k))?(k==='payments'?'Check spending scope':'Check reported measures'):'Unverified')+'</div>').join('');
 }
 const pageSize=5;
 function expanded(p){
   const select=(id,title,prop)=>'<label>'+title+'<select id="'+id+'">'+opts('All '+title.toLowerCase()+'s',unique(p.items.map(prop)).sort())+'</select></label>';
   let mode=modes[p.id]||'all';
   const buttons=Object.entries(categories).map(([id,title])=>
     '<button type="button" aria-pressed="false" aria-controls="org-results-panel" data-category="'+id+'">'+title+'</button>').join('');
   root.innerHTML='<div class="shell org-inner org-profile">'+
     '<div class="org-top"><a href="#providers">← Providers</a><details id="org-print-options"><summary>Print options</summary>'+
     '<p id="org-print-note"></p><div class="org-tools"><button class="plain" id="org-short">Compact print</button><button class="plain" id="org-full">Full evidence print</button></div></details></div>'+
     '<section class="org-overview" aria-label="Overview">'+
     '<div class="org-heading">'+initials(p)+'<div><p class="kicker">'+p.items.length+' verified record link'+(p.items.length===1?'':'s')+'</p><h1 id="org-title" tabindex="-1">'+esc(p.name)+'</h1>'+metadata(p)+'</div></div>'+
     '<div class="org-tags">'+regions(p)+'</div>'+
     (p.items[0]?.view?'<p class="org-roles">'+esc(p.roles.join(' · '))+'</p>':'')+
     '<div class="org-status">'+status(p)+
     '<p>Missing evidence does not mean zero.</p></div></section>'+
     publicOverview(p)+
     '<div class="org-quick" role="group" aria-label="Filter by evidence category">'+buttons+'</div>'+
     '<p class="org-asof">Coverage through '+esc(cutoff)+'</p>'+
     '<section class="org-funding" id="org-results-panel" aria-labelledby="org-funding">'+
     '<h2 tabindex="-1" id="org-funding"></h2><p class="org-caution" id="org-note"></p>'+
     '<details id="org-filter-panel"><summary>Filter records<span id="org-applied"></span></summary><div class="org-filters">'+
     select('org-region','Region',areaFor)+select('org-program','Program',i=>i.program)+select('org-period','Period',i=>i.period)+
     '<button class="plain" id="org-reset">Reset filters</button></div></details>'+
     '<p id="org-showing" role="status" tabindex="-1"></p><p class="org-psh" id="org-psh" hidden>'+pshNote+'</p>'+
     '<div id="org-items"></div><div id="org-pages" hidden><button class="plain" id="org-prev">Previous</button><span></span><button class="plain" id="org-next">Next</button></div></section>'+
     '<details class="org-roles-note"><summary>How the roles were verified</summary><p>'+esc(overview(p))+'</p></details>'+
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
     const n=questionKeys(visible).length;
     const info=paged?(offset+1)+'–'+(offset+items.length)+' of '+visible.length+' matches':visible.length+' of '+count(p.items.length);
     const cost=mode==='payments',asking=mode==='questions';
     const heading={projects:'Projects & services',payments:'Payment evidence',outcomes:'Outcome evidence'}[mode]||categories[mode];
     el('org-funding').textContent=heading;
     el('org-note').textContent=guide(p,mode);
     let message=visible.length?'Showing '+info:'No matching records in this selection.';
     if(cost)message=visible.length?visible.length+' related spending record'+(visible.length===1?'':'s')+' · context only':'No payment record linked to this selection.';
     if(asking)message=n?n+' shared project question'+(n===1?'':'s'):'No published question linked to this selection.';
     if(mode==='outcomes'&&!visible.length)message='Outcome evidence still needed.';
     if(mapped(p)&&cost&&visible.length)message='Showing '+info+' · see each spending measure';
     el('org-showing').textContent=message;
     el('org-psh').hidden=!items.some(isPSH);
     let content=asking?questionPanel(visible):'';
     content+=items.map(i=>(cost?contextNote(i):'')+row(i)).join('');
     if(!visible.length){
       if(eligible.length){
         content+='<aside class="org-empty"><strong>Check the underlying records</strong><p>'+
         (mode==='outcomes'?'No verified outcome source is linked. ':mode==='questions'?'Other questions may remain unresolved. ':'')+
         'Review the scope and limits of the original evidence.</p><a href="'+esc(link(eligible[0].r.key))+'">'+esc(project(eligible[0]))+'</a></aside>';
       }
       content+='<button class="plain" id="org-clear">'+(eligible.length?'Show selected records':'Clear filters')+'</button>';
     }
     el('org-items').innerHTML=content;
     if(!visible.length)el('org-clear').onclick=()=>{
       if(!eligible.length)fields.forEach(f=>f.value='');
       choose('all');
     };
     el('org-pages').hidden=!paged;
     el('org-pages').querySelector('span').textContent=(1+offset/pageSize)+' / '+Math.ceil(visible.length/pageSize);
     el('org-prev').disabled=!offset;el('org-next').disabled=offset+pageSize>=visible.length;
   }
   function choose(id){
     mode=id;update();focus('org-funding');
   }
   root.querySelectorAll('[data-gap]').forEach(b=>b.onclick=()=>choose(b.dataset.gap));
   const controls=[...root.querySelectorAll('[data-category]')];
   controls.forEach(b=>b.onclick=()=>choose(b.dataset.category));
   function update(restore=false){
     const [area,program,period]=profileState[p.id]=fields.map(f=>f.value);
     const selected=[area,program,period].filter(Boolean);
     el('org-applied').textContent=selected.length?' · '+selected.join(' · '):'';
     eligible=p.items.filter(i=>(!area||area===areaFor(i))&&(!program||program===i.program)&&(!period||period===i.period));
     modes[p.id]=mode;
     controls.forEach(b=>{
       const m=b.dataset.category,list=eligible.filter(i=>applies(i,m));
       const n=m==='questions'?questionKeys(list).length:list.length;
       const detail=m==='payments'||m==='outcomes'?'':n?' · '+n:'';
       b.textContent=categories[m]+detail.replaceAll(' ',' ');
       b.setAttribute('aria-pressed',String(m===mode));
     });
     visible=eligible.filter(i=>applies(i,mode));
     offset=restore&&pages[p.id]<visible.length?pages[p.id]:0;display();
     el('org-short').disabled=el('org-full').disabled=!visible.length;
     el('org-print-note').textContent=visible.length&&mode==='questions'?'Print the question and related project records.':visible.length?'Print all '+visible.length+' matching record'+(visible.length===1?'':'s')+'.':'No matching records to print.';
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
   if(profile&&params.get('view')==='questions'){modes[id]='questions';pages[id]=0;profileState[id]=['','','']}
   if(profile)expanded(profile);else if(id!==null)root.innerHTML='<div class="shell org-inner"><h1 id="org-title" tabindex="-1">Unknown organization</h1><a href="#providers">Browse organizations</a></div>';else directory();
   document.title=el('org-title').textContent+' | Housing Accountability Project';
   el('org-title').focus({preventScroll:true});window.scrollTo(0,0);return true;
 }
 function compactSources(i){
   return i.pointers.map(ptr=>{
     const [kind,index]=ptr.split(':'),s=i.r[kind][index],label=s.label||s.locator;
     const page=label.match(/PDF (?:page |pp?\. ?)[0-9–-]+/i);
     let title=s.id||label.split(' · ')[0].split(',')[0];
     if(i.view&&i.r.program==='LIHTC')title='ADOH LIHTC report';
     if(i.view&&i.r.id.includes('HTFQ1-'))title='ADOH Q1 report';
     if((isAward(i)||i.r.id==='PHX-FUND-1047')&&!s.id)title='HUD '+(label.match(/Round \d+/)||['award'])[0];
     if(i.roles.includes(roles.esg_named)||i.r.id==='PHX-FUND-0219')title='Phoenix CAPER';
     if(i.roles.includes(roles.reservation)||i.view&&i.r.stage.startsWith('Reservation,'))title='State reservation list';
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
   const p=profile,mode=modes[p.id]||'all';
   const selection=['org-region','org-program','org-period'].map(id=>el(id).selectedOptions[0].text).join(' · ');
   const records=visible.map(i=>{
     const r=i.r;
     if(i.view?.mapped)return linkedItem(i,true,full);
     if(full)return '<div class="org-print-entry">'+(sister(i)?'<h3>'+esc(project(i))+'</h3>':'')+contextNote(i)+'<strong>'+esc(i.roles.join(' / '))+'</strong>'+roleNote(i)+printRecord(i.view?{...r,title:project(i),desc:''}:r,true)+(supplemental(i).length?'<p>'+supportLinks(i)+'</p>':'')+'</div>';
     return '<article class="org-brief">'+contextNote(i)+'<b>'+esc(project(i)+(r.lead?' · '+r.lead:''))+'</b> · '+esc(r.region)+
       '<br>'+esc(r.stage+' · '+i.period)+'<br>'+esc(i.roles.join(' / '))+' · '+esc(r.limit.replace('Inc.. ','Inc. '))+
       '<br><a href="'+esc(r.live)+'">'+esc(r.id)+'</a> · '+compactSources(i)+(supplemental(i).length?' · '+supportLinks(i):'')+roleNote(i)+'</article>';
   }).join('');
   return '<div class="org-print"><h2>'+esc(p.name)+' · '+(full?'Full evidence':'Compact')+'</h2><p>'+esc(p.id+(p.aliases.length?' · '+p.aliases.join(' / '):'')+' · Showing '+visible.length+' of '+count(p.items.length)+' · '+cutoff)+'</p><p>'+esc(categories[mode]+' · '+selection)+'</p><p>'+esc(guide(p,mode))+'</p>'+
     publicOverview(p,true)+
     (visible.some(isPSH)?'<p>'+pshNote+'</p>':'')+(full&&!(p.items.length===1&&p.items[0].view)?'<p>'+esc(overview({...p,items:visible,roles:unique(visible.flatMap(i=>i.roles))}))+'</p>':'')+records+
     (['all','questions','projects','payments'].includes(mode)?questionPanel(visible,true):'')+
     '<p>No combined total. '+(mapped(p)?'Cash receipt and housing retention remain unverified unless established for the same activity and period.':'Provider payment and outcomes remain unverified.')+' Missing evidence does not mean zero.</p></div>';
 }
 return {route,backlinks,suggest,print};
};
