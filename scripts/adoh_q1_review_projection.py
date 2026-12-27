"""Reverse only the fully validated, exact ADOH transition for legacy checks."""
from pathlib import Path
from copy import deepcopy
import json,hashlib
ROOT=Path(__file__).resolve().parents[1]
def predecessor_before_adoh(rows):
 raw=(ROOT/'.github/reader-qa/adoh-q1-transition.json').read_bytes()
 assert hashlib.sha256(raw).hexdigest()=='5057ac9b3a3b9383cf865d058681e736f4960087fbdcf8657f12cc690b11efac','Exact reviewed ADOH transition fixture'
 transition=json.loads(raw)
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
