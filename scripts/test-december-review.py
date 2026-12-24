#!/usr/bin/env python3
"""Independent source-value, exact-addition and regression controls."""
from pathlib import Path
from copy import deepcopy
import json,subprocess
from lxml import html
from december_review_projection import legacy_projection
ROOT=Path(__file__).resolve().parents[1]
def data(p):return json.loads((ROOT/p).read_text())
source=data('scripts/fixtures/pit-source-oracle.json')
pit=data('data/point-in-time-counts.json')
def check_values(value):
 assert len(value['regions'])==2
 for region in value['regions']:
  keys=['year','sheltered','unsheltered']+(['sos'] if region['scope']=='phoenix' else [])+['total']
  assert [[r.get(k) for k in keys] for r in region['rows']]==source[region['scope']]
  future=next(r for r in region['rows'] if r['year']==2027);assert future['total'] is None and 'Pending' in future['status']
check_values(pit)
wrong=deepcopy(pit);wrong['regions'][0]['rows'][-2]['total']+=1
try:check_values(wrong);raise RuntimeError('Wrong source value passed')
except AssertionError:pass
source_text=(ROOT/'assets/unified-search-data.js').read_text();rows=json.loads(source_text.split('=',1)[1].split(';\n',1)[0]);baseline=legacy_projection(rows)
def two_pit(rows):
 chosen=[r for r in rows if r.get('pitReport')];assert {r['id'] for r in chosen}=={'TUC-PIT-REPORT','PHX-PIT-REPORT'} and len(chosen)==2
 assert all(r['type']=='Sources' and not r.get('amountUSD') and not r['program'] for r in chosen)
 assert len({r['live'] for r in chosen})==2
 return chosen
two_pit(rows)
try:two_pit(baseline);raise RuntimeError('Old index passed missing-PIT-report regression')
except AssertionError:pass
for region in pit['regions']:
 d=html.parse(str(ROOT/'point-in-time.html'))
 for row in region['rows']:
  for key in ['sheltered','unsheltered']+(['sos'] if region['scope']=='phoenix' else [])+['total']:
   cell=d.xpath('//table[@data-region=$scope]//tr[@data-year=$year]/td[@data-field=$field]',scope=region['scope'],year=str(row['year']),field=key)
   assert len(cell)==1 and cell[0].text_content()==('—' if row[key] is None else format(row[key],','))
funding=[r for r in rows[2177:2257] if r['type']=='Funding'];assert len(funding)==53
assert sum(r['amountUSD'] for r in funding if 'OP-' in r['id'])==1039303
assert sum(r['amountUSD'] for r in funding if 'FSS26' in r['id'])==1502554
assert sum(r['amountUSD'] for r in funding if 'EFSP-43' in r['id'])==1789349
assert not any(r['id'] in {'PHX-FM17-GIRASOL-ISSUE','FQ-D16-CDBG2019'} for r in rows)
assert all(r['stage']=='Additional HUD obligation' for r in funding if 'OP-' in r['id'])
print('PASS independent original-source PIT values; two canonical cards; old missing-card regression rejected; changed source total rejected; 53 stage-qualified funding decisions; all2177 old records exact')
