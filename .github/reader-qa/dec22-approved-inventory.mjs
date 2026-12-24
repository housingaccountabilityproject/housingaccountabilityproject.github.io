import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {adohCoreCount,predecessorBeforeADOH} from './adoh-q1-transition.mjs';

const parseIndex=raw=>JSON.parse(raw.slice(raw.indexOf('=')+1).split(';\n',1)[0]);
const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'
 ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value;
const digest=value=>createHash('sha256').update(JSON.stringify(ordered(value))).digest('hex');
export const decemberAdditions=JSON.parse(readFileSync(new URL('../../data/december-evidence-records.json',import.meta.url))).records;
// Pin the original slice by its reviewed full-field digest. The Phoenix job
// uses a shallow checkout, so its historical commit object is not required.
export const decemberBaseline=predecessorBeforeADOH(parseIndex(readFileSync(new URL('../../assets/unified-search-data.js',import.meta.url),'utf8'))).slice(0,2177);
assert.equal(decemberBaseline.length,2177,'reviewed #175 core inventory');
assert.equal(digest(decemberBaseline),'249caa3ef72876287aba2e4ff0711d0666fe1ac3dda0fa619f1e00f041926331','every original field remains pinned');
assert.equal(decemberAdditions.length,80,'exact approved additions');
assert.equal(digest(decemberAdditions),'86a8b7a25cc9885bc652a7f49f8f2e3f3c2b0e050c67398be40e4ac801382180','every approved new field remains pinned');
assert.deepEqual(['Funding','Sources','Findings'].map(type=>decemberAdditions.filter(row=>row.type===type).length),[53,24,3]);
assert.deepEqual(['tucson','phoenix','shared'].map(scope=>decemberAdditions.filter(row=>row.scope===scope).length),[30,40,10]);
// Compatibility export used by reader QA: current reviewed inventory count.
export const decemberCoreCount=adohCoreCount;

export function verifyDecemberInventory(rows) {
 rows=predecessorBeforeADOH(rows);
 assert.deepEqual(rows,[...decemberBaseline,...decemberAdditions],'exact approved baseline plus additions, including order, amounts, citations and aliases');
 assert.equal(new Set(rows.map(row=>row.key)).size,2257,'unique predecessor core keys');
 assert.equal(new Set(rows.map(row=>row.scope+':'+row.id)).size,2257,'unique predecessor regional IDs');
 assert.deepEqual(rows.filter(row=>row.pitReport).map(row=>[row.id,row.type]),
  [['TUC-PIT-REPORT','Sources'],['PHX-PIT-REPORT','Sources']],'exactly two consolidated PIT source cards');
 return rows.slice(0,2177);
}

if(process.argv[1]===fileURLToPath(import.meta.url)&&process.argv[2]==='--self-test') {
 const rows=parseIndex(readFileSync(new URL('../../assets/unified-search-data.js',import.meta.url),'utf8'));
 assert.equal(verifyDecemberInventory(rows).length,2177);
 const mutations=[
  ['old field',copy=>{copy[0].lead='$1';}],
  ['new amount',copy=>{copy[2177].amountUSD+=1;}],
  ['new citation',copy=>{copy[2177].citations[0].url='https://example.invalid/unreviewed';}],
  ['removed original',copy=>{copy.splice(0,1);}],
  ['missing addition',copy=>{copy.pop();}],
  ['extra record',copy=>{copy.push(structuredClone(copy.at(-1)));}],
  ['PIT alias',copy=>{copy.find(r=>r.id==='PHX-PIT-REPORT').recordAliases.push('UNREVIEWED');}],
  ['PIT year',copy=>{copy.find(r=>r.id==='PHX-PIT-REPORT').years=[2027];}],
 ];
 for(const [label,mutate]of mutations){const copy=structuredClone(rows);mutate(copy);assert.throws(()=>verifyDecemberInventory(copy),assert.AssertionError,label+' rejected');}
 console.log('PASS exact predecessor pins plus two full-record ADOH updates and seven exact additions; all eight unapproved mutations rejected');
}
