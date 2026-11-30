"""Run the frozen Q-016 suite with the three reviewed shared-file pins and the R5 total."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from site_inspection_preservation import (
    SITE_AUDIT_BASE, SITE_AUDIT_PINS, TUCSON_LISTENING_PINS,
    verify_site_audit_successor, verify_tucson_listening_successor,
)

HERE = Path(__file__).resolve().parent
PINS = {'assets/search-index.js': '35552b78e0b384061c7b3e081e45dd7f95828323ee82994e198270410f35ae3e', 'assets/search-source-urls.js': '433c43ef37f48c0522bc3e31628d4490c2abbdb0a2580772e5ee375ff3e4a836', 'data/search-coverage.json': '9c4b6be04b1b2a40d768e60138fe5132ec1fad48990521370470103cf0635b8e'}
ORIGINAL_RUNNER = 'bdd5bf492ad42edb4421eca7e818d97e5642aea22f367164f74b326920ec4412'
ORIGINAL_FIXTURE = '6ac4629c0d112e6d7f9af67ccdcb7d36ddcfe52fd9947f6ce876e6ecc21d7ddc'

with tempfile.TemporaryDirectory() as temporary:
    target = Path(temporary)
    for name, digest in [('q016.mjs', ORIGINAL_RUNNER), ('expectations-q016.json', ORIGINAL_FIXTURE)]:
        assert hashlib.sha256((HERE / name).read_bytes()).hexdigest() == digest, name
    shutil.copyfile(HERE / 'q016.mjs', target / 'q016.mjs')
    fixture = json.loads((HERE / 'expectations-q016.json').read_text())
    assert fixture['search_count'] == 382 and PINS.keys() <= fixture['content_sha256'].keys()
    fixture['search_count'] += 16
    fixture['content_sha256'].update(PINS)
    verify_site_audit_successor(ROOT)
    for name in sorted(fixture['content_sha256'].keys() & SITE_AUDIT_PINS.keys()):
        predecessor = subprocess.check_output(
            ['git', 'show', SITE_AUDIT_BASE + ':' + name], cwd=ROOT)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = SITE_AUDIT_PINS[name]
    tucson_predecessor = verify_tucson_listening_successor(ROOT)
    for name in sorted(fixture['content_sha256'].keys() & tucson_predecessor.keys()):
        assert hashlib.sha256(tucson_predecessor[name]).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = TUCSON_LISTENING_PINS[name]
    evidence_context, = (row for row in fixture['context_changes'] if row['url'] == 'evidence.html')
    parcel_url = 'https://pro.tucsonaz.gov/parcel_search/115180220'
    assert parcel_url not in evidence_context['after']
    evidence_context['after'] = sorted([*evidence_context['after'], parcel_url])
    (target / 'expectations-q016.json').write_text(json.dumps(fixture))
    subprocess.run(['node', str(target / 'q016.mjs'), *sys.argv[1:]], check=True)
