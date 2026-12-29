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
assert hashlib.sha256(source.read_bytes()).hexdigest()=='cddf1621cf2044b1ad265338806b44da61349879e96bf4ebf96723c742869cef'
data=json.loads(source.read_text());reg=json.loads((ROOT/'_data/providers.json').read_text())
assert len(data['profiles'])==len(reg['providers'])==60
by={p['id']:p for p in data['profiles']};assert len(by)==60
assert [(p['id'],p['name'],p['aliases']) for p in data['profiles']]==[(p['id'],p['name'],p['aliases']) for p in reg['providers']]
assert len(reg['links'])==325 and len({(e['provider'],e['record']) for e in reg['links']})==len(reg['links'])
assert sum(bool(p['generalEmail']) for p in by.values())==20
assert sum(p['addressStatus']=='safety_withheld' for p in by.values())==3
assert all(p['administrativeAddress'] is None for p in by.values() if p['addressStatus']=='safety_withheld')
assert by['ORG-AZ-SOLARI']['addressStatus']=='partial' and 'ZIP not confirmed' in by['ORG-AZ-SOLARI']['administrativeAddress']
assert by['ORG-AZ-ARM']['addressStatus']==by['ORG-AZ-ARM']['phoneStatus']=='affiliate_contact'
assert by['ORG-AZ-EPHD']['administrativeAddress'] is None and by['ORG-AZ-BRINSHORE-AZ']['website'] is None
assert all(p['verifiedDate']=='2026-12-28' and p['contactOrIdentitySource'].startswith('https://') for p in by.values())
assert len({e['record'] for e in reg['links']})==240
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
print('PASS 60 exact metadata IDs, source/date and safety states; 20 inboxes; generator no diff; all five tabs and print/mobile/focus styles present.')
