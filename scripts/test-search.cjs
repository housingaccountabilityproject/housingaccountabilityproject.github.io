const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..');
class Element{
 constructor(tag='div'){this.tag=tag;this.children=[];this.events={};this.value='';this.textContent='';this.hidden=false;this.focused=false;this.dataset={};}
 set id(value){this._id=value;elements[value]=this;}
 get id(){return this._id;}
 after(){}
 scrollIntoView(){}
 setAttribute(name,value){this[name]=value;}
 addEventListener(name,fn){this.events[name]=fn;}
 append(...items){this.children.push(...items);}
 replaceChildren(...items){this.children=items;}
 focus(){this.focused=true;}
 querySelector(tag){for(const c of this.children){if(c.tag===tag)return c;const child=c.querySelector(tag);if(child)return child;}return null;}
}
const elements={};for(const id of ['site-search-form','site-query','search-category','search-status','search-results','more-results','clear-search'])elements[id]=new Element();
elements['search-category'].value='all';
const document={querySelector:()=>new Element(),getElementById:id=>elements[id],createElement:tag=>new Element(tag)};
const history={state:null,replaceState(s){this.state=s;},pushState(s){this.state=s;}};
const context={history,location:{href:'https://housingaccountabilityproject.github.io/search-all.html'},performance:{getEntriesByType:()=>[{type:'navigate'}]},window:{addEventListener(){},HAPSearchOptions:{register:()=>({clearLink(){},reset(){},includeTerms:()=>false}),incoming:()=>null}},document};vm.runInNewContext(fs.readFileSync(path.join(root,'assets/search-index.js'),'utf8'),context);vm.runInNewContext(fs.readFileSync(path.join(root,'assets/list-browser.js'),'utf8'),context);vm.runInNewContext(fs.readFileSync(path.join(root,'assets/site-search.js'),'utf8'),context);
// The compatibility index is still needed for old quotations and bookmarks.
const oldBytes=require('node:child_process').execFileSync('python3',[path.join(root,'scripts/_january_legacy.py')],
 {input:fs.readFileSync(path.join(root,'assets/search-index.js')),maxBuffer:4*1024*1024});
const oldReader={window:{}};
vm.runInNewContext(oldBytes.toString(),oldReader);
const oldSections=oldReader.window.HAP_SEARCH_INDEX.records;
assert.equal(oldSections.length,649);
const oldCoC=oldSections.filter(r=>r.url==='questions-records.html#q-020');
assert.equal(oldCoC.length,1);
assert.equal(oldCoC[0].title,'Which Projects Do the CoC Funding Decisions Concern?');
const data=context.window.HAP_SEARCH_INDEX.records;const query=(q,category='all')=>{elements['site-query'].value=q;elements['search-category'].value=category;let prevented=false;elements['site-search-form'].events.submit({preventDefault(){prevented=true;}});assert(prevented);return elements['search-results'].children.filter(x=>!x.hidden);};
assert.match(elements['search-status'].textContent,/14 published Tucson and Pima County pages/);
for(const r of data){assert(!['catalog-empty','catalog-count','empty','count'].includes(r.url.split('#')[1]),r.url);assert(!r.text.includes('No matching records'),r.url);}
for(const [term,url,title] of [
 ['"Tucson House Renovation"','housing-projects.html#project-pub-005','Tucson House Renovation'],
 ['"Housing Choice Vouchers"','funding-explorer.html#fund-pub-007','Housing Choice Vouchers — Reported Funding Comparisons'],
 ['"Which Projects Do the CoC Funding Decisions Concern"','questions-records.html#q-020','Which project kept its funding?'],
 ['"Which project kept its funding"','questions-records.html#q-020','Which project kept its funding?']
]){const matches=query(term);assert(matches.some(x=>x.querySelector('a').href===url&&x.querySelector('a').textContent===title),term);}

for(const [term,anchor] of [['"Source References and Research Status Corrected"','audit-corrections-2026-11-06'],['"Housing Funding and Project Questions"','housing-questions-2026-11-06']]){
 const result=query(term,'Updates').find(x=>x.querySelector('a').href==='research-updates.html#'+anchor);
 assert(result,anchor);assert(result.className.includes('historical'));assert.match(result.querySelector('a').textContent,/^Historical wording: /);
 assert(result.children.some(x=>x.className==='result-caution'),anchor+' caution');
}
const reportResults=query('','Report');assert(reportResults.length>0);assert(reportResults.every(x=>x.children[0].textContent.includes('First edition, November 4; later corrections retained')));
let results=query('F-007','Findings');assert(results.length>=1);assert.equal(results[0].querySelector('a').href,'findings.html#f-007');assert.equal(results[0].querySelector('a').textContent,'What Still Needs Explaining in CDBG Spending?');assert(!results[0].className.includes('historical'));
results=query('Q-007','Evidence');assert(results.some(x=>x.querySelector('a').href==='evidence.html#q-007'));
for(const q of ['"El Portal"','SRC-094','1,284,589.71','CDBG formula','housing help'])assert(query(q).length>0,q);
assert.equal(query('impossible-match-947362').length,0);assert.match(elements['search-status'].textContent,/No matching sections/);
assert.equal(query('<img src=x onerror=alert(1)>').length,0);
results=query('CDBG');assert.equal(results.length,6);assert.equal(elements['more-results'].hidden,true);assert(context.window.HAP_SEARCH_PRINT.state().matches>20);elements['broader-next'].events.click();assert.equal(elements['search-results'].children.filter(x=>!x.hidden).length,6);assert.equal(elements['broader-page'].textContent,'Page 2 of '+Math.ceil(context.window.HAP_SEARCH_PRINT.state().matches/6));assert(elements['search-status'].focused);
results=query('','Findings');assert.equal(results.length,6);assert(context.window.HAP_SEARCH_PRINT.state().matches>=12);
elements['clear-search'].events.click();assert.equal(elements['site-query'].value,'');assert.equal(elements['search-category'].value,'all');assert.equal(elements['search-results'].children.length,0);assert(elements['site-query'].focused);
const current=data.filter(x=>x.url==='findings.html#f-007'&&!x.historical);const old=data.filter(x=>x.url==='findings.html#f-007'&&x.historical);assert.equal(current.length,1);assert.equal(old.length,1);assert.match(old[0].title,/Historical wording/);
assert(data.some(r=>r.url.split('#')[0]==='tucson/index.html'));
assert(data.some(r=>r.url==='about.html'&&r.text.includes('SUM Bible College & Theological Seminary')));
// The compatibility mapping still accepts legacy homepage URLs.
for(const r of data.filter(r=>r.url.split('#')[0]==='index.html')){
 const expected=r.url.replace(/^index\.html/, 'tucson/index.html');
 const found=query('"'+r.title.replace(/^Historical wording: /,'')+'"');
 assert(found.some(x=>x.querySelector('a').href===expected),expected);
}
assert(data.some(r=>r.url==='privacy.html#search-privacy-choices'&&r.text.includes('typed terms starts off')));
const projectFixture=JSON.parse(fs.readFileSync(path.join(root,'.github/reader-qa/project-cards-r5.json')));
const projectCatalog=projectFixture['housing-projects.html'];
const addedIds=new Set(Object.keys(projectCatalog.cards));
const addedURLs=projectCatalog.order.filter(id=>addedIds.has(id)).map(id=>'housing-projects.html#'+id);
assert.equal(addedURLs.length,addedIds.size);
const addedURLSet=new Set(addedURLs);
assert.deepEqual(Array.from(data.filter(row=>addedURLSet.has(row.url)),row=>row.url),addedURLs);
// The audit successor verifies the entire candidate separately. Keep the R5
// record pin on the original index for the earlier release assertion.
const predecessorContext={window:{}};
const predecessorIndex=require('node:child_process').execFileSync('git',
 ['show','85a9cdc86362fbd6bbab061b6cc5f6e919900940:assets/search-index.js'],{cwd:root,encoding:'utf8'});
vm.runInNewContext(predecessorIndex,predecessorContext);
const priorRecords=predecessorContext.window.HAP_SEARCH_INDEX.records.filter(row=>!addedURLSet.has(row.url));
assert.equal(priorRecords.length,382);
assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(priorRecords)).digest('hex'),'026265d7e91be5f73fc9fa4a4424e56e4312be7c62069191382ace598a282a01');
const pimaUrls = [
  'evidence.html#src-126', 'evidence.html#src-127',
  'research-updates.html#pima-mortgage-revenue-bonds-2026-11-24',
];
const session = JSON.parse(fs.readFileSync(path.join(root,'.github/reader-qa/tucson-session.json')));
const sessionURL = new URL(session.destination).pathname.slice(1) + new URL(session.destination).hash;
const ruralUpdateURL = 'research-updates.html#pima-rural-csbg-faq-2026-12-02';
const ruralUpdates = data.filter(row => row.url === ruralUpdateURL);
const casitas = data.filter(row => row.url === "housing-help.html#casitas-on-park-homeownership");
assert.equal(casitas.length, 1);
const oldCasitas=oldSections.filter(r=>r.url===casitas[0].url);
assert.equal(oldCasitas.length,1);
assert.match(oldCasitas[0].text,/first 10 homes/);
assert.match(casitas[0].text,/March 31, 2027, for the first 10 of 21 planned homes/);
assert.match(casitas[0].text,/within 30 days of receiving it/);
assert(!casitas[0].text.includes('December 31, 2026'));
const fundingAdditions=data.filter(r=>/^funding-explorer\.html#(?:ffy\d{4}-|cfp-az)/.test(r.url));
assert.equal(fundingAdditions.length,64);
assert.equal(require('node:crypto').createHash('sha256').update(fundingAdditions.map(r=>r.url.split('#')[1]).sort().join('\n')).digest('hex'),
  'd84c80e87501f31c9109d16b9eba76c21eb23b882f70320f1e1b25b7ec4c01b7');
// Seven Dec. 16 funding destinations and one Dec. 17 question supplement the prior inventory.
const decemberURLs=[
  "funding-explorer.html#tuc-d16-shtf-26-prim",
  "funding-explorer.html#tuc-d16-shtf-26-sister",
  "funding-explorer.html#tuc-d16-shtf-27-tucson",
  "funding-explorer.html#tuc-d16-shtf-27-magnotto",
  "funding-explorer.html#tuc-d16-htf-568-24",
  "funding-explorer.html#tuc-d16-htf-503-26",
  "funding-explorer.html#tuc-d16-cdbg19-city",
  "questions-records.html#FQ-035"
];
assert.deepEqual(Array.from(oldSections.filter(row=>decemberURLs.includes(row.url)),row=>row.url),decemberURLs);
const currentDecemberURLs=[...decemberURLs.slice(0,-1),'questions-records.html#q-035'];
assert.deepEqual(Array.from(data.filter(row=>currentDecemberURLs.includes(row.url)),row=>row.url),currentDecemberURLs);
for(const alias of ['FQ-035','Q-035']){
 const hits=query(alias).map(x=>x.querySelector('a').href);
 assert.equal(hits.filter(url=>url===currentDecemberURLs.at(-1)).length,1,alias);
}
const adohURLs = [
  'funding-explorer.html#adoh-q1-title-tucson',
  'funding-explorer.html#adoh-q1-2027-tucson',
  'funding-explorer.html#TUC-D23-HTFQ1-917-26',
  'funding-explorer.html#TUC-D23-HTFQ1-920-24',
  'funding-explorer.html#TUC-D23-HTFQ1-925-24',
  'funding-explorer.html#SRC-D23-HTFQ1'
];
assert.deepEqual(Array.from(data.filter(row => adohURLs.includes(row.url)), row => row.url), adohURLs, 'exact six generated ADOH legacy sections');
// Eight current register routes replace five sections. All five earlier
// bookmarks and their enclosing articles are asserted in _january_legacy.py.
assert.equal(data.length,oldSections.length + 8 - 5);
assert.equal(data.length - (8 - 5) - ruralUpdates.length - casitas.length - fundingAdditions.length - decemberURLs.length - adohURLs.length, 569);
assert(!data.some(row=>row.url.startsWith('research-center.html')), 'Retired page is absent from search');
assert.equal(ruralUpdates.length, 1);
assert.equal(ruralUpdates[0].category, 'Updates');
assert.equal(query('"Rural grant FAQ for organizations"').filter(card => card.querySelector('a').href === ruralUpdateURL).length, 1);
for (const spec of [session.notice, session.control]) {
  const rows = data.filter(row => row.url === sessionURL && row.historical === spec.historical);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, spec.title);
  const links = query(spec.query).map(card => card.querySelector('a'));
  assert.equal(links.filter(link => link.href === sessionURL && link.textContent === spec.title).length, 1);
  if (!spec.historical) assert.equal(links.length, 1);
}
for (const url of pimaUrls) assert.equal(data.filter(record => record.url === url).length,1);
assert(data.every(r=>!r.url.startsWith('phoenix/')));
for(const [term,url] of [
 ['"Desert Cove"','research-updates.html#desert-cove-approvals-2026-11-19'],
 ['"Marana"','housing-help.html#resource-marana-school-support'],
 ['"42 of 83"','research-updates.html#hud-oversight']
])assert(query(term).some(r=>r.querySelector('a').href===url),url);
// Missing-index state must be useful and must not submit a query.
const failContext={window:{},document};vm.runInNewContext(fs.readFileSync(path.join(root,'assets/site-search.js'),'utf8'),failContext);assert(elements['site-search-form'].hidden);assert.match(elements['search-status'].textContent,/could not load/);
console.log('PASS: search results, titles, current/historical separation, phrases, IDs, amounts, categories, zero results, hostile input, pagination/focus, clear/reset and missing-index fallback. DOM logic test, not visual browser QA.');

const pchip=data.filter(r=>r.url==="research-updates.html#pchip-qa-2026-11-24");
assert.equal(pchip.length,1);assert.equal(pchip[0].category,"Updates");
assert.match(pchip[0].text,/December 10, 2026, at 11:59 p.m. MST/);
assert.match(pchip[0].text,/grant competition for eligible organizations/);
assert(query('"P-CHIP" "November 24"',"Updates").some(card=>String(card.querySelector("a").href).endsWith("#pchip-qa-2026-11-24")));
