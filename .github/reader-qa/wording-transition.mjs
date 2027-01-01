// Test-only reconstruction of immutable #215 and #214 under the approved evidence and wording stages.
import assert from 'node:assert/strict';
import {beforeJanuary,verifyJanuarySearch} from './january-transition.mjs';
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
const wordingSHA='8414cd90ef761227e6a0f449153619d551138115b4e39c3176e5ae1cf8538b6d';
const baselineSHA='3c428292c31afca22a9a23afd1290d5bb7c43ec56e2f9778145ba42196c8acf3';

const evidenceInput=readFileSync(new URL('../../_data/post215-evidence.json',import.meta.url));
assert.equal(sha(evidenceInput),'44d88d8e7eebda57d39fcb99e49c8ffed251ab5d77f8fd94b6570cc877702bb8','exact P36/P37 evidence transition');
const evidence=JSON.parse(evidenceInput);
const candidateSHA='f0612f97f4b96b4f4e9d9622495cc5cfe9fa58aa76ae0963ac94e42fe248f9be';
const publishedSHA='e882130d2f50e8245becfe769cdd8fdbdcdb568df80abbb950ff3a8ccf8f86a3';
const serialize=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');

// Three PY2019 plans changed download ID only. Check the entire current set
// before comparing its 21 approved fields with the exact P36/P37 predecessor.
const currentPins={
  core:'cd86d76854e20a217b2667264ec032e3aa16685047a9ccc6a729ec8c0fdbf6a3',
  all:'0559f79f6efa547071920da64da76beed2cdf7dd15981fbf7313deb61f42384b'
};
function planPredecessor(rows){
  const scope=rows.length===2520?'core':'all';
  assert.equal(pin(rows),currentPins[scope],'exact current fields, HUD citations, keys and order');
  const prior=rows.slice(), prefix='https://cpd.hud.gov/cpd-public/api/con-plans/downloads/';
  for(const [before,after,keys] of [
    [10327,10331,['phoenix:CPD-AAP-10327','phoenix:FFY2019-MARICOPA-COUNTY-ESG','phoenix:FFY2019-MARICOPA-COUNTY-HOME']],
    [16474,16479,['phoenix:CPD-AAP-16474','phoenix:FFY2019-PHOENIX-ESG','phoenix:FFY2019-PHOENIX-HOME','phoenix:FFY2019-PHOENIX-HOPWA']],
    [10676,10681,['tucson:CPD-AAP-10676','tucson:tucson:funding-explorer.html#ffy2019-pima-county-esg']]
  ]){
    const url=rows.find(r=>r.key===keys[0]).url;
    assert(url.startsWith(prefix+after+'?fileName='));
    const old=prefix+before+url.slice((prefix+after).length);
    for(const key of keys){
      const i=rows.findIndex(r=>r.key===key), r=structuredClone(rows[i]);
      assert.equal(r.url,url);assert.equal(r.citations[0].url,url);
      r.url=r.citations[0].url=old;
      if(key===keys[0]){assert.equal(r.live,url);r.live=old;}
      prior[i]=r;
    }
  }
  return prior;
}

// Restore #215 only after proving every new row and each allowed replacement.
// Keep the original citation arrays and compare all protected fields and positions.
function predecessorBeforeEvidence(rows) {
  const {changes}=evidence;
  const scope=rows.length===2520?'core':'all';
  const published=planPredecessor(rows);
  assert.equal(pin(published),evidence[scope].after,'all approved P36/P37 fields, keys and order');
  assert.equal(changes.length,76);
  assert.equal(new Set(changes.map(c=>c.key)).size,76);
  const additions=changes.filter(c=>c.before===null);
  assert.equal(additions.length,50);
  assert.deepEqual(rows.slice(2470,2520).map(r=>r.key),additions.map(c=>c.key),'approved additions in exact order');
  const prior=new Map(published.map(r=>[r.key,r]));
  assert.equal(prior.size,rows.length,'unique record keys');
  for(const {key,before,after} of changes) {
    assert.equal(key,after.key);
    assert.deepEqual(prior.get(key),after,key+' exact reviewed candidate');
    if(before===null) {
      assert.equal(after.type,'Sources');
      prior.delete(key);
    } else {
      const restored={...prior.get(key),desc:before.desc,limit:before.limit};
      assert.deepEqual(restored,before,key+' protected fields');
      prior.set(key,restored);
    }
  }
  const result=[...prior.values()];
  assert.equal(pin(result),rows.length===2520?transition.pins.coreAfter:transition.pins.rowsAfter,'complete #215 content and order');
  return result;
}

export function verifyEvidenceSearch(raw) {
  raw=verifyJanuarySearch(raw);
  assert.equal(sha(raw),candidateSHA,'exact Search asset with the three corrected HUD plans');
  const text=raw.toString();
  const read=name=>JSON.parse(text.split('window.'+name+'=')[1].split(';\n')[0]);
  const core=read('HAP_UNIFIED_RECORDS'), supplemental=read('HAP_EVIDENCE_CITATIONS');
  assert.equal(core.length,2520);
  const published=text.replace('window.HAP_UNIFIED_RECORDS='+serialize(core)+';\n',
    ()=>'window.HAP_UNIFIED_RECORDS='+serialize(planPredecessor(core))+';\n');
  assert.equal(sha(published),publishedSHA,'exact P36/P37 Search asset bytes');
  const prior=predecessorBeforeEvidence(core);
  assert.deepEqual(Object.keys(supplemental).sort(),evidence.changes.filter(c=>c.before!==null).map(c=>c.key).sort());
  assert.deepEqual(supplemental,evidence.supplemental,'all additional source URLs, locator labels and order');
  const restored=text.replace('window.HAP_UNIFIED_RECORDS='+serialize(core)+';\n',
    ()=>'window.HAP_UNIFIED_RECORDS='+serialize(prior)+';\n').replace(
    'window.HAP_EVIDENCE_CITATIONS='+serialize(supplemental)+';\n','');
  assert.equal(sha(restored),wordingSHA,'byte-exact #215 Search, metadata and passages');
  return Buffer.from(restored);
}

export function predecessorBeforeWording(rows) {
  if(rows.length===2523||rows.length===2651)rows=beforeJanuary(rows);
  if(rows.length===2520||rows.length===2648)rows=predecessorBeforeEvidence(rows);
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
  raw=verifyEvidenceSearch(raw);
  assert.equal(sha(raw),wordingSHA,'exact #215 Search asset bytes');
  const text=raw.toString();
  const read=name=>JSON.parse(text.split('window.'+name+'=')[1].split(';\n')[0]);
  const core=read('HAP_UNIFIED_RECORDS'), passages=read('HAP_PUBLIC_PASSAGES');
  assert.equal(pin(passages),transition.pins.passagesAfter,'all passage fields and 53 extensions');
  assert.equal(pin([...core,...passages.cards]),transition.pins.rowsAfter,'all 2598 current rows');
  const priorCore=predecessorBeforeWording(core);
  const priorPassages={...passages,cards:predecessorBeforeWording(passages.cards)};
  assert.equal(pin(priorPassages),transition.pins.passagesBefore);
  assert.equal(pin([...priorCore,...priorPassages.cards]),transition.pins.rowsBefore);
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
  const current=read(raw), december=verifyJanuarySearch(raw);
  const rows=read(december), wording=read(verifyEvidenceSearch(raw)), prior=read(original);
  assert.deepEqual(predecessorBeforeEvidence(rows),wording);
  assert.deepEqual(predecessorBeforeWording(wording),prior);
  assert.deepEqual(predecessorBeforeWording(rows),prior);
  assert.deepEqual(predecessorBeforeWording(prior),prior);
  assert.deepEqual(beforeJanuary(current),rows);
  assert.equal(sha(december),candidateSHA,'exact #219 bytes');
  assert.deepEqual(raw,readFileSync(new URL('../../assets/unified-search-data.js',import.meta.url)));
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
  for(const stage of [wording,rows,current])for(const [name,mutate]of changes){
    const copy=structuredClone(stage);mutate(copy);assert.notDeepEqual(copy,stage,name);
    assert.throws(()=>predecessorBeforeWording(copy),assert.AssertionError,name);
  }
  const enhanced=evidence.changes.find(c=>c.before!==null).key;
  const controls=[
    ['enhanced qualification',r=>{r.find(x=>x.key===enhanced).limit+=' Paid.';}],
    ['new source URL',r=>{r.at(-1).citations[0].url='https://example.invalid/';}],
    ['new locator',r=>{r.at(-1).citations[0].label+=' altered';}],
    ['new amount',r=>{r[2470].desc=r[2470].desc.replace('$1,106','$1,107');}],
    ['new row order',r=>{[r[2470],r[2471]]=[r[2471],r[2470]];}],
  ];
  for(const [name,mutate]of controls){
    const copy=structuredClone(rows);mutate(copy);assert.notDeepEqual(copy,rows,name);
    assert.throws(()=>predecessorBeforeWording(copy),assert.AssertionError,name);
  }
  for(const suffix of [' ','\n/* unapproved */'])assert.throws(()=>verifyWordingSearch(Buffer.concat([raw,Buffer.from(suffix)])),assert.AssertionError);
  const altered=structuredClone(prior);altered[0].title+=' altered';
  assert.throws(()=>predecessorBeforeWording(altered),assert.AssertionError,'altered historical baseline');
  console.log(JSON.stringify({status:'PASS',candidateSHA:sha(raw),decemberSHA:candidateSHA,restoredBaselineSHA:sha(original),exactResearchProposals:2346,restoredWordingSHA:wordingSHA,positiveStages:4,evidenceControls:controls.map(([name])=>name),negativeControls:changes.map(([name])=>name).concat(['asset whitespace','asset injected content','baseline mutation'])}));
}
