import assert from 'node:assert/strict';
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
 // Verify every appended source and the four complete extended rows before
 // restoring the exact #201 projection for all previous guards.
 assert.equal(rows.length,2316);
 assert.equal(new Set(rows.map(r=>r.key)).size,2316);
 assert.equal(new Set(rows.map(r=>r.scope+':'+r.id)).size,2316);
 const fullHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
 assert.equal(fullHash(rows.slice(2267)),'7c8a7c695285d1812c4d710e82f084e9b2a07f28ef3c366d9d7dedce40fd12c2','exact 49 source cards and order');
 rows=rows.slice(0,2267);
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
