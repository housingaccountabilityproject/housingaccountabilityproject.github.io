// Test-only January proposal. Use an explicit field inverse, including in shallow checkouts.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const sha = raw => createHash('sha256').update(raw).digest('hex');
const pin = object => sha(JSON.stringify(object));
const fixture = readFileSync(new URL('./january-inventory.json', import.meta.url));
assert.equal(sha(fixture), '43607536274602cce9df6e2d4b5374335cca27e2a3ec7d66e052c3b963d8ff0a');
const spec = JSON.parse(fixture);
assert.equal(spec.base, 'b0971b92af96830dba3160354674e3f6f48ef363');
assert.equal(spec.before, 'f0612f97f4b96b4f4e9d9622495cc5cfe9fa58aa76ae0963ac94e42fe248f9be');
const data = {};
for (const [file,hash] of Object.entries(spec.sources)) {
  const source = readFileSync(new URL('../../' + file,import.meta.url));
  assert.equal(sha(source),hash,file);
  data[file] = JSON.parse(source);
}
const questions = data['_data/january-questions.json'];
const origin = 'https://housingaccountabilityproject.org/';
const serialize = value => JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const previous = {
  2520:'b2fccc6c92ca9c715720336763bd3a5146cc0d6720bd249a9ed695dc8959d52e',
  2648:'1c447b29438479ebb7094da7e1cd09cd5ca83b1bb9401c989c9f56a439d5bc69'
};

function previousCards(rows) {
  const cards=structuredClone(rows);
  assert.deepEqual(Object.keys(spec.findingLinks).sort(),['tucson:passage:findings.html#f-002','tucson:passage:findings.html#f-004']);
  for(const [key,[i,original,current]] of Object.entries(spec.findingLinks)) {
    const ref=cards.find(c=>c.key===key).citations[i];
    assert.equal(ref.url,current,key);
    ref.url=original;
  }
  return cards;
}

export function beforeJanuary(rows) {
  assert([2523,2651].includes(rows.length),'unexpected January inventory size');
  const core = rows.slice(0,2523);
  assert.equal(new Set(core.map(r=>r.key)).size,2523);
  assert.equal(new Set(core.map(r=>r.scope+':'+r.id)).size,2523);
  const cards = core.filter(r=>r.type==='Questions');
  assert.deepEqual(cards.map(r=>r.readerId).sort(),Array.from({length:40},(_,i)=>'Q-'+String(i+1).padStart(3,'0')));
  assert.equal(cards.filter(r=>r.scope==='phoenix').length,13);
  for(const row of cards) {
    const q=questions[row.readerId];
    assert.equal(row.id,q.legacy);
    assert.equal(row.scope,q.region.toLowerCase());
    assert.deepEqual(row.recordAliases,[...new Set([q.id,q.alias,q.legacy].filter(Boolean))]);
    assert.equal(row.title,q.title);
    assert.equal(row.desc,q.paragraphs.join(' '));
    assert.equal(row.limit,q.gap);
    assert.equal(row.gapLabel,q.gapLabel);
    assert.equal(row.stage,[q.id,q.status,q.date].join(' · '));
    assert.equal(row.period,q.period);
    assert.deepEqual(row.years,q.years);
    assert.deepEqual(row.evidenceNotes,q.notes);
    assert.deepEqual(row.citations.slice(0,q.links.length),q.links.map(([label,url])=>({label,url:url.startsWith('/')?origin+url.slice(1):url})));
    if(q.alias.startsWith('PHX-Q-'))assert.equal(row.citations.at(-1).url,origin+q.path);
  }
  assert.deepEqual(core.slice(2520).map(r=>r.id),['Q-038','Q-039','Q-040']);
  assert.deepEqual(core.slice(2520).map(pin),spec.insertions);
  const usda=core[2522];
  for(const phrase of ['Partially answered','April 1 through March 30','June 30','SF-425, box 9',
      'September 30, 2026','$0 in cash receipts','$28,957 as the federal share of unliquidated obligations',
      'line 10f','December 4','not a payment record','not a December balance'])
    assert([usda.stage,...usda.context,...usda.evidenceNotes].join(' ').includes(phrase),phrase);
  assert.doesNotMatch(serialize(usda),/46,783|five completed repairs/);
  assert.deepEqual(cards.find(r=>r.readerId==='Q-037').years,[2025]);
  assert.doesNotMatch(serialize(core.find(r=>r.id==='project-bell').evidenceNotes),/December 15, 2026|CON161588/);
  let count=0;
  const restored=core.slice(0,2520).map(row=>{
    const edit=spec.edits[row.key];
    if(!edit)return row;
    count++;
    assert.equal(pin(row),edit.candidate,row.key+' field drift');
    const copy={...row};
    for(const field of edit.inserted){
      assert(Object.hasOwn(copy,field));delete copy[field];
    }
    for(const [field,value] of Object.entries(edit.before)){
      assert(Object.hasOwn(copy,field));
      assert(!['key','id','scope','type','live'].includes(field));
      copy[field]=structuredClone(value);
    }
    return copy;
  }).concat(rows.length===2651?previousCards(rows.slice(2523)):[]);
  assert.equal(count,63);
  assert.equal(pin(restored),previous[restored.length],'every #219 row, field and position');
  return restored;
}

export function verifyJanuarySearch(raw) {
  assert.equal(sha(raw),spec.candidate,'unexpected January Search bytes');
  const text=raw.toString();
  const read=k=>JSON.parse(text.split('window.HAP_'+k+'=')[1].split(';\n')[0]);
  const core=read('UNIFIED_RECORDS'),passages=read('PUBLIC_PASSAGES');
  assert.equal(core.length,2523);
  assert.equal(passages.cards.length,128);
  assert.equal(Object.keys(passages.extensions).length,53);
  const old=beforeJanuary(core), prior=structuredClone(passages);
  assert.equal(Object.keys(spec.sections).length,21);
  for(const [key,edits] of Object.entries(spec.sections))for(const [i,label,terms] of edits) {
    const s=prior.extensions[key].sections[i], card=core.find(r=>r.key===key);
    assert(s.label.endsWith(card.readerId+' · '+card.title));
    assert.equal(s.terms,(terms+' '+label).trim());
    Object.assign(s,{label,terms});
  }
  prior.cards=previousCards(passages.cards);
  const [,original,current]=spec.findingLinks['tucson:passage:findings.html#f-004'];
  assert.equal(read('EVIDENCE_CITATIONS')['tucson:project-pub-003'].filter(c=>c.url===current).length,1);
  const restored=text.replace(serialize(core),()=>serialize(old)).replace(serialize(passages),()=>serialize(prior));
  assert.equal(restored.split(current).length,2);
  const previous=restored.replace(current,()=>original);
  assert.equal(sha(previous),spec.before,'exact #219 Search asset after January reversal');
  return Buffer.from(previous);
}
