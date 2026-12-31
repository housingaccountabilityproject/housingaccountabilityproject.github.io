/* Local controls. Only a record ID, never search terms, enters a bookmark. */
(() => {
  'use strict';
  const root = document.getElementById('phx-explorer');
  const data = window.PHXFunding;
  if (!root || !data?.rows.length || !window.phxFundingMatch) return;
  const byId = new Map(data.rows.map(r => [r.id,r]));
  const annual = data.rows.filter(r => r.section === 'annual');
  const index = new Map(annual.map(r => [[r.area,r.year,r.program].join('|'),r]));
  const programs = {CDBG:'Community Development Block Grant',HOME:'HOME Investment Partnerships',
    ESG:'Emergency Solutions Grants (formerly Emergency Shelter Grants)',HOPWA:'Housing Opportunities for Persons With AIDS'};
  const currency = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2});
  const cents = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
  const amount = r => r.amount == null ? 'View record' : (Number.isInteger(Number(r.amount)) ? currency : cents).format(r.amount);
  const one = id => document.getElementById('pf-'+id);
  const node = (tag,text,cls) => {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const controls = {annual:'Funding by year',awards:'Awards & obligations',spending:'Spending & outcomes',gaps:'What’s missing',search:'Search records'};
  const move = el => { el.focus({preventScroll:true}); el.scrollIntoView({block:'start',behavior:'instant'}); };
  const intro = {
    annual:'Compare HUD formula allocations for one recipient at a time. The amount allocated does not establish what was paid, spent or delivered.',
    awards:'An award, a change in federal commitment and an eligibility estimate can describe the same funding. Keep them separate.',
    spending:'Follow project draws, audit expenditures and reported results. A draw alone does not establish completed work or who received services.',
    gaps:'These gaps describe what the records can establish. An unverified amount does not mean that funding was zero.',
    search:'Search all stages by program, year, place, activity number, Funding ID or Source ID. The year filter uses the period printed on each record.'
  };
  root.innerHTML = `
    <div id="pf-home">
      <div id="pf-tabs" role="group" aria-label="Funding views"></div>
      <h2 id="pf-title" tabindex="-1"></h2><p id="pf-intro"></p>
      <div id="pf-annual">
        <div class="pf-controls">
          <label>HUD recipient<select id="pf-recipient"></select></label>
          <label>Federal fiscal years<select id="pf-era"><option value="2026">2020–2026</option><option value="2019">2008–2019</option><option value="2007">1993–2007</option></select></label>
        </div>
        <div class="pf-table"><table><caption id="pf-caption"></caption><thead><tr><th scope="col">Federal FY</th></tr></thead><tbody id="pf-matrix"></tbody></table></div>
        <p class="pf-small">An explicit $0 applies only to the named recipient. “Not verified” means that this table has no confirmed amount. Maricopa Urban County and the HOME Consortium cover different groups. Consortium funding does not identify each member’s share.</p>
        <details><summary>What the program names mean</summary><dl id="pf-program-key"></dl></details>
      </div>
      <div id="pf-features" class="pf-cards"></div>
      <div id="pf-gaps"></div>
      <div id="pf-browser">
        <div class="pf-controls">
          <label>Find a funding record<input id="pf-query" type="text" autocomplete="off" placeholder="Pine Towers 4784"></label>
          <label>Program<select id="pf-program"></select></label>
          <label>Recipient or area<select id="pf-area"></select></label>
          <label>Year<select id="pf-year"></select></label>
          <label>Funding stage<select id="pf-stage"></select></label>
          <button id="pf-reset" type="button">Reset funding search</button>
        </div>
        <div class="pf-row"><p id="pf-count" role="status" tabindex="-1"></p><div id="pf-pages"><button id="pf-prev" type="button">Previous records</button> <button id="pf-next" type="button">Next records</button></div></div>
        <div id="pf-list"></div>
      </div>
    </div>
    <article id="pf-detail" hidden><button type="button" id="pf-back">← Back to results</button><div id="pf-record"></div></article>
    <div class="pf-row"><button type="button" id="pf-print">Print this view</button><a href="#record-query">Search project evidence below</a></div>
    <h2 class="pf-divider">Project evidence and funding periods</h2>
    <p class="pf-small">These existing project entries have their own filters. A project’s funding period can differ from the year of an allocation or a report.</p>`;
  let tab = 'annual', page = 1, current = null, returning = null, visible = [];
  const size = 8;
  const active = () => document.querySelector('.record-views [aria-pressed="true"]')?.dataset.view==='funding';
  const openFromSearch = /\/phoenix\/search\.html$/.test(document.referrer.split(/[?#]/)[0]) && byId.has(location.hash.slice(1));
  const options = (field, rows, key, label) => {
    const el = one(field), old = el.value;
    el.replaceChildren();
    if (label) el.add(new Option(label,''));
    const values = [...new Set(rows.flatMap(r=>key==='year'?(r.observationYears||[r.year]):[r[key]]).filter(Boolean))].sort();
    if (key === 'year') values.reverse();
    for (const value of values) el.add(new Option(value,value));
    if (values.includes(old)) el.value=old;
  };
  options('recipient',annual,'area');
  one('recipient').value='Phoenix';
  for (const [name,definition] of Object.entries(programs)) {
    const th = node('th',name); th.scope = 'col'; th.title=definition;
    root.querySelector('thead tr').append(th);
    one('program-key').append(node('dt',name),node('dd',definition));
  }
  for (const [key,title] of Object.entries(controls)) {
    const button = node('button',title);
    button.type = 'button'; button.dataset.panel=key;
    button.addEventListener('click',()=>{tab=key; reset();});
    one('tabs').append(button);
  }
  function jump(r,where,label=amount(r)) {
    const a = node('a',label,'pf-amount');
    a.href='#'+r.id; a.id='pf-'+where+'-'+r.id;
    a.setAttribute('aria-label',[label,r.detail,r.program,r.area,r.period,r.stage].filter(Boolean).join(', '));
    a.addEventListener('click',event=>{
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (!current) {
        returning = a.id;
        history.pushState({...history.state,phxFundingRecord:r.id},'',a.hash);
      } else history.replaceState({...history.state,phxFundingRecord:r.id},'',a.hash);
      show(r);
    });
    return a;
  }
  function citation(c) {
    const a=node('a',c.source+' · '+c.locator);
    a.href=c.url; a.target='_blank'; a.rel='noopener noreferrer';
    const p=node('p',null,'pf-cite'); p.append(a); return p;
  }
  function detailContent(r) {
    const box=node('div',null,'pf-source');
    box.append(node('p',r.id+' · '+r.period,'pf-tag'),node('h3',[r.program,r.detail].filter(Boolean).join(' · ')));
    box.append(node('p',[r.area,window.phxFundingAgencyLabel(r)].filter(Boolean).join(' · ')));
    if (r.amount!=null) box.append(node('strong',amount(r),'pf-total'));
    box.append(node('p',r.stage,'pf-stage'),node('p','Period basis — '+r.basis));
    if(r.summary)box.append(node('p',r.summary,'pf-summary'));
    box.append(node('p',r.note,'pf-limit'));
    if (r.evidence) box.append(node('p','Related evidence · '+r.evidence));
    box.append(node('h4','Official sources'),citation(r));
    for (const c of r.also || []) box.append(citation(c));
    if (r.aliases) box.append(node('p','Other references to this document · '+r.aliases,'pf-small'));
    return box;
  }
  function show(r) {
    current = r;
    root.hidden=false; one('home').hidden=true; one('detail').hidden=false;
    const content=detailContent(r); content.id=r.id; content.tabIndex=-1;
    one('record').replaceChildren(content);
    if (r.related?.length) {
      content.append(node('h4','Related records'));
      for (const id of r.related) {
        const other=byId.get(id);
        const p=node('p'); p.append(jump(other,'rel',other.period+' · '+other.stage)); content.append(p);
      }
    }
    one('print').textContent='Print this record';
    move(one('back'));
  }
  function closeRecord() {
    current=null; one('detail').hidden=true; one('home').hidden=false;
    one('record').replaceChildren();
    root.hidden=!active();
    one('print').textContent='Print this view';
    if (returning) {
      const focus=document.getElementById(returning);
      returning=null;
      if (focus && !root.hidden) move(focus);
    }
  }
  one('back').onclick=()=>{
    if (returning || openFromSearch) history.back();
    else {
      history.replaceState(history.state,'','#view-funding');
      if (!active()) document.querySelector('.record-views [data-view="funding"]').click();
      closeRecord(); move(one('title'));
    }
  };
  function matrix() {
    const end=Number(one('era').value), first=({2026:2020,2019:2008,2007:1993})[end];
    const area=one('recipient').value;
    one('caption').textContent=area+' · HUD formula allocations in dollars';
    const body=one('matrix'); body.replaceChildren(); visible=[];
    for (let year=end;year>=first;year--) {
      const tr=node('tr'), th=node('th',year); th.scope='row';tr.append(th);
      for (const program of Object.keys(programs)) {
        const r=index.get([area,year,program].join('|')), td=node('td');
        td.dataset.label=program;
        if (r) {td.append(jump(r,'matrix')); visible.push(r);}
        else td.append(node('span','Not verified','pf-unknown'));
        tr.append(td);
      }
      body.append(tr);
    }
  }
  function fundingCard(r,where) {
    const card=node('article',null,'pf-card '+(where==='feature'?'pf-feature':'pf-item'));
    const title=r.stage.startsWith(r.program+' ') ? r.stage : r.program+' · '+r.stage;
    const area=[r.detail,r.area,window.phxFundingAgencyLabel(r),r.source].filter((v,i,values)=>v && values.indexOf(v)===i);
    card.append(node('p',r.id+' · '+r.period,'pf-meta'),node('h3',title));
    if (r.amount!=null) card.append(node('p',amount(r),'pf-measure'));
    card.append(node('p',area.join(' · '),'pf-area'),node('p',r.note,'pf-caution'),
      jump(r,where,'View record · '+r.id));
    return card;
  }
  function results() {
    const matches=data.rows.filter(r=>(tab==='search'||r.section===tab) &&
      ['program','area','year','stage'].every(k=>!one(k).value || (k==='year'?(r.observationYears||[r.year]).includes(one(k).value):one(k).value===r[k])) &&
      window.phxFundingMatch(r,one('query').value));
    const start=(page-1)*size;
    visible=matches.slice(start,start+size);
    one('count').textContent=matches.length ? matches.length+' funding record'+(matches.length===1?'':'s')+' · Showing '+(start+1)+'–'+(start+visible.length) : 'No matching records. Try another year, place or program.';
    one('pages').hidden=matches.length<=size;
    one('prev').disabled=page===1; one('next').disabled=start+size>=matches.length;
    one('list').replaceChildren(...visible.map(r=>fundingCard(r,'list')));
    // Keep a featured record's link in one place when it also appears on this page.
    for (const id of data.features[tab] || []) {
      one('feature-'+id).closest('.pf-card').hidden=visible.some(r=>r.id===id);
    }
  }
  function reset() {
    const pool=data.rows.filter(r=>tab==='search'||r.section===tab);
    for (const [field,label] of Object.entries({program:'All programs',area:'All areas',year:'All years',stage:'All stages'})) {
      options(field,pool,field,label);one(field).value='';
    }
    one('query').value=''; page=1;
    for (const b of one('tabs').children) b.setAttribute('aria-pressed',String(b.dataset.panel===tab));
    one('title').textContent=controls[tab]; one('intro').textContent=intro[tab];
    one('annual').hidden=tab!=='annual'; one('gaps').hidden=tab!=='gaps';
    one('browser').hidden=['annual','gaps'].includes(tab);
    one('features').replaceChildren();
    if(tab==='annual') matrix();
    else if(tab==='gaps') visible=[];
    else {
      if (tab==='awards') {
        const group=data.regional, block=node('article',null,'pf-card pf-feature');
        const link=node('button',amount(group)+' · View 27 awards');
        link.type='button';
        link.onclick=()=>{
          reset();one('query').value=group.source;results();move(one('count'));
        };
        block.append(node('p','AZ-502 · FY2025','pf-meta'),node('h3','Regional Continuum of Care'),
          link,node('p','26 renewals and one planning grant. The total includes all three rounds.','pf-caution'),
          citation(group));
        one('features').append(block);
      }
      for (const id of data.features[tab] || []) one('features').append(fundingCard(byId.get(id),'feature'));
      results();
    }
  }
  function appendGap(parent, [title, note, citations = []], heading) {
    parent.append(node(heading, title), node('p', note));
    if (citations.length) {
      const list = node('ul');
      for (const [label, url, detail] of citations) {
        const item = node('li');
        const link = node('a', label);
        link.href = url;
        item.append(detail + ' ', link);
        list.append(item);
      }
      parent.append(list);
    }
  }
  for (const gap of data.gaps) {
    const details = node('details');
    appendGap(details, gap, 'summary');
    one('gaps').append(details);
  }
  one('recipient').onchange=one('era').onchange=matrix;
  one('query').oninput=()=>{page=1;results();};
  for(const k of ['area','stage','program','year']) one(k).onchange=()=>{page=1;results();};
  one('reset').onclick=reset;
  for (const [k,step] of [['prev',-1],['next',1]]) one(k).onclick=()=>{page+=step;results();move(one('count'));};
  one('print').onclick=()=>{
    const out=node('div');out.id='pf-paper';
    out.append(node('h2','Phoenix & Maricopa County'),node('h3',current?'Funding record':controls[tab]));
    if (!current && tab==='awards' && !['query','year','area','stage','program'].some(k=>one(k).value)) {
      out.append(node('p','AZ-502 regional FY2025 · '+amount(data.regional)+' across 26 renewals and one planning grant. This includes all three rounds.'),citation(data.regional));
    }
    if (!current && tab==='gaps') for (const gap of data.gaps) appendGap(out, gap, 'h4');
    else {
      if (!current) out.append(node('p',tab==='annual'?one('caption').textContent+' · '+one('era').selectedOptions[0].textContent:one('count').textContent));
      for(const r of current?[current]:visible) out.append(detailContent(r));
      if(!current&&!visible.length)out.append(node('p','No verified figures in this selection.'));
    }
    document.body.append(out);document.body.classList.add('pf-printing');
    const end=()=>{out.remove();document.body.classList.remove('pf-printing');};
    window.addEventListener('afterprint',end,{once:true});window.print();
  };
  function route() {
    const r=byId.get(location.hash.slice(1));
    if(r) {
      if(!active()) document.querySelector('.record-views [data-view="funding"]').click();
      show(r);
    } else if(current) closeRecord();
    else if(location.hash==='#view-funding' && active()) root.scrollIntoView({block:'start',behavior:'instant'});
  }
  document.addEventListener('hapfilterschange',()=>{
    root.hidden=!active();
    if(root.hidden && current) {
      // Revealing a different bookmark also changes filters. Only clear our own hash.
      const leavingFunding=location.hash==='#'+current.id;
      returning=null;closeRecord();
      if(leavingFunding) history.replaceState(history.state,'',location.pathname+location.search);
    }
  });
  window.addEventListener('hashchange',route);
  reset();root.hidden=!active();route();
})();
