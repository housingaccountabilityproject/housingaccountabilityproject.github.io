#!/usr/bin/env python3
"""Exercise exact before/after and mutation rejection for the P15–P21 transition."""
from pathlib import Path
import copy,json,subprocess,tempfile,hashlib
import dec29_evidence as d
import provider_registry as p
ROOT=Path(__file__).resolve().parents[1]
def load(f):return json.loads((ROOT/f).read_bytes())
from _january_transition import verify_search, verify_registry
december_assets = {
 'unified-search-data.js': verify_search((ROOT/'assets/unified-search-data.js').read_bytes()),
 'provider-registry.js': verify_registry((ROOT/'assets/provider-registry.js').read_bytes()),
}
def js(name,var):return json.JSONDecoder().raw_decode(december_assets[name].decode().split('window.'+var+'=')[1])[0]
t=d.approved();reg=load('_data/providers.json');rows=js('unified-search-data.js','HAP_UNIFIED_RECORDS')+js('unified-search-data.js','HAP_PUBLIC_PASSAGES')['cards'];rejected=[]
def rejects(name,call):
 try:call()
 except (AssertionError,ValueError,KeyError,IndexError):rejected.append(name);return
 raise AssertionError('Accepted '+name)
assert p.validate(reg,rows)==reg
assert js('provider-registry.js','HAP_PROVIDER_REGISTRY')==p.project(reg,rows),'generated public roles, pointers and categories differ from canonical registry'
old_asset=subprocess.check_output(['git','show',t['baseTree']+':assets/unified-search-data.js'],cwd=ROOT).decode()
old_passages=json.JSONDecoder().raw_decode(old_asset.split('window.HAP_PUBLIC_PASSAGES=')[1])[0]
from reader_wording import change_rows
current_passages=copy.deepcopy(js('unified-search-data.js','HAP_PUBLIC_PASSAGES'))
current_passages['cards']=change_rows(current_passages['cards'],reverse=True)
assert current_passages==old_passages,'public passage metadata changed beyond approved wording'
# Verify the successor first. Exercise every prior mutation against the
# precise #212 data and preserve the original 551 rejection checks.
import post213_evidence as latest
current=latest.approved()
prior_archive=latest.predecessor_archive()
assert prior_archive==subprocess.check_output(['git','show',current['baseTree']+':december-evidence.html'],cwd=ROOT)
assert current['registryBefore']==json.loads(subprocess.check_output(['git','show',current['baseTree']+':_data/providers.json'],cwd=ROOT))
from post215_evidence import restore_records as restore_dec30
rows=latest.restore_records(restore_dec30(rows))
reg=current['registryBefore']
assert p.validate(reg,rows)==reg
import post212_evidence as successor
transition=successor.approved()
def frozen(file):
 return subprocess.check_output(['git','show',transition['baseTree']+':'+file],cwd=ROOT)
assert successor.predecessor_archive(prior_archive)==frozen('december-evidence.html')
assert transition['registryBefore']==json.loads(frozen('_data/providers.json'))
assert successor.render_archive(frozen('december-evidence.html').decode())==prior_archive.decode()
reg=transition['registryBefore']
rows=successor.restore_records(rows)
assert p.validate(reg,rows)==reg
assert p.project(reg,rows)==json.JSONDecoder().raw_decode(frozen('assets/provider-registry.js').decode().split('window.HAP_PROVIDER_REGISTRY=')[1])[0]
prior=d.restore_records(rows);assert p.validate(t['registryBefore'],prior)==t['registryBefore']
assert len(rows)==2533 and len(prior)==2488
for i,e in enumerate(reg['links']):
 changed=copy.deepcopy(reg);changed['links'][i]['assignment'if 'assignment'in e else 'reviewedHash']=({'roleLabel':'unrelated edit'}if 'assignment'in e else '0'*64)
 rejects('relationship '+str(i),lambda c=changed:p.validate(c,rows))
for i in range(272,325):
 for field,wrong in [('evidence',[]),('role','site_operator')]:
  changed=copy.deepcopy(reg);changed['links'][i][field]=wrong
  rejects('added edge '+str(i)+' '+field,lambda c=changed:p.validate(c,rows))
 changed=copy.deepcopy(reg);changed['links'][i]['assignment']['categories']=[]
 rejects('added edge '+str(i)+' empty categories',lambda c=changed:p.validate(c,rows))
for c in t['changes']:
 mutated=copy.deepcopy(rows);item=next(r for r in mutated if r['key']==c['key']);item['desc']+=' Unapproved claim.'
 rejects('record '+c['key'],lambda v=mutated:p.validate(reg,v))
mutated=copy.deepcopy(rows);untouched=next(r for r in mutated if r['key']not in {x['key']for x in t['changes']});untouched['desc']+=' unrelated mutation'
rejects('unrelated Search record',lambda:p.validate(reg,mutated))
for marker in ['input','archive']:
 with tempfile.TemporaryDirectory()as tmp:
  root=Path(tmp);(root/'_data').mkdir();(root/'_data/dec29-reviewed-evidence.json').write_bytes((ROOT/'_data/dec29-reviewed-evidence.json').read_bytes());(root/'december-evidence.html').write_bytes(frozen('december-evidence.html'))
  path=root/('_data/dec29-reviewed-evidence.json'if marker=='input'else 'december-evidence.html');path.write_bytes(path.read_bytes()+b'\n<!-- unrelated change -->')
  old=d.ROOT;d.ROOT=root
  try:rejects('unrelated '+marker,lambda:d.verify_archive())
  finally:d.ROOT=old
old_archive=subprocess.check_output(['git','show',t['baseTree']+':december-evidence.html'],cwd=ROOT).decode()
assert d.render_archive(old_archive)==frozen('december-evidence.html').decode()
rejects('archive predecessor paragraph',lambda:d.render_archive(old_archive.replace('Funding decisions','Unapproved content',1)))
# Coverage changes only. Preserve the complete pre-existing provider contact objects.
original=json.loads(subprocess.check_output(['git','show',t['baseTree']+':_data/provider-overviews.json'],cwd=ROOT));current=json.loads(frozen('_data/provider-overviews.json'))
assert dict(current,reviewedThrough='2026-12-28')==original
assert all(x['verifiedDate']=='2026-12-28'for x in current['profiles'])
assert not any(x['provider']=='ORG-AZ-OPCS'and 'AMPHI-CPF'in x['record']for x in reg['links'])
assert not any(x['provider']=='ORG-AZ-HABITAT-TUC'and x['record']=='tucson:TUC-PROP-HABITAT-DESERT-SPRINGS-2026'for x in reg['links'])
assert [x for x in rows if x.get('pitReport')]==[x for x in prior if x.get('pitReport')]
assert len(rejected)==551
print(json.dumps(dict(legacyRegistry='PASS',approvedRegistry='PASS',beforeAfterRecords='PASS',coverageOnly='PASS',OPCSAndHabitatHolds='PASS',rejected=len(rejected),mutations=rejected),indent=2))
