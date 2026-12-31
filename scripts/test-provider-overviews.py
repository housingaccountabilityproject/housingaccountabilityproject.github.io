#!/usr/bin/env python3
"""Exact public overview and safety regression, independent of browser rendering."""
from pathlib import Path
import hashlib
import json
import re
import subprocess
from lxml import html

ROOT=Path(__file__).resolve().parents[1]
subprocess.run(['python','-B','scripts/test-post215-evidence.py'],cwd=ROOT,check=True)
subprocess.run(['python','-B','scripts/test-reader-wording.py'],cwd=ROOT,check=True)
source=ROOT/'_data/provider-overviews.json'
assert hashlib.sha256(source.read_bytes()).hexdigest()=='4748406e565cfa9d21cff4fb60a4fec57a8c9e2c28392f7fcf6bbc62fcbc5388'
data=json.loads(source.read_text());reg=json.loads((ROOT/'_data/providers.json').read_text())
from reader_wording import original_overviews
data=original_overviews(data)
assert len(data['profiles'])==len(reg['providers'])==62
by={p['id']:p for p in data['profiles']};assert len(by)==62
assert [(p['id'],p['name'],p['aliases']) for p in data['profiles']]==[(p['id'],p['name'],p['aliases']) for p in reg['providers']]
assert len(reg['links'])==447 and len({(e['provider'],e['record']) for e in reg['links']})==len(reg['links'])
assert sum(bool(p['generalEmail']) for p in by.values())==20
assert sum(p['addressStatus']=='safety_withheld' for p in by.values())==3
assert all(p['administrativeAddress'] is None for p in by.values() if p['addressStatus']=='safety_withheld')
assert by['ORG-AZ-SOLARI']['addressStatus']=='partial' and 'ZIP not confirmed' in by['ORG-AZ-SOLARI']['administrativeAddress']
assert by['ORG-AZ-ARM']['addressStatus']==by['ORG-AZ-ARM']['phoneStatus']=='affiliate_contact'
assert by['ORG-AZ-EPHD']['administrativeAddress'] is None and by['ORG-AZ-BRINSHORE-AZ']['website'] is None
# Both new legal identities have reviewed public administrative contacts.
old=json.loads(subprocess.check_output(['git','show','442b328d1854176f98e6cc00e4e7958414b5660b:_data/provider-overviews.json'],cwd=ROOT))
published=json.loads(subprocess.check_output(['git','show','686b9b66318a33b3e84f4b0f821104ad5c1fa911:_data/provider-overviews.json'],cwd=ROOT))
assert dict(published,profiles=published['profiles'][:60])==old
assert data==dict(published,reviewedThrough='2026-12-30')
rural={'ORG-AZ-PPEP','ORG-AZ-ISDA'}
assert {p['id'] for p in data['profiles'][60:]}==rural
assert {p['id'] for p in by.values() if p['verifiedDate']=='2026-12-29'}==rural
assert all(p['verifiedDate']=='2026-12-28' for p in data['profiles'][:60])
assert all(p['contactOrIdentitySource'].startswith('https://') for p in by.values())
assert by['ORG-AZ-PPEP']['aliases']==['PPEP','PPEP, Inc.'] and by['ORG-AZ-ISDA']['aliases']==['ISDA']
for pid in rural:
    profile=by[pid]
    assert profile['phoneStatus']==profile['addressStatus']=='verified_public' and profile['generalEmail'] is None
    edges=[e for e in reg['links'] if e['provider']==pid]
    assert len(edges)==profile['existingRelationships']==2
    assert {e['role'] for e in edges}==set(profile['documentedRecordRoles'])
assert len({e['record'] for e in reg['links']})==333
assert by['ORG-AZ-TUCSON-IDA']['phone'] is None and by['ORG-AZ-TUCSON-IDA']['addressStatus']=='partial'
assert all(by['ORG-AZ-'+name]['administrativeAddress'].startswith('PO Box ') for name in ('CHRPA','TOKA'))
assert 'New York' in by['ORG-AZ-HUDSON-HOUSING']['administrativeAddress']
assert 'detailed Tucson property figures total 180' in by['ORG-AZ-FHR']['purpose']
asset=ROOT/'assets/provider-overviews.js';before=asset.read_bytes()
subprocess.run(['python','-B','scripts/build-provider-overviews.py'],cwd=ROOT,check=True,stdout=subprocess.DEVNULL)
assert asset.read_bytes()==before
page=html.parse(str(ROOT/'search.html'));scripts=page.xpath('//script/@src')
assert scripts.index('assets/provider-registry.js')<scripts.index('assets/provider-overviews.js')<scripts.index('assets/providers.js')
ui=(ROOT/'assets/providers.js').read_text();css=(ROOT/'assets/providers.css').read_text()
for text in ('Organization overview','Service area','Public administrative or mailing address','Official contact or identity source','General contact is not housing intake','publicOverview(p)'):
 assert text in ui,text
for text in ('@media(max-width:700px)','@media print',':focus-visible','.org-facts dl'):
 assert text in css,text
assert all(tab in ui for tab in ("funding:'Funding'","projects:'Projects'","payments:'Payments'","outcomes:'Outcomes'","questions:'Open questions'"))
for wrong in ('UMOM','JUSTA','ESPERANZA'):
 assert not by['ORG-AZ-'+wrong]['administrativeAddress']
# The existing Reader Tools entrypoint also executes the exact transition controls.
subprocess.run(['python','-B','scripts/test-dec29-evidence.py'],cwd=ROOT,check=True)
print('PASS 62 exact metadata IDs, source/date and safety states; 20 inboxes; generator no diff; all five tabs and print/mobile/focus styles present.')
