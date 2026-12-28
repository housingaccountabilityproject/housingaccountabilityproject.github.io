"""Reverse only the fully validated, exact ADOH transition for legacy checks."""
from pathlib import Path
from copy import deepcopy
import json,hashlib
ROOT=Path(__file__).resolve().parents[1]
def predecessor_before_adoh(rows):
 raw=(ROOT/'.github/reader-qa/adoh-q1-transition.json').read_bytes()
 assert hashlib.sha256(raw).hexdigest()=='5057ac9b3a3b9383cf865d058681e736f4960087fbdcf8657f12cc690b11efac','Exact reviewed ADOH transition fixture'
 transition=json.loads(raw)
 # Require the reviewed source suffix and four complete records before
 # restoring only the prior descriptions for historical verification.
 assert len(rows)==len({r['key'] for r in rows})==len({(r['scope'],r['id']) for r in rows})==2300
 def full_pin(value):
  return hashlib.sha256(json.dumps(value,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
 assert full_pin(rows[2267:])=='0860f8f2a43c97aa78d4db45cf7e4f92f3f111f2aee458b3da49aaf431c542c1','exact 33 source cards and order'
 rows=rows[:2267]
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
