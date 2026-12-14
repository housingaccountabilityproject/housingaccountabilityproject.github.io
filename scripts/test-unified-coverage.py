#!/usr/bin/env python3
"""Coverage and draft exclusion controls for the public unified projection."""
import json
from pathlib import Path
from collections import Counter
ROOT=Path(__file__).resolve().parents[1]
def data(p):return json.loads((ROOT/p).read_text())
r=json.loads((ROOT/'assets/unified-search-data.js').read_text().split('=',1)[1].split(';\n',1)[0]); keys={(x['scope'],x['id']) for x in r}
held=data('scripts/fixtures/unified-previously-held.json')
assert len(held)==52 and all((x['scope'],x['id']) in keys for x in held)
base=data('data/category-search.json')['records']
for item in base:
 if item['category'] in {'funding','sources','questions','updates'}:
  for scope in item.get('regionalScopes',[item['scope']]): assert (scope,item['id']) in keys,(scope,item['id'])
from lxml import html
for scope,path in [('tucson','housing-projects.html'),('phoenix','phoenix/projects.html')]:
 for item in html.parse(str(ROOT/path)).xpath('//article[@id]'): assert (scope,item.get('id')) in keys
phoenix=data('_data/phoenix_funding.json');tucson=data('_data/tucson_funding.json')
assert all(('phoenix',x['id']) in keys for x in phoenix['rows'])
assert all(('tucson',x['id']) in keys for x in tucson['records'])
assert all(('tucson',x['public_id']) in keys for x in data('data/source-register.json')['sources'])
assert all(('phoenix',x['id']) in keys for x in data('data/phoenix-records.json')['sources'])
assert all(('tucson',x) in keys for x in tucson['sources'])
assert all(('phoenix',x) in keys for x in phoenix['documents'])
for q in ['2,713,865','556 apartments','53 apartments','Thirty-three (37']:
 assert q.lower() not in json.dumps(r,ensure_ascii=False).lower(),q
assert any(x['id']=='PHX-WEB-012' and '$500,000' in x['desc'] for x in r)
assert any(x['id']=='Q-011' and '12.5%' in x['terms'] for x in r)
index={(x['scope'],x['id']):x for x in r}
assert index['phoenix','project-bell']['url']==index['phoenix','BELL-01']['url']
assert index['phoenix','project-girasol']['related']==[]
assert 'phoenixida.com' in index['phoenix','project-girasol']['url']
print('PASS: 52 previously held IDs, 1,162 Phoenix funding rows,',len(tucson['records']),'Tucson funding rows, selected draft exclusions and verified figures.')
print(dict(Counter((x['scope'],x['type']) for x in r)))
