#!/usr/bin/env python3
"""Coverage and draft exclusion controls for the public unified projection."""
import json
from pathlib import Path
from collections import Counter
ROOT=Path(__file__).resolve().parents[1]
def data(p):return json.loads((ROOT/p).read_text())
from _january_transition import verify_search, read
from _january_legacy import verify_legacy_search
actual = (ROOT/'assets/unified-search-data.js').read_bytes()
december = verify_search(actual)
old = read(december, 'UNIFIED_RECORDS')
prior_passages = read(december, 'PUBLIC_PASSAGES')
source=actual.decode()
r=json.loads(source.split('=',1)[1].split(';\n',1)[0]); keys={(x['scope'],x['id']) for x in r}
passages=json.loads(source.split('window.HAP_PUBLIC_PASSAGES=',1)[1].split(';\n',1)[0])
assert passages['cards'] and passages['extensions']
# These two source records are publicly linked from the Library, not standalone Search results.
library_reference_only={('phoenix','PHX-WEB-026'),('phoenix','PHX-CITY-007')}
assert not keys & library_reference_only
assert not any(card['id'] in {i for _,i in library_reference_only} for card in passages['cards'])
covered_source_keys=keys | library_reference_only
from december_review_projection import legacy_projection
# Validate every old/new field before applying the immutable legacy coverage oracle.
legacy=legacy_projection(old)
# One shared statewide update and three shared documents retain exact
# aliases in both regions. No other missing regional key is accepted.
statewide='arizona-shelter-reservations-2026-11-19'
shared=data('_data/dec16_record_links.json')['sharedSources']
assert {x['id'] for x in legacy if x['scope']=='shared'}=={statewide,'SRC-D16-LIHTC2026','SRC-D16-HTFQ3','SRC-D16-SHTF2627'}
shelter,=[x for x in r if x['id']==statewide]
assert shelter['key']=='tucson:tucson:'+statewide and shelter['aliasKeys']==['phoenix:tucson:'+statewide]
shared_source_keys=set()
for scope in ('phoenix','tucson'):
 covered_source_keys.add((scope,statewide))
 for sid in ['SRC-D16-LIHTC2026','SRC-D16-HTFQ3','SRC-D16-SHTF2627']:
  alias=('PHX-' if scope=='phoenix' else '')+sid
  source,=[x for x in r if x['id']==sid]
  assert shared[alias]==sid and alias in source['related'] and alias in source['terms']
  assert source['key']=='shared:'+sid and source['type']=='Sources'
  assert not any(x['id']==alias and x['scope']!='shared' for x in r)
  shared_source_keys.add((scope,alias))
covered_source_keys.update(shared_source_keys)
held=data('scripts/fixtures/unified-previously-held.json')
assert len(held)==52 and all((x['scope'],x['id']) in keys for x in held)
base=data('data/category-search.json')['records']
for item in base:
 if item['category'] in {'funding','sources','questions','updates'}:
  for scope in item.get('regionalScopes',[item['scope']]): assert (scope,item['id']) in covered_source_keys,(scope,item['id'])
from lxml import html
library=html.parse(str(ROOT/'library.html'))
reference=library.xpath('//*[@id="rent-affordability-data"]')
assert len(reference)==1
expected={'phoenix/records.html#PHX-WEB-026','phoenix/records.html#source-PHX-CITY-007'}
assert set(reference[0].xpath('.//a/@href'))==expected
regional=html.parse(str(ROOT/'phoenix/records.html'))
for link in expected:
    assert len(regional.xpath('//*[@id=$anchor]',anchor=link.split('#')[1]))==1,link
assert any(x['live'].endswith('glossary.html#shared-term-acs-moe') for x in passages['cards'])

for scope,path in [('tucson','housing-projects.html'),('phoenix','phoenix/projects.html')]:
 for item in html.parse(str(ROOT/path)).xpath('//article[@id]'): assert (scope,item.get('id')) in keys
phoenix=data('_data/phoenix_funding.json');tucson=data('_data/tucson_funding.json')
assert all(('phoenix',x['id']) in keys for x in phoenix['rows'])
assert all(('tucson',x['id']) in keys for x in tucson['records'])
assert all(('tucson',x['public_id']) in keys for x in data('data/source-register.json')['sources'])
assert all(('phoenix',x['id']) in covered_source_keys for x in data('data/phoenix-records.json')['sources'])
assert all(('tucson',x) in (keys | shared_source_keys) for x in tucson['sources'])
assert all(('phoenix',x) in (keys | shared_source_keys) for x in phoenix['documents'])
# Preserve the complete previous draft guard, then constrain the two newly
# documented figures to their specific records and qualifications.
searchable=json.dumps([old,prior_passages],ensure_ascii=False).lower()
allowed = {
 '2,713,865': {'capital-evidence-needed-01': {'desc','terms'}},
 '53 apartments': {'question-bell-06': {'desc','terms'}, 'project-bell': {'desc'}},
}
for term in ('2,713,865','556 apartments','53 apartments','thirty-three (37'):
 matches = {}
 for row in r:
  fields = {f for f, v in row.items() if term in str(v).lower()}
  if fields:
   assert row['id'] not in matches and row['scope']=='phoenix'
   matches[row['id']]=fields
   if term=='53 apartments':
    assert 'do not show how many households moved in' in row['desc']
   elif term=='2,713,865':
    assert 'proposed' in row['desc'] and '$2,842,753' in row['desc']
 assert matches == allowed.get(term,{}) and term not in str(passages).lower(), term
for q in ['2,713,865','556 apartments','53 apartments','Thirty-three (37']:
 assert q.lower() not in searchable,q
assert any(x['id']=='PHX-WEB-012' and '$500,000' in x['desc'] for x in r)
assert any(x['id']=='Q-011' and '12.5%' in x['terms'] for x in r)
index={(x['scope'],x['id']):x for x in r}
assert index['phoenix','project-bell']['url']==index['phoenix','BELL-01']['url']
assert index['phoenix','project-girasol']['related']==[]
assert 'phoenixida.com' in index['phoenix','project-girasol']['url']
print('PASS: 52 previously held IDs,',len(phoenix['rows']),'Phoenix funding rows,',len(tucson['records']),'Tucson funding rows, selected draft exclusions and verified figures.')
print(dict(Counter((x['scope'],x['type']) for x in r)))

# Reconcile destinations, not passage counts. Four sections retain a separate
# historical paragraph at the very same URL. Do not import the old body text.
from urllib.parse import urlsplit
def route(url):
    parts=urlsplit(url)
    assert parts.netloc in ('','housingaccountabilityproject.org','housingaccountabilityproject.github.io')
    return parts.path.lstrip('/')+('#'+parts.fragment if parts.fragment else '')
legacy=read(verify_legacy_search((ROOT/'assets/search-index.js').read_bytes()), 'SEARCH_INDEX')['records']
# The additions and alias placements were verified before replaying #219.
r, passages = old, prior_passages
original=Counter(route(row['url']) for row in legacy)
covered={route(row['live']) for row in r if urlsplit(row['live']).netloc in ('','housingaccountabilityproject.org','housingaccountabilityproject.github.io')}
review=data('_data/unified-public-passages.json')
# Two ADOH headings are verified legacy context for four existing core rows.
# Pin the exact content just as reader-upgrade-search does. No new cards.
import hashlib
headings={
 'funding-explorer.html#adoh-q1-title-tucson':'763a0dadb92b02f630c260bdc67819c59283f29e2f5425a6931c225dd829a52e',
 'funding-explorer.html#adoh-q1-2027-tucson':'87ad78c788c3cf46ecc0c2387ec3d1279a677df62b1e680b2eeb3863062513de'
}
for url,pin in headings.items():
 entry,=[item for item in legacy if item['url']==url]
 assert hashlib.sha256(json.dumps(entry,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()==pin
assert len(review)==225 and not set(review)&headings.keys()
assert set(review)|headings.keys()==set(original)-covered
assert {url for url,entry in review.items() if entry.get('history')}=={url for url in review if original[url]>1}
cards=passages['cards']
assert len({row['key'] for row in r+cards})==len(r)+len(cards)
assert sorted(row['id'] for row in cards if row['id'])==[f'F-{n:03d}' for n in range(1,13)]
primary={route(card['live']):card['key'] for card in cards}
assert set(passages['extensions'])<={row['key'] for row in r}
routes=list(primary.items())
for record in cards:
    routes.extend((route(s['url']),record['key']) for s in record.get('sections',[]))
for key,extra in passages['extensions'].items():
    routes.extend((route(s['url']),key) for s in extra.get('sections',[]))
assert len(routes)==len(dict(routes))==len(review)
assert dict(routes)=={url:entry.get('record') or primary[entry.get('sectionOf',url)] for url,entry in review.items()}
for label in ('534,792.63','7,548.34','527,244.29','373,430.46','65,866.33','307,564.13',
              '5,470,000','5.47 million','44 designated units','378 and 483','nine home activities'):
    assert label.replace(',','') not in json.dumps(passages).lower().replace(',',''),label
print('PASS: exact original routes, section assignments, published F-IDs and draft guards.',
      len(primary),'passages,',len(passages['extensions']),'existing records extended.')

aliases={alias:key for key,extra in passages['extensions'].items() for alias in extra.get('sourceAliases',[])}
for a,b in [('061','024'),('073','024'),('038','036'),('070','034'),('262','126'),('263','127')]:
    assert aliases['SRC-'+a]=='tucson:tucson:evidence.html#src-'+b
history=next(card for card in cards if card['id']=='F-007')
assert 'Why Two CDBG Reporting Differences Appear' in history['terms']
assert history['citations'][-1]['url']==history['live']+':~:text=Why%20Two%20CDBG%20Reporting%20Differences%20Appear'
assert 'Superseded November 6, 2026' in history['citations'][-1]['label']
