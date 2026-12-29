import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {adohCoreCount,predecessorBeforeADOH} from './adoh-q1-transition.mjs';

const parseIndex=raw=>JSON.parse(raw.slice(raw.indexOf('=')+1).split(';\n',1)[0]);
const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'
 ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value;
const digest=value=>createHash('sha256').update(JSON.stringify(ordered(value))).digest('hex');
// B1 permits exactly the three reviewed citation transitions in historical projections.
const b1Bytes=readFileSync(new URL('../../_data/one-pima-b1-citations.json',import.meta.url));
assert.equal(createHash('sha256').update(b1Bytes).digest('hex'),
 '7f907ea76813407cec4b7c5e0f1c1c839e9580108a2c6354c36156e0696ad8c5','exact B1 citation specification');
const b1=JSON.parse(b1Bytes);
assert.equal(b1.length,3);

export const decemberAdditions=JSON.parse(readFileSync(new URL('../../data/december-evidence-records.json',import.meta.url))).records;
// Pin the original slice by its reviewed full-field digest. The Phoenix job
// uses a shallow checkout, so its historical commit object is not required.
export const decemberBaseline=predecessorBeforeADOH(parseIndex(readFileSync(new URL('../../assets/unified-search-data.js',import.meta.url),'utf8'))).slice(0,2177);
assert.equal(decemberBaseline.length,2177,'reviewed #175 core inventory');
// WEB-CRAY-02: reverse only the exact reviewed citation correction for
// the historical #175 digest; current inventory still requires the corrected
// fields and every other field, order, record and citation remains pinned.
// Check the eleven reviewed destinations before projecting the older URLs
// solely for historical hashes. Full current rows are still compared below.
const routeIDs=[
 'PHX-HAMC-003', 'PHX-EXT-PROJECT-005', 'PHX-TEMPE-002',
 'PHX-TEMPE-003', 'PHX-TEMPE-004', 'PHX-AZ-003',
 'PHX-EXT-PROJECT-116', 'PHX-EXT-PROJECT-117', 'PHX-ON-PROJECT-102',
 'PHX-ON-PROJECT-103', 'PHX-ON-US-001'
];
function priorSourceRoutes(rows) {
 const copy=structuredClone(rows);
 for(const change of b1) {
  const matches=copy.filter(row=>row.key===change.key);
  assert.equal(matches.length,1,change.key+' unique B1 identity');
  for(const [field,value] of Object.entries(change.after)) {
   assert.deepEqual(matches[0][field],value,change.key+' exact B1 '+field);
   matches[0][field]=structuredClone(change.before[field]);
  }
 }

 // Pin the selected HUD notes by key and full wording before checking history.
 const primary=' On December 26, 2026, the cited primary source link returned HTTP 404. The original citation is retained. This access check does not change the dated finding.';
 const supporting=primary.replace('primary source','supporting source');
 const noted=copy.filter(r=>r.limit?.endsWith(primary)||r.limit?.endsWith(supporting));
 assert.equal(noted.length,90);
 assert.equal(digest(noted.map(r=>[r.key,r.limit])),'5edc1c0dc446721c463dce80d34bb7ff19f538b898990c625f48703938504a0f','exact HUD access decisions');
 for(const r of noted) {
  const tail=r.limit.endsWith(primary)?primary:supporting;
  r.limit=r.limit.slice(0,-tail.length);
 }
 for(const id of routeIDs) {
  const hits=copy.filter(r=>r.key==='phoenix:'+id);
  assert.equal(hits.length,1,id);
  const row=hits[0], root='https://housingaccountabilityproject.org/phoenix/';
  assert.deepEqual([row.scope,row.id,row.type,row.live],
   ['phoenix',id,'Sources',root+'records.html#source-'+id],id+' canonical source');
  row.live=root+'index.html#source-'+id;
 }
 return copy;
}
const historicalBaseline=priorSourceRoutes(decemberBaseline);
const craycroft=historicalBaseline.filter(row=>row.key==='tucson:project-pub-002');
assert.equal(craycroft.length,1,'exact existing Craycroft identity');
const cray=craycroft[0];
const correctedURL='https://www.tucsonaz.gov/Departments/Housing-and-Community-Development/HCD-News/Copy-of-Notice-of-Intent-to-Request-Release-of-Funds-August-2026-';
const correctedLabel='City of Tucson · Craycroft Towers and Lee Street Duplexes · August 2026 notice';
assert.deepEqual([cray.url,cray.locator,cray.citations[0].url,cray.citations[0].label],
 [correctedURL,correctedLabel,correctedURL,correctedLabel],'exact reviewed current Craycroft citation');
const historicalURL='https://pro.tucsonaz.gov/permitdetails/TC-COM-0625-01140/';
const historicalLabel='City construction permit TC-COM-0625-01140';
cray.url=historicalURL;
cray.locator=historicalLabel;
cray.citations[0].url=historicalURL;
cray.citations[0].label=historicalLabel;
// WEB-404-03 changes only this reviewed description. Preserve the historical
// digest by reversing that exact transition in the historical clone only.
const motel=historicalBaseline.filter(row=>row.key==='phoenix:phoenix:resource-motel-eligibility');
assert.equal(motel.length,1,'exact existing motel reference');
const historicalMotelDescription="Federal homelessness definitions generally include a motel stay paid for by a charity or government program as emergency shelter. Maricopa County’s future provider solicitation also allows hotel or motel vouchers when congregate emergency shelter is unavailable.";
const motelAccessNote="County source access checked December 24, 2026: document 124877 returned HTTP 404. Its historical citation to PDF pages 5 and 20 is retained, but those pages could not be reopened. This link failure does not establish current intake status or household eligibility.";
assert.equal(motel[0].desc,historicalMotelDescription+' '+motelAccessNote,'exact reviewed current motel description');
motel[0].desc=historicalMotelDescription;
// WEB-DC-EXEC-04: verify the complete reviewed current row before projecting
// only its historical limit and citations for the original inventory digest.
const dc=historicalBaseline.filter(row=>row.key==='tucson:tucson:desert-cove-approvals-2026-11-19');
assert.equal(dc.length,1,'unique Desert Cove identity');
assert.equal(digest(dc[0]),'907149edce6c4a19ba25f04b94bb8470b3bdf5565c972efafeae024514d791de','exact reviewed Desert Cove row');
const dcBefore={"limit":"The City lists capacity at up to 40 beds. That is not a count of vacancies or people served. The approvals do not establish that both parties signed the agreement, that any funds were paid, or what services were delivered.","citations":[{"url":"https://pima.legistar.com/LegislationDetail.aspx?GUID=AF256A0D-00E3-45A2-99FD-1BD65A18974E&ID=8309181","label":"County approval · File ID 20982, November 10, 2026"},{"url":"https://pima.legistar.com/View.ashx?GUID=683179DD-6CD1-4A98-A7F4-D3B19C44438E&ID=16114451&M=F#page=5","label":"County agreement · PDF pp. 5–6: contract PO2600030846, term and cap; p. 9: execution page"},{"url":"https://content.govdelivery.com/accounts/AZTUCSON/bulletins/4331aa1","label":"City approval and agreement materials · November 17, 2026"},{"url":"https://tucsonaz.hylandcloud.com/221agendaonline/Documents/ViewDocument/RESOLUTION%2024215.pdf?documentType=Agenda&isSection=false&itemId=80869&meetingId=1964&publishId=207511#page=1","label":"City Resolution 24215 · adopted November 17, 2026"},{"url":"https://tucsonaz.hylandcloud.com/221agendaonline/Documents/ViewDocument/EXHIBIT%20A%20TO%20RESOLUTION%2024215.pdf?documentType=Agenda&isSection=false&itemId=80869&meetingId=1964&publishId=207512#page=1","label":"City agreement · PDF pp. 1–2: the same County contract and cap; p. 5: execution page"}]};
Object.assign(dc[0],dcBefore);
assert.equal(digest(historicalBaseline),'249caa3ef72876287aba2e4ff0711d0666fe1ac3dda0fa619f1e00f041926331','every historical original field remains pinned after exact reviewed citation transition');
assert.equal(decemberAdditions.length,80,'exact approved additions');
assert.equal(digest(decemberAdditions),'86a8b7a25cc9885bc652a7f49f8f2e3f3c2b0e050c67398be40e4ac801382180','every approved new field remains pinned');
assert.deepEqual(['Funding','Sources','Findings'].map(type=>decemberAdditions.filter(row=>row.type===type).length),[53,24,3]);
assert.deepEqual(['tucson','phoenix','shared'].map(scope=>decemberAdditions.filter(row=>row.scope===scope).length),[30,40,10]);
// Compatibility export used by reader QA: current reviewed inventory count.
export const decemberCoreCount=adohCoreCount+3+72+21;

export function verifyDecemberInventory(rows) {
 rows=predecessorBeforeADOH(rows);
 assert.deepEqual(rows,[...decemberBaseline,...decemberAdditions],'exact approved baseline plus additions, including order, amounts, citations and aliases');
 assert.equal(new Set(rows.map(row=>row.key)).size,2257,'unique predecessor core keys');
 assert.equal(new Set(rows.map(row=>row.scope+':'+row.id)).size,2257,'unique predecessor regional IDs');
 assert.deepEqual(rows.filter(row=>row.pitReport).map(row=>[row.id,row.type]),
  [['TUC-PIT-REPORT','Sources'],['PHX-PIT-REPORT','Sources']],'exactly two consolidated PIT source cards');
 return priorSourceRoutes(rows.slice(0,2177));
}

if(process.argv[1]===fileURLToPath(import.meta.url)&&process.argv[2]==='--self-test') {
 const rows=parseIndex(readFileSync(new URL('../../assets/unified-search-data.js',import.meta.url),'utf8'));
 assert.equal(verifyDecemberInventory(rows).length,2177);
 const mutations=[
  ['old overview route',copy=>{copy.find(r=>r.id===routeIDs[0]).live='https://housingaccountabilityproject.org/phoenix/index.html#source-'+routeIDs[0];}],
  ['unrelated source field',copy=>{copy.find(r=>r.id===routeIDs[1]).url='https://example.invalid/';}],
  ['old field',copy=>{copy[0].lead='$1';}],
  ['new amount',copy=>{copy[2177].amountUSD+=1;}],
  ['new citation',copy=>{copy[2177].citations[0].url='https://example.invalid/unreviewed';}],
  ['removed original',copy=>{copy.splice(0,1);}],
  ['missing addition',copy=>{copy.pop();}],
  ['extra record',copy=>{copy.push(structuredClone(copy.at(-1)));}],
  ['PIT alias',copy=>{copy.find(r=>r.id==='PHX-PIT-REPORT').recordAliases.push('UNREVIEWED');}],
  ['PIT year',copy=>{copy.find(r=>r.id==='PHX-PIT-REPORT').years=[2027];}],
  ['Craycroft prior wrong URL',copy=>{copy.find(r=>r.key==='tucson:project-pub-002').url=historicalURL;}],
  ['Craycroft altered label',copy=>{copy.find(r=>r.key==='tucson:project-pub-002').locator='Unreviewed label';}],
  ['Craycroft unrelated second citation',copy=>{copy.find(r=>r.key==='tucson:project-pub-002').citations[1].url='https://example.invalid';}],
  ['Craycroft altered finding',copy=>{copy.find(r=>r.key==='tucson:project-pub-002').desc+=' Unreviewed outcome.';}],
  ['Craycroft wrong first citation',copy=>{copy.find(r=>r.key==='tucson:project-pub-002').citations[0].url=historicalURL;}],
 ];
 for(const [label,mutate]of mutations){const copy=structuredClone(rows);mutate(copy);assert.throws(()=>verifyDecemberInventory(copy),assert.AssertionError,label+' rejected');}
 console.log('PASS exact predecessor pins plus two full-record ADOH updates and seven exact additions; all fifteen unapproved mutations rejected');
}
