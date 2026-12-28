"""Validate the exact additive Dec.22 projection before legacy preservation tests."""
from pathlib import Path
import hashlib,json,subprocess
ROOT=Path(__file__).resolve().parents[1]
BASE='e34c2bad8fa5f46cb46411e8900c5ff5b5762560'
def digest(v):return hashlib.sha256(json.dumps(v,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
def legacy_projection(rows):
 from adoh_q1_review_projection import predecessor_before_adoh
 rows=predecessor_before_adoh(rows)
 # Check every selected HUD key and complete limit before historical comparison.
 primary=' On December 26, 2026, the cited primary source link returned HTTP 404. The original citation is retained. This access check does not change the dated finding.'
 supporting=primary.replace('primary source','supporting source')
 noted=[r for r in rows if (r.get('limit') or '').endswith((primary,supporting))]
 assert len(noted)==90 and digest([[r['key'],r['limit']] for r in noted])=='5edc1c0dc446721c463dce80d34bb7ff19f538b898990c625f48703938504a0f','Exact HUD access decisions'
 for r in noted:
  tail=primary if r['limit'].endswith(primary) else supporting
  r['limit']=r['limit'][:-len(tail)]
 expected=json.loads((ROOT/'data/december-evidence-records.json').read_text())['records']
 pins=json.loads((ROOT/'data/december-review-pins.json').read_text())
 assert digest(expected)==pins['additions_sha256'],'Unreviewed December data'
 assert len(expected)==pins['additions_count']==80
 baseline=json.loads(subprocess.check_output(['git','show',BASE+':assets/unified-search-data.js'],cwd=ROOT).decode().split('=',1)[1].split(';\n',1)[0])
 assert len(baseline)==2177 and digest(baseline)==pins['baseline_sha256']
 # Reconstruct the pinned historical snapshot on a copy. First require the
 # exact full #182 and #183 records and each approved current source route.
 current={r['key']:r for r in rows}
 previous={r['key']:r for r in baseline}
 corrections=('tucson:project-pub-002','phoenix:phoenix:resource-motel-eligibility')
 assert digest([r for r in rows if r['key'] in corrections])=='12341d496c00008890e445fab7c63e14828e7b4f84213336eae6da66ef7a7f03'
 # Pin all three One Pima transitions and the complete signed-agreement
 # record before checking their historical fields on this private copy.
 keys=[change['key'] for change in json.loads((ROOT/'_data/one-pima-b1-citations.json').read_text())]
 assert len(set(keys))==len(keys)==3
 dc='tucson:tucson:desert-cove-approvals-2026-11-19'
 assert digest([r for r in rows if r['key'] in keys+[dc]])=='76d8dcbb80ede044da6c47083241a6ebef701efb6496388c94f59312e64c466f'
 for key in keys:
  for field in ('url','locator','citations','historicalLinks'):
   current[key][field]=previous[key][field]
 for field in ('citations','limit'):
  current[dc][field]=previous[dc][field]
 for key in corrections:
  for field in (('url','locator','citations') if key==corrections[0] else ('desc',)):
   current[key][field]=previous[key][field]
 for sid in (
 'PHX-HAMC-003', 'PHX-EXT-PROJECT-005', 'PHX-TEMPE-002',
 'PHX-TEMPE-003', 'PHX-TEMPE-004', 'PHX-AZ-003',
 'PHX-EXT-PROJECT-116', 'PHX-EXT-PROJECT-117', 'PHX-ON-PROJECT-102',
 'PHX-ON-PROJECT-103', 'PHX-ON-US-001'
 ):
  r=current['phoenix:'+sid]
  root='https://housingaccountabilityproject.org/phoenix/'
  assert (r['scope'],r['type'],r['id'],r['live'])==('phoenix','Sources',sid,root+'records.html#source-'+sid)
  r['live']=root+'index.html#source-'+sid
 assert rows==baseline+expected,'Unexpected prior row, removal, order, addition or field mutation'
 assert len({r['key'] for r in rows})==len(rows)
 assert len({(r['scope'],r['id']) for r in rows})==len(rows)
 assert len([r for r in rows if r.get('pitReport')])==2
 return baseline
