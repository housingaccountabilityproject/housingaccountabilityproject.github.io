#!/usr/bin/env python3
"""Exact public overview and safety regression, independent of browser rendering."""
from pathlib import Path
import hashlib
import json
import re
import subprocess
from lxml import html

ROOT=Path(__file__).resolve().parents[1]
source=ROOT/'_data/provider-overviews.json'
assert hashlib.sha256(source.read_bytes()).hexdigest()=='ec82332d03220339570e6e909d156de11be7d6ed6076fe64b22958ecf96877be'
data=json.loads(source.read_text());reg=json.loads((ROOT/'_data/providers.json').read_text())
assert len(data['profiles'])==len(reg['providers'])==52
by={p['id']:p for p in data['profiles']};assert len(by)==52
assert [(p['id'],p['name'],p['aliases']) for p in data['profiles']]==[(p['id'],p['name'],p['aliases']) for p in reg['providers']]
assert len(reg['links'])>=219 and len({(e['provider'],e['record']) for e in reg['links']})==len(reg['links'])
assert sum(bool(p['generalEmail']) for p in by.values())==16
assert sum(p['addressStatus']=='safety_withheld' for p in by.values())==3
assert all(p['administrativeAddress'] is None for p in by.values() if p['addressStatus']=='safety_withheld')
assert by['ORG-AZ-SOLARI']['addressStatus']=='partial' and 'ZIP not confirmed' in by['ORG-AZ-SOLARI']['administrativeAddress']
assert by['ORG-AZ-ARM']['addressStatus']==by['ORG-AZ-ARM']['phoneStatus']=='affiliate_contact'
assert by['ORG-AZ-EPHD']['administrativeAddress'] is None and by['ORG-AZ-BRINSHORE-AZ']['website'] is None
assert all(p['verifiedDate']=='2026-12-28' and p['contactOrIdentitySource'].startswith('https://') for p in by.values())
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
print('PASS 52 exact metadata IDs, source/date and safety states; 16 inboxes; generator no diff; all five tabs and print/mobile/focus styles present.')
