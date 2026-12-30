#!/usr/bin/env python3
"""Project the reviewed public provider contacts without altering evidence links."""
from pathlib import Path
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parents[1]
source = ROOT / '_data/provider-overviews.json'
assert hashlib.sha256(source.read_bytes()).hexdigest() == '4748406e565cfa9d21cff4fb60a4fec57a8c9e2c28392f7fcf6bbc62fcbc5388'
review = json.loads(source.read_text())
from reader_wording import original_overviews
original_overviews(review)
registry = json.loads((ROOT / '_data/providers.json').read_text())
assert review['version'] == 1 and review['reviewedThrough'] == registry['reviewedThrough'] == '2026-12-30'
profiles = review['profiles']
by_id = {p['id']: p for p in profiles}
assert len(profiles) == len(by_id) == len(registry['providers']) == 62
assert set(by_id) == {p['id'] for p in registry['providers']}
for provider in registry['providers']:
    p = by_id[provider['id']]
    assert p['name'] == provider['name'] and p['aliases'] == provider['aliases']
    assert p['verifiedDate'] == ('2026-12-29' if p['id'] in {'ORG-AZ-PPEP', 'ORG-AZ-ISDA'} else '2026-12-28')
    assert p['organizationType'] and p['purpose'] and p['serviceArea'] and p['contactOrIdentitySource']
    assert p['addressStatus'] in {'verified_public','safety_withheld','not_verified','affiliate_contact','partial'}
    assert p['phoneStatus'] in {'verified_public','not_verified','affiliate_contact'}
    assert p['addressStatus'] not in {'safety_withheld','not_verified'} or p['administrativeAddress'] is None
    assert p['phoneStatus'] != 'not_verified' or p['phone'] is None
    assert set(p['recordRegions']) <= {'tucson','phoenix','shared'}
    for field in ('website','contactOrIdentitySource','additionalSource'):
        assert p[field] is None or re.fullmatch(r'https://[^\s<>]+',p[field]),(p['id'],field)
    assert p['generalEmail'] is None or re.fullmatch(r'[^\s@<>]+@[^\s@<>]+',p['generalEmail'])
# Keep a single reviewed schema for future profiles; the generator is strict on
# today's input bytes and may be advanced only with another reviewed dataset.
public = {'version':review['version'],'reviewedThrough':review['reviewedThrough'],'profiles':profiles}
serialized = json.dumps(public,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
(ROOT / 'assets/provider-overviews.js').write_text('/* Generated from _data/provider-overviews.json */\nwindow.HAP_PROVIDER_OVERVIEWS='+serialized+';\n')
print('Provider overviews:',len(profiles))
