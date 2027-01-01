/* Organization identities are a separate directory. Records and evidence stay in Search. */
'use strict';
window.HAPProviderDirectory = function({rows,escape:esc,link,openPrint,presentation}) {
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
 const copy=JSON.parse(el('directory-display').textContent);
 const roleFor=i=>copy.relationships[i.relations[0]];
 const shorterNotes=JSON.parse(el('relationship-text').textContent);
 function qualification(item){
   if(item.relations.length===1 && shorterNotes[item.relations[0]])return shorterNotes[item.relations[0]];
   if(roleFor(item).limit)return roleFor(item).limit;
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
     if(!r)throw Error('Missing linked record '+rel.record);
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
   const direct=unique(items.map(i=>i.r.scope).filter(scope=>scope!=='shared'));
   return {...p,items,direct,summary:copy.profiles[p.id],roles:unique(items.flatMap(i=>i.roles))};
 });
 // Keep a skip-link activation inside the current bookmarked view.
 document.querySelector('a.skip[href="#main"]')?.addEventListener('click',event=>{
   if(!root.hidden){event.preventDefault();el('org-title').focus();el('org-title').scrollIntoView()}
 });
 const href=p=>'#provider='+encodeURIComponent(p.id);
 const count=n=>n+' linked record'+(n===1?'':'s');
 const label=(p,q)=>[p.id,p.name,...p.aliases].some(a=>normalize(a).includes(normalize(q)));
 const opts=(all,values)=>'<option value="">'+all+'</option>'+values.map(v=>'<option>'+esc(v)+'</option>').join('');
 const metadata=p=>!p.aliases.length?'':'<p class="org-alias">'+(mapped(p)||p.aliases.includes('UMOM')||p.id==='ORG-AZ-PRIMAVERA'?'Names in these records · ':'Also known as ')+p.aliases.map(esc).join(' · ')+'</p>';
 function publicOverview(p,printing=false,embedded=false){
   const titleId='org-facts-'+(printing?'print-':'')+(embedded?p.id:'title');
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
   const notice={
     'ORG-AZ-LEAF':'Confidential shelter locations are withheld.',
     'ORG-AZ-COMPASS':'Property addresses are withheld.',
     'ORG-AZ-OFS':'Youth shelter addresses are withheld.',
     'ORG-AZ-OPCS':'Residential program addresses are withheld.',
     'ORG-AZ-FHR':'Housing counseling and CCLA support were discontinued.',
     'ORG-AZ-GILA-RIVER':'The legal name is Gila River Indian Community. The display name differs.',
     'ORG-AZ-PCCLT':'The direct repair grant program was discontinued.'
   }[p.id]||info.notes;
   return '<section class="org-facts" aria-labelledby="'+titleId+'"><h2 id="'+titleId+'">Organization overview</h2><dl>'+
     line('Organization type',text(info.organizationType))+line('Purpose',text(info.purpose))+
     line('Service area',text(info.serviceArea))+line('Public administrative or mailing address',esc(address))+
     line('General phone',phone)+line('Website',website)+line('General inbox',email)+
     line('Official contact or identity source','<a href="'+esc(info.contactOrIdentitySource)+'" rel="noopener noreferrer">Open official source</a>')+
     (info.additionalSource?line('Additional source','<a href="'+esc(info.additionalSource)+'" rel="noopener noreferrer">Open supporting source</a>'):'')+
     '</dl><p class="org-facts-note">'+esc(notice)+' General contact is not housing intake. Verified '+esc(info.verifiedDate)+'.</p></section>';
 }
 const initials=p=>'<span class="org-initial" aria-hidden="true">'+esc(mapped(p)?p.name.split(' ').slice(0,3).map(w=>w[0]).join(''):!p.aliases.length?p.name.split(' ').slice(0,3).map(w=>w[0]).join(''):p.id==='ORG-AZ-ADOH'?'AZ':p.aliases[0].length>4?p.aliases[0].split(' ').map(w=>w[0]).join(''):p.aliases[0])+'</span>';
 const groups={
   funding:'Funding & grants', contracts:'Contracts & approvals', payments:'Spending & payments',
   programs:'Services & programs', oversight:'Reporting & oversight', outcomes:'Housing outcomes'
 };
 const regionalNames={tucson:'Tucson & Pima County',phoenix:'Phoenix & Maricopa County'};
 const badge=p=>p.summary.jurisdiction||(p.direct.length===2?'Both regions':regionalNames[p.direct[0]]);
 const regions=p=>'<span class="org-region" title="Record coverage">'+esc(badge(p))+'</span>';
 const regionOk=(p,area)=>!area||p.direct.some(k=>regionalNames[k]===area);
 const disclosure=(label,body,cls,context)=>'<details class="'+cls+'"><summary>'+esc(label)+
   '<span class="org-sr"> for '+esc(context)+'</span></summary><div>'+body+'</div></details>';
 function entry(i,print=false,full=true){
   const role=roleFor(i),r=i.r, name=project(i)||r.title;
   const primary='<a href="'+esc(print?r.live:link(r.key))+'">'+esc(name)+'</a>';
   const evidenceBody='<p>'+esc(i.roles.join(' / '))+'</p>'+
     '<p>'+esc([r.id,areaFor(i),term(i),r.stage].filter(Boolean).join(' · '))+'</p>'+
     (r.limit&&presentation(r).limit!==qualification(i)?'<p>'+esc(presentation(r).limit)+'</p>':'')+
     '<ul>'+evidence(i)+'</ul>';
   return '<section class="org-entry" data-edge="'+esc(i.relations[0])+'"><h4>'+primary+'</h4>'+
     '<p class="org-stage">'+esc(role.label)+'</p>'+roleNote(i)+contextNote(i)+
     (print?(full?evidenceBody:'<p>'+esc(r.id||r.key)+' · '+esc(i.roles.join(' / '))+'</p>'):
       disclosure('Role, dates and sources',evidenceBody,'edge-proof',name))+'</section>';
 }
 function roleGroups(p,print=false,full=true){
   const parts=['<p>'+esc(p.summary.detail)+'</p>'];
   if(p.items.some(isPSH))parts.push('<p>'+pshNote+'</p>');
   for(const [key,label] of Object.entries(groups)){
     const items=p.items.filter(i=>roleFor(i).group===key);
     if(!items.length)continue;
     const title=label+' ('+items.length+')';
     if(print)parts.push('<h3>'+esc(title)+'</h3>'+items.map(i=>entry(i,true,full)).join(''));
     else{
       const more=items.length>4?disclosure('Show '+(items.length-4)+' more',items.slice(4).map(i=>entry(i)).join(''),'edge-more',label):'';
       parts.push(disclosure(title,items.slice(0,4).map(i=>entry(i)).join('')+more,'edge-group',p.name));
     }
   }
   if(questionKeys(p.items).length){
     const body=questionPanel(p.items,print);
     parts.push(print?body:disclosure('Open questions',body,'edge-group',p.name));
   }
   if(!print)parts.push('<a class="linked-set" href="#linked='+encodeURIComponent(p.id)+'">Browse '+count(p.items.length)+' in Search →</a>');
   return parts.join('');
 }
 function compact(p){
   const info=detailById.get(p.id),affiliate=info.phoneStatus==='affiliate_contact';
   const phone=info.phone?'<a href="tel:'+esc(info.phone.replace(/[^+\d]/g,''))+'">'+(affiliate?'Affiliate · ':'')+esc(info.phone)+'</a>':'';
   const web=info.website?'<a href="'+esc(info.website)+'" rel="noopener noreferrer">'+(affiliate?'Affiliate website':'Website')+'</a>':'';
   return '<article class="org-card" data-provider="'+esc(p.id)+'"><div class="org-cover">'+
     '<div class="org-tags">'+regions(p)+'<span>'+p.items.length+' record'+(p.items.length===1?'':'s')+'</span></div>'+
     '<h2>'+esc(p.name)+'</h2><p>'+esc(p.summary.intro)+'</p><p class="org-area"><b>Area</b> · '+esc(p.summary.area)+'</p>'+
     '<div class="org-contact">'+(phone+web||'No verified direct contact')+'</div></div>'+
     disclosure('Role in these records',roleGroups(p),'org-relationships',p.name)+
     disclosure('Contact & identity',metadata(p)+publicOverview(p,false,true),'org-identity',p.name)+
     '<a class="org-primary" href="'+href(p)+'">Full profile & print<span class="org-sr"> for '+esc(p.name)+'</span> →</a></article>';
 }
 function equalize(){
   for(const list of [el('org-results'),el('org-match')]){
     if(!list?.offsetWidth)continue;
     const cards=[...list.querySelectorAll('.org-cover')];
     for(const node of cards)node.style.minHeight='';
     const h=Math.max(0,...cards.map(node=>node.offsetHeight));
     for(const node of cards)node.style.minHeight=h+'px';
   }
 }
 window.addEventListener('resize',equalize);
 document.fonts.ready.then(equalize);
 main.addEventListener('keydown',event=>{
   if(event.key!=='Escape')return;
   const active=event.target.closest('.org-card details[open]');
   if(active){active.open=false;active.querySelector('summary').focus();event.preventDefault()}
 });
 function backlinks(r){
   const found=organizations.filter(p=>p.items.some(i=>i.r.key===r.key||questionsFor(i).includes(r.key)));
   return found.length?'<p class="org-reciprocal">'+found.map(p=>'<a href="'+href(p)+(questionIndex[r.key]?'&amp;view=questions':'')+'">'+(questionIndex[r.key]?'Related project · ':'Provider profile · ')+esc(p.name)+'</a>').join(' · ')+'</p>':'';
 }
 const mountainView=el('mountain-view-referral')?.content.firstElementChild;
 function findProviders(value,area){
   const query=normalize(value);
   const candidates=organizations.filter(p=>regionOk(p,area));
   if(!value.trim())return candidates;
   if(!query)return [];
   const exact=candidates.filter(p=>[p.id,p.name,...p.aliases].some(a=>normalize(a)===query));
   return exact.length?exact:candidates.filter(p=>label(p,value)||normalize(p.summary.intro+' '+p.summary.area).includes(query)||
     (p.id==='ORG-AZ-HABITAT-TUC'&&mountainView&&normalize(mountainView.querySelector('h3').textContent).includes(query)));
 }
 function suggest(value,region,otherFilters){
   const matches=normalize(value).length>=3&&!otherFilters?findProviders(value,region):[];
   el('org-match').innerHTML=matches.length?'<p class="kicker">Organizations &amp; Providers</p><div class="org-deck">'+matches.map(compact).join('')+'</div>':'';
   equalize();
 }
 let profile=null,visible=[],directoryState={q:'',region:'',offset:0},profileState={},pages={},modes={},eligible=[],directoryMatches=[];
 main.addEventListener('click',e=>{
   const a=e.target.closest('.org-card .org-primary');if(!a)return;
   const id=new URLSearchParams(a.hash.slice(1)).get('provider');
   modes[id]='all';pages[id]=0;profileState[id]=['','',''];
 });
 function directory(){
   root.innerHTML='<div class="shell org-inner"><div class="org-nav"><a href="#records">← Search records</a><span>Original coverage through '+esc(cutoff)+'</span></div>'+
     '<p class="kicker">Unified Search</p><h1 id="org-title" tabindex="-1">Organizations &amp; Providers</h1>'+
     '<p class="org-lead">Find a provider or public agency. The badge shows record coverage. Check the service area and eligibility with the organization.</p>'+
     '<div class="org-directory-filters"><label>Name, alias or service<input type="search" id="org-q" autocomplete="off" placeholder="Try Arizona DES"></label>'+
     '<label>Region<select id="org-area">'+opts('All regions',Object.values(regionalNames))+'</select></label></div>'+
     '<div class="org-toolbar"><button class="plain" id="org-clear-all">Reset</button>'+
     '<button class="plain" id="directory-brief">Compact print</button><button class="plain" id="directory-full">Full evidence print</button></div>'+
     '<p class="org-hint">Print includes all matching organizations and their linked records. Contact information is for general inquiries. A missing link does not establish zero activity.</p>'+
     '<p id="org-total" tabindex="-1" role="status"></p><div class="org-deck" id="org-results"></div>'+
     '<nav class="org-toolbar" aria-label="Organization pages"><button class="plain" id="directory-prev">Previous</button>'+
     '<span id="directory-range"></span><button class="plain" id="directory-next">Next</button></nav></div>';
   const q=el('org-q'),area=el('org-area'),size=6;
   q.value=directoryState.q;area.value=directoryState.region;
   function update(offset=0,focus=false){
     directoryState={q:q.value,region:area.value,offset};
     directoryMatches=findProviders(q.value,area.value).sort((a,b)=>a.name.localeCompare(b.name));
     const n=directoryMatches.length, slice=directoryMatches.slice(offset,offset+size);
     const range=n?(offset+1)+'–'+(offset+slice.length)+' of '+n:'0';
     el('org-total').textContent=range+' organizations · '+directoryMatches.reduce((sum,p)=>sum+p.items.length,0)+' record links';
     el('org-results').innerHTML=n?slice.map(compact).join(''):'<p>No matching organizations. Try a different name or region.</p>';
     el('directory-range').textContent=range;
     el('directory-brief').disabled=el('directory-full').disabled=!n;
     el('directory-prev').disabled=!offset;el('directory-next').disabled=offset+size>=n;
     equalize();
     if(focus){el('org-total').focus();el('org-total').scrollIntoView({block:'start'})}
   }
   el('directory-prev').onclick=()=>update(directoryState.offset-size,true);
   el('directory-next').onclick=()=>update(directoryState.offset+size,true);
   el('directory-brief').onclick=()=>openPrint(false);el('directory-full').onclick=()=>openPrint(true);
   el('org-clear-all').onclick=()=>{q.value='';area.value='';update();q.focus()};
   q.oninput=()=>update();area.onchange=()=>update();update(directoryState.offset);
 }
 function printDirectory(full){
   return '<div class="org-print directory-print"><h2>Organizations &amp; Providers · '+(full?'Full evidence':'Compact')+'</h2>'+
     '<p>'+directoryMatches.length+' organizations · '+esc(directoryState.region||'All regions')+' · '+esc(cutoff)+'</p>'+
     directoryMatches.map(p=>'<section class="printed-provider" data-org="'+esc(p.id)+'"><h2>'+esc(p.name)+'</h2>'+
       '<p>'+esc(p.id)+' · '+esc(badge(p))+' · '+count(p.items.length)+'</p>'+metadata(p)+
       '<p>'+esc(p.summary.intro)+' '+esc(p.summary.area)+'</p>'+publicOverview(p,true,true)+roleGroups(p,true,full)+'</section>').join('')+'</div>';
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
     '<p class="org-limit">'+esc(presentation(r).limit.replace('Inc.. ','Inc. '))+'</p>'+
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
 function followup(p,printing=false){
   const update=data.followups?.providers[p.id];
   if(!update)return '';
   const isCounty=p.id==='ORG-AZ-PIMA';
   const casitas=p.id==='ORG-AZ-HABITAT-TUC'?data.followups.casitas:null;
   const target=url=>printing?new URL(url,'https://housingaccountabilityproject.org/').href:url;
   const links=items=>items.map(([label,url])=>'<a href="'+esc(target(url))+'">'+esc(label)+'</a>').join(' · ');
   const countyLinks=[['Read Q-040','questions-records.html#q-040'],['Request status','questions-records.html#record-request'],
      ['Earlier USDA grants, FY2014–23','december-evidence.html#TUC-P26-PIMA-HPG-10433-FY14-23']];
   return '<section class="org-followup"><h2>January 1, 2027 follow-up</h2><h3>'+esc(update.title)+'</h3>'+
     update.paragraphs.map(s=>'<p>'+esc(s)+'</p>').join('')+'<p>'+links(isCounty?countyLinks:update.links)+'</p>'+
     (casitas?'<h3>'+esc(casitas.title)+'</h3><p>'+esc(casitas.profile)+'</p><p>'+links(casitas.links)+'</p>':'')+
     (casitas&&mountainView?mountainView.innerHTML:'')+'</section>';
 }
 function questionPanel(items,printing=false){
   return questionKeys(items).map(key=>{
     const q=byKey.get(key),ref=questionIndex[key];
     const titles=items.filter(i=>questionsFor(i).includes(key)).map(project);
     return '<article class="org-inquiry"><strong>'+esc(ref.id)+' · '+esc(ref.status)+'</strong>'+
       '<h3>'+esc(q.title)+'</h3><p>'+esc(q.desc)+'</p><p>'+esc(q.stage)+'</p>'+
       (q.readerId==='Q-040'?'<p>The historical grant series below covers different fiscal years.</p>':'<p>'+esc(titles.join(' / '))+'</p>')+
       '<p>'+esc(ref.needed)+'</p><p><a href="'+esc(printing?q.live:link(key))+'">'+(printing?'Published question':'Open question record')+'</a> · '+
       '<a href="'+esc(printing?ref.tracker:new URL(ref.tracker).pathname+new URL(ref.tracker).hash)+'">Question tracker</a></p></article>';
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
   if(p.items[0]?.view)return p.items.length===1?qualification(p.items[0]):'The state reports these records. Regions describe the records. They do not establish the service area, the payee or a housing outcome.';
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
     '<div class="org-tags">'+regions(p)+'</div><p>'+esc(p.summary.intro)+'</p><p>'+esc(p.summary.area)+'</p><p>'+esc(p.summary.detail)+'</p>'+
     (p.items[0]?.view?'<p class="org-roles">'+esc(p.roles.join(' · '))+'</p>':'')+
     '<div class="org-status">'+status(p)+
     '<p>Missing evidence does not mean zero.</p></div></section>'+
     followup(p)+publicOverview(p)+
     '<div class="org-quick" role="group" aria-label="Filter by evidence category">'+buttons+'</div>'+
     '<p class="org-asof">Original coverage through '+esc(cutoff)+'</p>'+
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
   const saved=profileState[p.id]||['','',''];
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
     if(asking)message=n?n+' related question'+(n===1?'':'s'):'No published question linked to this selection.';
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
   el('org-match').replaceChildren();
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
   if(!profile)return printDirectory(full);
   const p=profile,mode=modes[p.id]||'all';
   const selection=['org-region','org-program','org-period'].map(id=>el(id).selectedOptions[0].text).join(' · ');
   const records=visible.map(i=>{
     const r=i.r;
     if(i.view?.mapped)return linkedItem(i,true,full);
     if(full)return '<div class="org-print-entry">'+(sister(i)?'<h3>'+esc(project(i))+'</h3>':'')+contextNote(i)+'<strong>'+esc(i.roles.join(' / '))+'</strong>'+roleNote(i)+printRecord(i.view?{...r,title:project(i),desc:''}:r,true)+(supplemental(i).length?'<p>'+supportLinks(i)+'</p>':'')+'</div>';
     return '<article class="org-brief">'+contextNote(i)+'<b>'+esc(project(i)+(r.lead?' · '+r.lead:''))+'</b> · '+esc(r.region)+
       '<br>'+esc(r.stage+' · '+i.period)+'<br>'+esc(i.roles.join(' / '))+' · '+esc(presentation(r).limit.replace('Inc.. ','Inc. '))+
       '<br><a href="'+esc(r.live)+'">'+esc(r.id)+'</a> · '+compactSources(i)+(supplemental(i).length?' · '+supportLinks(i):'')+roleNote(i)+'</article>';
   }).join('');
   return '<div class="org-print"><h2>'+esc(p.name)+' · '+(full?'Full evidence':'Compact')+'</h2><p>'+esc(p.id+(p.aliases.length?' · '+p.aliases.join(' / '):'')+' · Showing '+visible.length+' of '+count(p.items.length)+' · '+cutoff)+'</p><p>'+esc(categories[mode]+' · '+selection)+'</p><p>'+esc(guide(p,mode))+'</p>'+
     followup(p,true)+publicOverview(p,true)+
     (visible.some(isPSH)?'<p>'+pshNote+'</p>':'')+(full&&!(p.items.length===1&&p.items[0].view)?'<p>'+esc(overview({...p,items:visible,roles:unique(visible.flatMap(i=>i.roles))}))+'</p>':'')+records+
     (['all','questions','projects','payments'].includes(mode)?questionPanel(visible,true):'')+
     '<p>No combined total. '+(mapped(p)?'Cash receipt and housing retention remain unverified unless established for the same activity and period.':'Provider payment and outcomes remain unverified.')+' Missing evidence does not mean zero.</p></div>';
 }
 return {route,backlinks,suggest,print,linked(id){
   const p=organizations.find(p=>p.id===id);
   return p?{id,name:p.name,keys:new Set(p.items.map(i=>i.r.key))}:null;
 }};
};
