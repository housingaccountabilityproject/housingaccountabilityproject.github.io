"""Reverse only the fully validated, exact ADOH transition for legacy checks."""
from pathlib import Path
from copy import deepcopy
import json,hashlib
ROOT=Path(__file__).resolve().parents[1]
def predecessor_before_adoh(rows):
 if len(rows)==2520:
  from post215_evidence import restore_records as restore_post215
  rows=restore_post215(rows)
 if len(rows)==2470:
  from post213_evidence import restore_records as restore_post213
  rows=restore_post213(rows)
 if len(rows)==2443:
  from post212_evidence import restore_records as restore_post212
  rows=restore_post212(rows)
 if len(rows)==2405:
  from dec29_evidence import restore_records
  rows=restore_records(rows)
 raw=(ROOT/'.github/reader-qa/adoh-q1-transition.json').read_bytes()
 assert hashlib.sha256(raw).hexdigest()=='5057ac9b3a3b9383cf865d058681e736f4960087fbdcf8657f12cc690b11efac','Exact reviewed ADOH transition fixture'
 transition=json.loads(raw)
 def full_pin(value):
  return hashlib.sha256(json.dumps(value,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
 # Validate the new suffix and all eight extensions before replaying #210.
 raw=(ROOT/'.github/reader-qa/p8-p14-transition.json').read_bytes()
 assert hashlib.sha256(raw).hexdigest()=='bb5b38ff9645b533dcc6ac8dc8e0c23cc1cafec4f6f26f96a2f25c7492461d23'
 review=json.loads(raw)
 assert len(rows)==len({r['key'] for r in rows})==len({(r['scope'],r['id']) for r in rows})==2360
 assert full_pin(rows[2339:])==review['additions'],'exact 21 new sources, order and citations'
 rows=rows[:2339]
 for key,length,citations,locator,after,before in review['extensions']:
  i,=[n for n,row in enumerate(rows) if row['key']==key]
  assert full_pin(rows[i])==after,key+' current row'
  r=rows[i]
  rows[i]=dict(r,desc=r['desc'][:length],citations=r['citations'][:citations],locator=r['locator'][:locator])
  assert full_pin(rows[i])==before,key+' #210 row'
 # Require the reviewed source suffix and four complete records before
 # restoring only the prior descriptions for historical verification.
 assert len(rows)==len({r['key'] for r in rows})==len({(r['scope'],r['id']) for r in rows})==2339
 assert full_pin(rows[2267:])=='49a0f74decce40f4c208b18565d1a17d58470105cb5429b9ec4d824c656a3c78','exact 72 source cards and order'
 rows=rows[:2267]
 for key,length,citations,pin in [
  ('tucson:tucson:evidence.html#src-023',788,1,'baf7562909d84de1eb3edb68a5c3d2d938a579d2075babf77f703060c315a41f'),
  ('tucson:tucson:evidence.html#src-074',47,1,'065d24e8a6ab7a12398937ccb2ae1846c5c5b9f882711220528f29c68ef416be'),
  ('tucson:tucson:evidence.html#src-108',54,1,'a6d7e5f917a6a038d7554d8e280a3f418686baa0c5276fa4c24d4be83197cce5')
 ]:
  i,=[n for n,row in enumerate(rows) if row['key']==key]
  assert full_pin(rows[i])==pin,key+' exact P6 full row'
  rows[i]=dict(rows[i],desc=rows[i]['desc'][:length],citations=rows[i]['citations'][:citations])
 for key,length,pin in [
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
]:
  i,=[n for n,row in enumerate(rows) if row['key']==key]
  assert full_pin(rows[i])==pin,key
  rows[i]=dict(rows[i],desc=rows[i]['desc'][:length])
 # Gila was appended after the county pair. Require its exact identity and
 # full approved serialized row before checking the unchanged predecessor.
 assert len(rows)==2267 and len({r['key'] for r in rows})==len({(r['scope'],r['id']) for r in rows})==2267
 assert rows[-1]['key']=='phoenix:GRIC-IHBG-2026-03'
 gila=json.dumps(rows[-1],ensure_ascii=False,separators=(',',':')).encode()
 assert hashlib.sha256(gila).hexdigest()=='905bfe7ba37ea7d25bebddc61bef3134b581ab54afb85b1e5f13d501ce742f96'
 rows=rows[:-1]
 # Require the full selected county sources before projecting the prior inventory.
 assert len(rows)==2266 and len({r['key'] for r in rows})==2266 and len({(r['scope'],r['id']) for r in rows})==2266
 suffix=json.dumps(rows[2264:],ensure_ascii=False,separators=(',',':')).encode()
 assert hashlib.sha256(suffix).hexdigest()=='b0986d620008ad8bcce59e2feb054184da8110bba61a63e88a83e20d7fd34e26','Exact reviewed county source fields and order'
 rows=rows[:2264]
 assert len(rows)==2264 and len({r['key'] for r in rows})==2264 and len({(r['scope'],r['id']) for r in rows})==2264
 assert rows[2257:]==transition['additions'],'Every field/order of all seven reviewed additions'
 prior=deepcopy(rows[:2257])
 for update in transition['canonical_updates']:
  indexes=[i for i,r in enumerate(prior) if r['key']==update['key']];assert len(indexes)==1
  i=indexes[0];assert prior[i]==update['after'],'Full reviewed canonical update'
  prior[i]=deepcopy(update['before'])
 return prior
