import assert from 'node:assert/strict';
import {beforeJanuary,verifyJanuarySearch} from './january-transition.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {verifyDecemberInventory} from './dec22-approved-inventory.mjs';
import {verifyEvidenceSearch,verifyWordingSearch} from './wording-transition.mjs';
import {predecessorBeforeADOH} from './adoh-q1-transition.mjs';
const parse=t=>JSON.parse(t.slice(t.indexOf('=')+1).split(';\n',1)[0]);
const raw=readFileSync(new URL('../../assets/unified-search-data.js',import.meta.url));
const wording=parse(verifyEvidenceSearch(raw).toString());
const current=parse(raw.toString());
const rows=parse(verifyJanuarySearch(raw).toString());
assert.deepEqual(beforeJanuary(current),rows);
assert.equal(current.length+128,2651);
assert.equal(verifyDecemberInventory(current).length,2177);
const januaryPIT=current.filter(r=>r.pitReport);
assert.deepEqual(januaryPIT.map(r=>r.id),['TUC-PIT-REPORT','PHX-PIT-REPORT']);
assert(januaryPIT[0].desc.includes('2,130 in 2026') && januaryPIT[0].related.includes('Q-039'));
assert(januaryPIT[1].desc.includes('9,726 in 2026'));
const historical=parse(verifyWordingSearch(raw).toString());
assert.equal(verifyDecemberInventory(rows).length,2177);
const before=predecessorBeforeADOH(rows);
assert.equal(before.length,2257);
assert.equal(wording.length+128,2598);
assert.equal(rows.length+128,2648);
const pit=rows.filter(r=>r.pitReport);
assert.deepEqual(pit,wording.filter(r=>r.pitReport),'no PIT changes from #215');
assert.deepEqual(pit.map(r=>r.id),['TUC-PIT-REPORT','PHX-PIT-REPORT']);
for(const r of pit)assert.equal(r.limit,'Persons on single night; missing years are not zero. Countywide counts separate from city-only figures, monthly HMIS households, HIC beds, funding and outcomes.');
assert.deepEqual(historical.filter(r=>r.pitReport),before.filter(r=>r.pitReport),'PIT cards unchanged in full');
assert.equal(rows.find(r=>r.id==='PHX-D16-HTF-538-25').lead,'$55,248.53');
const mutations=[
 ['Dec30 El Camino correction changed',r=>{r.find(x=>x.id==='TUC-PROP-EL-CAMINO-PO2500034691').desc+=' signed covenant';}],
 ['Dec30 repeated URL locator removed',r=>{r.find(x=>x.id==='AZ-S9-HCV-202609').citations.pop();}],
 ['Dec30 unrelated mutation',r=>{r[0].title+=' drift';}],
 ['new source missing',r=>{r.splice(2339,1);}],
 ['new source order',r=>{[r[2339],r[2340]]=[r[2340],r[2339]];}],
 ['new award as payment',r=>{r[2339].stage='Cleared payment';}],
 ['Amazon source lost',r=>{r.find(x=>x.id==='SRC-112').citations.pop();}],
 ['changed audit locator',r=>{r.find(x=>x.id==='SRC-332').locator='p1';}],
 ['altered ICS amount',r=>{r.find(x=>x.id==='TUC-A24-ICS-FY26').desc+='$1';}],
 ['Gila River changed amount',r=>{r[2266].desc=r[2266].desc.replace('535,800','535,801');}],
 ['Gila River changed source',r=>{r[2266].url='https://example.invalid/';}],
 ['Gila River changed outcome',r=>{r[2266].desc+=' Housing retention verified.';}],
 ['Gila River duplicate',r=>{r.push(structuredClone(r[2266]));}],
 ['Gila River missing',r=>{r.splice(2266,1);}],
 ['audit source missing',r=>{r.pop();}],
 ['audit duplicate',r=>{r[2267]=structuredClone(r[2268]);}],
 ['audit citation',r=>{r.at(-1).citations[0].url='https://example.invalid/';}],
 ['audit amount',r=>{r[2267].desc=r[2267].desc.replace('23,875,929','23,875,930');}],
 ['audit outcome',r=>{r[2267].desc+=' Payment verified.';}],
 ['county draw',r=>{r.find(x=>x.id==='PHX-SRC-MC-CAPER-PY2025').desc+=' Payment verified.';}],
 ['unrelated pre-December record field',r=>{r[0].lead='$1';}],
 ['unrelated December amount',r=>{r[2177].amountUSD+=1;}],
 ['unrelated December citation',r=>{r[2177].citations[0].url='https://example.invalid/unreviewed';}],
 ['original omitted',r=>{r.splice(0,1);}],
 ['original duplicated in place',r=>{r[1]=structuredClone(r[0]);}],
 ['original duplicated as extra',r=>{r.push(structuredClone(r[0]));}],
 ['original order changed',r=>{[r[0],r[1]]=[r[1],r[0]];}],
 ['reviewed addition omitted',r=>{r.pop();}],
 ['reviewed addition duplicated',r=>{r[r.length-1]=structuredClone(r[r.length-2]);}],
 ['addition amount changed',r=>{r.find(x=>x.id==='TUC-D23-HTFQ1-917-26').lead='$95,789.96';}],
 ['addition citation changed',r=>{r.find(x=>x.id==='TUC-D23-HTFQ1-917-26').citations[0].url='https://example.invalid';}],
 ['addition period changed',r=>{r.find(x=>x.id==='TUC-D23-HTFQ1-917-26').period='Q1 SFY2026';}],
 ['award FY substituted as spending year',r=>{r.find(x=>x.id==='TUC-D23-HTFQ1-917-26').years=[2023];}],
 ['held geography invented',r=>{r.find(x=>x.id==='TUC-D23-HTFQ1-917-26').place='MesaCAN local allocation';}],
 ['canonical Q3 amount overwritten',r=>{r.find(x=>x.id==='PHX-D16-HTF-538-25').lead='$147,206.46';}],
 ['canonical Q1 wording altered',r=>{r.find(x=>x.id==='project-pub-005').desc+=' Occupancy verified.';}],
 ['canonical prior citation lost',r=>{r.find(x=>x.id==='PHX-D16-HTF-538-25').citations.shift();}],
 ['canonical destination changed',r=>{r.find(x=>x.id==='project-pub-005').live+='-duplicate';}],
 ['PIT card omitted in place',r=>{r[r.findIndex(x=>x.id==='PHX-PIT-REPORT')]=structuredClone(r[0]);}],
 ['PIT alias changed',r=>{r.find(x=>x.id==='PHX-PIT-REPORT').recordAliases.push('UNREVIEWED');}],
 ['PIT year changed',r=>{r.find(x=>x.id==='PHX-PIT-REPORT').years=[2027];}],
 ['P7 expense changed',r=>{r.find(x=>x.id==='TUC-PROP-EMERGE-PIMA-FY26-EXPENSES').desc+=' Cleared payment verified.';}],
 ['P7 citation changed',r=>{r.find(x=>x.id==='TUC-PROP-EL-CAMINO-PO2500034691').citations[0].url='https://example.invalid/';}],
];
for(const stage of [historical,wording,rows,current])for(const [label,mutate] of mutations){
 const copy=structuredClone(stage);mutate(copy);
 assert.notDeepEqual(copy,stage,label+' must change its input');
 assert.throws(()=>verifyDecemberInventory(copy),assert.AssertionError,label+' must fail');
}
const result={status:'PASS',intended_candidate:'PASS',preserved_predecessor_core:before.length,restored_PIT_cards:2,verified_current_PIT_cards:2,mutation_stages:['#214','#215','#219','January candidate'],total_entries:2651,negative_controls:mutations.map(([test])=>({test,status:'REJECTED AS REQUIRED'}))};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
