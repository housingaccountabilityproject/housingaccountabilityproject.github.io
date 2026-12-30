// Test-only reconstruction of immutable #214 after the exact approved prose stage.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const sha=value=>createHash('sha256').update(value).digest('hex');
const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
const pin=value=>sha(canonical(value));
const input=readFileSync(new URL('../../_data/reader-wording.json',import.meta.url));
assert.equal(sha(input),'e06427a714958940212a998dc2474ad108ca179e05d92541348690a2cc3b4c24','exact reviewed wording transition');
const transition=JSON.parse(input);
const candidateSHA='8414cd90ef761227e6a0f449153619d551138115b4e39c3176e5ae1cf8538b6d';
const baselineSHA='3c428292c31afca22a9a23afd1290d5bb7c43ec56e2f9778145ba42196c8acf3';

export function predecessorBeforeWording(rows) {
  const scope={2470:'core',128:'cards',2598:'rows'}[rows.length];
  assert(scope,'unexpected wording record set');
  const digest=pin(rows);
  // Historical controls may supply the immutable baseline itself.
  if(digest===transition.pins[scope+'Before'])return structuredClone(rows);
  assert.equal(digest,transition.pins[scope+'After'],'complete approved wording, fields, identities and order');
  const prior=structuredClone(rows), current=new Map(rows.map(r=>[r.key,r]));
  const byKey=new Map(prior.map(r=>[r.key,r]));
  assert.equal(byKey.size,rows.length);
  const fields=new Map();
  for(const e of transition.recordFields){
    if(!byKey.has(e.key))continue;
    assert(['desc','limit','evidenceNotes'].includes(e.field));
    assert.deepEqual(byKey.get(e.key)[e.field],e.after,e.key+' '+e.field+' reviewed after');
    byKey.get(e.key)[e.field]=structuredClone(e.before);
    assert(!fields.has(e.key+'|'+e.field),'duplicate prose proposal');
    fields.set(e.key+'|'+e.field,e);
  }
  let verified=0;
  for(const before of prior){
    const after=current.get(before.key);
    assert.deepEqual(Object.keys(after),Object.keys(before),'record field names/order');
    for(const field of Object.keys(before)){
      const e=fields.get(before.key+'|'+field);
      if(e){assert.deepEqual(before[field],e.before);assert.deepEqual(after[field],e.after);verified++;}
      else assert.deepEqual(after[field],before[field],before.key+' protected '+field);
    }
  }
  assert.equal(verified,fields.size);
  assert.equal(pin(prior),transition.pins[scope+'Before'],'full canonical #214 fields and order');
  return prior;
}

export function verifyWordingSearch(raw) {
  assert.equal(sha(raw),candidateSHA,'exact candidate Search asset bytes');
  const text=raw.toString();
  const read=name=>JSON.parse(text.split('window.'+name+'=')[1].split(';\n')[0]);
  const core=read('HAP_UNIFIED_RECORDS'), passages=read('HAP_PUBLIC_PASSAGES');
  assert.equal(pin(passages),transition.pins.passagesAfter,'all passage fields and 53 extensions');
  assert.equal(pin([...core,...passages.cards]),transition.pins.rowsAfter,'all 2598 current rows');
  const priorCore=predecessorBeforeWording(core);
  const priorPassages={...passages,cards:predecessorBeforeWording(passages.cards)};
  assert.equal(pin(priorPassages),transition.pins.passagesBefore);
  assert.equal(pin([...priorCore,...priorPassages.cards]),transition.pins.rowsBefore);
  const serialize=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  const restored=text.replace('window.HAP_UNIFIED_RECORDS='+serialize(core)+';\n',
    'window.HAP_UNIFIED_RECORDS='+serialize(priorCore)+';\n').replace(
    'window.HAP_PUBLIC_PASSAGES='+serialize(passages)+';\n',
    'window.HAP_PUBLIC_PASSAGES='+serialize(priorPassages)+';\n');
  assert.equal(sha(restored),baselineSHA,'byte-exact original Search asset, including metadata and serialization');
  return Buffer.from(restored);
}

// Direct invocation proves the positive stages and adversarial rejection paths.
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const raw=readFileSync(new URL('../../assets/unified-search-data.js',import.meta.url));
  const original=verifyWordingSearch(raw);
  const read=b=>JSON.parse(b.toString().split('window.HAP_UNIFIED_RECORDS=')[1].split(';\n')[0]);
  const rows=read(raw), prior=read(original);
  assert.deepEqual(predecessorBeforeWording(rows),prior);
  assert.deepEqual(predecessorBeforeWording(prior),prior);
  assert.equal(sha(raw),candidateSHA,'candidate bytes never modified');
  const changes=[
    ['approved prose altered',r=>{r.find(x=>x.key===transition.recordFields[0].key)[transition.recordFields[0].field]+=' altered';}],
    ['unapproved wording',r=>{r[0].desc+=' unapproved';}],
    ['source label',r=>{r.find(x=>x.citations.length).citations[0].label+=' altered';}],
    ['source locator',r=>{r[0].locator+=' altered';}],
    ['source URL',r=>{r[0].url='https://example.invalid/';}],
    ['amount',r=>{r[0].lead='$1';}],
    ['title',r=>{r[0].title+=' altered';}],
    ['ID',r=>{r[0].id+='-altered';}],
    ['metadata',r=>{r[0].stage+=' altered';}],
    ['row order',r=>{[r[0],r[1]]=[r[1],r[0]];}],
    ['extra record',r=>r.push(structuredClone(r[0]))],
    ['missing record',r=>r.pop()],
    ['extra field',r=>{r[0].unapproved=true;}],
  ];
  for(const [name,mutate]of changes){const copy=structuredClone(rows);mutate(copy);assert.throws(()=>predecessorBeforeWording(copy),assert.AssertionError,name);}
  for(const suffix of [' ','\n/* unapproved */'])assert.throws(()=>verifyWordingSearch(Buffer.concat([raw,Buffer.from(suffix)])),assert.AssertionError);
  const altered=structuredClone(prior);altered[0].title+=' altered';
  assert.throws(()=>predecessorBeforeWording(altered),assert.AssertionError,'altered historical baseline');
  console.log(JSON.stringify({status:'PASS',candidateSHA,restoredBaselineSHA:sha(original),exactResearchProposals:2346,positiveStages:3,negativeControls:changes.map(([name])=>name).concat(['asset whitespace','asset injected content','baseline mutation'])}));
}
