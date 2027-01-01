import assert from 'node:assert/strict';
import {beforeJanuary} from './january-transition.mjs';
import {predecessorBeforeDec29} from './dec29-transition.mjs';
import {predecessorBeforeWording} from './wording-transition.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const bytes=readFileSync(new URL('./adoh-q1-transition.json',import.meta.url));
assert.equal(createHash('sha256').update(bytes).digest('hex'),'5057ac9b3a3b9383cf865d058681e736f4960087fbdcf8657f12cc690b11efac','exact reviewed ADOH transition fixture');
const transition=JSON.parse(bytes);
export const adohAdditions=transition.additions;
export const adohCoreCount=2257+adohAdditions.length;
// Validate the entire current delta first. Only an exact reviewed transition
// can be reversed for predecessor tests; no field, ID or record is ignored.
export function predecessorBeforeADOH(rows){
 if(rows.length===2523)rows=beforeJanuary(rows);
 if(rows.length===2470||rows.length===2520){
  rows=predecessorBeforeWording(rows);
  const raw=readFileSync(new URL('../../_data/post213-evidence.json',import.meta.url));
  assert.equal(createHash('sha256').update(raw).digest('hex'),'e788ae4194b65081de8e4a6fbc38f0112edb2234fb4444ee14a204e850d3a923','exact December 30 transition');
  const {changes}=JSON.parse(raw);
  const current=new Map(rows.map(r=>[r.key,r]));
  assert.equal(current.size,2470);
  for(const c of changes){
   assert.deepEqual(current.get(c.key),c.after,c.key);
   if(c.before===null)current.delete(c.key);else current.set(c.key,c.before);
  }
  assert.equal(current.size,2443);
  const prior=[...current.values()];
  assert.deepEqual(rows.map(r=>r.key),prior.map(r=>r.key).concat(changes.filter(c=>!c.before).map(c=>c.key)));
  rows=prior;
 }
 if(rows.length===2443){
  const data=readFileSync(new URL('../../_data/post212-evidence.json',import.meta.url));
  assert.equal(createHash('sha256').update(data).digest('hex'),'b0168ffd61d199a3907bb6b7cb8d4b0f148001c036a1732d49642f3cbce6988f');
  const t=JSON.parse(data);
  const current=new Map(rows.map(r=>[r.key,r]));
  for(const c of [...t.changes,...t.notices]){
   assert.deepEqual(current.get(c.key),c.after,c.key);
   if(c.before===null)current.delete(c.key);else current.set(c.key,c.before);
  }
  assert.equal(current.size,2405);
  const prior=[...current.values()];
  assert.deepEqual(rows.map(r=>r.key),prior.map(r=>r.key).concat(t.changes.filter(c=>!c.before).map(c=>c.key)));
  rows=prior;
 }
 if(rows.length===2405)rows=predecessorBeforeDec29(rows);
 const fullHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
 // Check complete current rows before restoring exactly the #210 inventory.
 const raw=readFileSync(new URL('./p8-p14-transition.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'bb5b38ff9645b533dcc6ac8dc8e0c23cc1cafec4f6f26f96a2f25c7492461d23');
 const review=JSON.parse(raw);
 assert.equal(rows.length,2360);
 assert.equal(new Set(rows.map(r=>r.key)).size,2360);
 assert.equal(new Set(rows.map(r=>r.scope+':'+r.id)).size,2360);
 assert.equal(fullHash(rows.slice(2339)),review.additions,'exact 21 new sources, order and citations');
 rows=rows.slice(0,2339);
 for(const [key,length,citations,locator,after,before] of review.extensions){
  const i=rows.findIndex(r=>r.key===key);assert(i>=0,key);
  const r=rows[i];assert.equal(fullHash(r),after,key+' current row');
  rows[i]={...r,desc:r.desc.slice(0,length),citations:r.citations.slice(0,citations),locator:r.locator.slice(0,locator)};
  assert.equal(fullHash(rows[i]),before,key+' #210 row');
 }
 // Verify every appended source and the four complete extended rows before
 // restoring the exact #201 projection for all previous guards.
 assert.equal(rows.length,2339);
 assert.equal(new Set(rows.map(r=>r.key)).size,2339);
 assert.equal(new Set(rows.map(r=>r.scope+':'+r.id)).size,2339);
 assert.equal(fullHash(rows.slice(2267)),'49a0f74decce40f4c208b18565d1a17d58470105cb5429b9ec4d824c656a3c78','exact 72 source cards and order');
 rows=rows.slice(0,2267);
 // Reverse only the three exact P6 enhancements before historical guards.
 for(const [key,length,citations,pin] of [
  ['tucson:tucson:evidence.html#src-023',788,1,'baf7562909d84de1eb3edb68a5c3d2d938a579d2075babf77f703060c315a41f'],
  ['tucson:tucson:evidence.html#src-074',47,1,'065d24e8a6ab7a12398937ccb2ae1846c5c5b9f882711220528f29c68ef416be'],
  ['tucson:tucson:evidence.html#src-108',54,1,'a6d7e5f917a6a038d7554d8e280a3f418686baa0c5276fa4c24d4be83197cce5']
 ]){
  const i=rows.findIndex(r=>r.key===key);assert(i>=0,key);
  assert.equal(fullHash(rows[i]),pin,key+' exact P6 full row');
  rows[i]={...rows[i],desc:rows[i].desc.slice(0,length),citations:rows[i].citations.slice(0,citations)};
 }
 for(const [key,length,pin] of [
  [
    "phoenix:PHX-FM17-HSC-CEILING",
    526,
    "3917de27a048d40c120f63258bff19293c54fa91fa3755fb92f416cdc77120b3"
  ],
  [
    "phoenix:PHX-SRC-034",
    51,
    "f92c6521fb1d7cc5a6c5a91067855079f45a33233b67ea47d0ed8596f175cf8d"
  ],
  [
    "phoenix:PHX-SRC-MC-CAPER-PY2025",
    125,
    "78f601b88c48f312ade7fe812950c480cfab9f502ad31fdab2228197ca7ef7ef"
  ],
  [
    "tucson:tucson:evidence.html#src-023",
    476,
    "5a09ebd207c1fa954225b2b78fd819d6a568d54c4eec963f8058c45222d61e0a"
  ]
]) {
  const i=rows.findIndex(r=>r.key===key);
  assert(i>=0,key);
  assert.equal(fullHash(rows[i]),pin,key+' full reviewed row');
  rows[i]={...rows[i],desc:rows[i].desc.slice(0,length)};
 }
 // Verify the exact Gila River card and county source suffix before the unchanged ADOH checks.
 assert.equal(rows.length,adohCoreCount+3);
 const gila=rows.at(-1);
 assert.equal(gila.key,'phoenix:GRIC-IHBG-2026-03','exact Gila River identity');
 assert.equal(createHash('sha256').update(JSON.stringify(gila)).digest('hex'),
  '905bfe7ba37ea7d25bebddc61bef3134b581ab54afb85b1e5f13d501ce742f96','all approved Gila River fields');
 rows=rows.slice(0,-1);
 assert.equal(new Set(rows.map(r=>r.key)).size,adohCoreCount+2);
 assert.equal(new Set(rows.map(r=>r.scope+':'+r.id)).size,adohCoreCount+2);
 assert.equal(createHash('sha256').update(JSON.stringify(rows.slice(adohCoreCount))).digest('hex'),
  'b0986d620008ad8bcce59e2feb054184da8110bba61a63e88a83e20d7fd34e26','all county source fields in reviewed order');
 rows=rows.slice(0,adohCoreCount);
 assert.equal(rows.length,adohCoreCount,'exact current core count');
 assert.equal(new Set(rows.map(r=>r.key)).size,adohCoreCount,'no duplicate keys');
 assert.equal(new Set(rows.map(r=>r.scope+':'+r.id)).size,adohCoreCount,'no duplicate regional IDs');
 assert.deepEqual(rows.slice(2257),adohAdditions,'all seven additions, every field and order');
 const prior=structuredClone(rows.slice(0,2257));
 for(const update of transition.canonical_updates){
  const index=prior.findIndex(r=>r.key===update.key);
  assert(index>=0,'canonical predecessor is present');
  assert.deepEqual(prior[index],update.after,'canonical update matches the reviewed full record');
  prior[index]=structuredClone(update.before);
 }
 return prior;
}
