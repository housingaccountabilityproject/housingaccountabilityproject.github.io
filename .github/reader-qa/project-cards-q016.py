"""Run the frozen Q-016 suite with the three reviewed shared-file pins and the R5 total."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from contextlib import contextmanager

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from site_inspection_preservation import (
    SITE_AUDIT_BASE, SITE_AUDIT_PINS, TUCSON_LISTENING_PINS,
    SESSION_SEARCH_PINS, CONTACT_PINS, bond_transition, verify_site_audit_successor, verify_tucson_listening_successor,
    DEC02_PIMA_PINS, dec02_pima_predecessor, dec02_pima_transition,
    DEC02_PHX_PINS, dec02_phx_predecessor,
    HELP80_PINS, help80_predecessor,
    PR35_S07_PINS, pr35_s07_predecessor,
    PR35_S07_DATE_PINS, pr35_s07_date_predecessor,
    PR35_H07_PINS, pr35_h07_predecessor,
    MASTER_LEASE_PINS, master_lease_predecessor,
    PR35_H06_PINS, pr35_h06_predecessor,
    PR35_N02_N03_PINS, pr35_n02_n03_predecessor,
    PR35_S03_PINS, pr35_s03_predecessor,
    PR35_I04_PINS, pr35_i04_predecessor,
    PR35_I05_S09_PINS, pr35_i05_s09_predecessor,
    TONIGHT_BUNDLE_PINS, tonight_bundle_predecessor,
    DEC4_AUDIT_BASE, DEC4_AUDIT_PINS, dec4_audit_transition,
    READER_DATES_BASE, READER_DATES_PINS, reader_dates_transition,
    TUCSON_PROJECT_BASE, TUCSON_PROJECT_PINS, tucson_project_transition,
    ARIZONA_SNAPSHOT_BASE, ARIZONA_SNAPSHOT_PINS, arizona_snapshot_transition,
    PHOENIX_CARDS_BASE, PHOENIX_CARDS_PINS, phoenix_cards_transition,
    PHOENIX_FUNDING_BASE, PHOENIX_FUNDING_SEARCH_PINS, verify_reviewed_phoenix_funding,
    TUCSON_CARDS_APPROVED_HEAD, TUCSON_CARDS_Q016_SEARCH_PINS, verify_tucson_cards_candidate,
    LA_VICTORIA_RECORDS_Q016_SEARCH_BEFORE, LA_VICTORIA_RECORDS_Q016_SEARCH_PINS,
    LA_VICTORIA_RECORDS_CANDIDATE, la_victoria_records_q016_search_transition,
    LARIAT_PR122_BASE, LARIAT_PR122_BLOBS, verify_lariat_pr122_successor,
    ABC_MAINSTREAM_BASE, ABC_MAINSTREAM_PINS, abc_mainstream_transition,
    OPINION_BASE, verify_release,
)


@contextmanager
def verified_q016_history():
    # The current test merge must first pass the complete successor audit.
    verify_release(ROOT)
    with tempfile.TemporaryDirectory(prefix='hap-q016-predecessor-') as temporary:
        prior = Path(temporary) / 'prior'
        subprocess.run(['git', 'worktree', 'add', '--detach', str(prior), OPINION_BASE],
                       cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
        try:
            yield prior
        finally:
            subprocess.run(['git', 'worktree', 'remove', '--force', str(prior)],
                           cwd=ROOT, check=True, stdout=subprocess.DEVNULL)

HERE = Path(__file__).resolve().parent
PINS = {'assets/search-index.js': '35552b78e0b384061c7b3e081e45dd7f95828323ee82994e198270410f35ae3e', 'assets/search-source-urls.js': '433c43ef37f48c0522bc3e31628d4490c2abbdb0a2580772e5ee375ff3e4a836', 'data/search-coverage.json': '9c4b6be04b1b2a40d768e60138fe5132ec1fad48990521370470103cf0635b8e'}
ORIGINAL_RUNNER = 'd6766c91d41c091ea1da1a608ba238e4b7509f72cbbdafc50f81505c0cee9252'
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
    bond_transition(ROOT)
    fixture['search_count'] += 4
    fixture['category_count'] += 2
    fixture['content_sha256'].update({'assets/search-index.js': 'dfe25431dd00ec67edb4ce03aacf3084468ca0b205347a404fab67e4604e998c', 'assets/search-source-urls.js': '194150fe9cd504434ef1952715a60ef39f8beddd285753054a6f61e78e3ff6b7', 'data/search-coverage.json': 'c00e12cf5a7a993ecc90b8f4642c598b995beb611d6e74ddcc572a7108cf3f98', 'evidence.html': '976e558a0d00b33e4553aea8c08968454aa6319f6083fbce48cb9be156e578d5', 'data/category-search.json': '650de431d6644a1918e2859790dc545b4a69d8c5dd6f8196c6ae34e22278a28c', 'assets/category-search-data.js': '226ca9dca4d0a62fc55a08a0c88a2dbfe6ec449228fe669e73164a43731323a7'})
    for name in ('assets/search-index.js', 'data/search-coverage.json'):
        fixture['content_sha256'][name] = SESSION_SEARCH_PINS[name]
    citations = [
        'https://pima.legistar.com/LegislationDetail.aspx?GUID=95BCD351-1FDC-4FDF-ACBF-F24B96214E15&ID=8327138',
        'https://stifelinstitutional.com/wp-content/uploads/static-data/forward-calendar/F061EA5A-0059-4C10-B16E-BCEEE2B53A45.pdf',
    ]
    assert set(citations).isdisjoint(evidence_context['after'])
    evidence_context['after'] = sorted(evidence_context['after'] + citations)
    dec02_pima_transition(ROOT)
    pima_shared_search = {
        'assets/category-search-data.js', 'assets/search-index.js', 'assets/search-source-urls.js',
        'data/category-search.json', 'data/search-coverage.json',
    }
    assert pima_shared_search == fixture['content_sha256'].keys() & DEC02_PIMA_PINS.keys()
    for name in sorted(pima_shared_search):
        predecessor = dec02_pima_predecessor(ROOT, name)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = DEC02_PIMA_PINS[name]
    fixture['search_count'] += 1
    fixture['category_count'] += 1
    phoenix_shared_search = {'assets/category-search-data.js', 'data/category-search.json'}
    assert phoenix_shared_search == fixture['content_sha256'].keys() & DEC02_PHX_PINS.keys()
    for name in sorted(phoenix_shared_search):
        predecessor = dec02_phx_predecessor(ROOT, name)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = DEC02_PHX_PINS[name]
    fixture['category_count'] += 1
    help_generated = {'assets/search-index.js', 'data/search-coverage.json'}
    assert help_generated == fixture['content_sha256'].keys() & HELP80_PINS.keys()
    for name in sorted(help_generated):
        predecessor = help80_predecessor(ROOT, name)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = HELP80_PINS[name]
    reviewed_search = {'assets/category-search-data.js', 'data/category-search.json'}
    for pins, read_prior in (
        (PR35_S07_PINS, pr35_s07_predecessor),
        (PR35_S07_DATE_PINS, pr35_s07_date_predecessor),
        (MASTER_LEASE_PINS, master_lease_predecessor),
    ):
        assert reviewed_search == fixture['content_sha256'].keys() & pins.keys()
        for name in sorted(reviewed_search):
            predecessor = read_prior(ROOT, name)
            assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
            fixture['content_sha256'][name] = pins[name]
    assert help_generated == fixture['content_sha256'].keys() & PR35_H07_PINS.keys()
    for name in sorted(help_generated):
        predecessor = pr35_h07_predecessor(ROOT, name)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = PR35_H07_PINS[name]
    name = 'assets/search-index.js'
    assert {name} == fixture['content_sha256'].keys() & PR35_H06_PINS.keys()
    predecessor = pr35_h06_predecessor(ROOT, name)
    assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
    fixture['content_sha256'][name] = PR35_H06_PINS[name]
    navigation_pages = {'evidence.html', 'questions-records.html'}
    assert navigation_pages == fixture['content_sha256'].keys() & PR35_N02_N03_PINS.keys()
    for name in sorted(navigation_pages):
        predecessor = pr35_n02_n03_predecessor(ROOT, name)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = PR35_N02_N03_PINS[name]
    assert reviewed_search == fixture['content_sha256'].keys() & PR35_S03_PINS.keys()
    for name in sorted(reviewed_search):
        predecessor = pr35_s03_predecessor(ROOT, name)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = PR35_S03_PINS[name]
    assert reviewed_search == fixture['content_sha256'].keys() & PR35_I04_PINS.keys()
    for name in sorted(reviewed_search):
        predecessor = pr35_i04_predecessor(ROOT, name)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = PR35_I04_PINS[name]
    fixture['category_count'] -= 1
    assert reviewed_search == fixture['content_sha256'].keys() & PR35_I05_S09_PINS.keys()
    for name in sorted(reviewed_search):
        predecessor = pr35_i05_s09_predecessor(ROOT, name)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = PR35_I05_S09_PINS[name]
    fixture['category_count'] += 1
    reviewed_bundle = {'assets/category-search-data.js', 'assets/search-index.js',
                       'assets/search-source-urls.js', 'data/category-search.json',
                       'data/search-coverage.json'}
    assert reviewed_bundle == fixture['content_sha256'].keys() & TONIGHT_BUNDLE_PINS.keys()
    for name in sorted(reviewed_bundle):
        predecessor = tonight_bundle_predecessor(ROOT, name)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = TONIGHT_BUNDLE_PINS[name]
    fixture['search_count'] += 1
    fixture['category_count'] += 2
    abc_mainstream_transition(ROOT)
    assert reviewed_search == fixture['content_sha256'].keys() & ABC_MAINSTREAM_PINS.keys()
    for name in sorted(reviewed_search):
        predecessor = subprocess.check_output(
            ['git', 'show', ABC_MAINSTREAM_BASE + ':' + name], cwd=ROOT)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = ABC_MAINSTREAM_PINS[name]
    fixture['category_count'] += 1
    dec4_audit_transition(ROOT)
    assert reviewed_bundle == fixture['content_sha256'].keys() & DEC4_AUDIT_PINS.keys()
    for name in sorted(reviewed_bundle):
        predecessor = subprocess.check_output(['git', 'show', DEC4_AUDIT_BASE + ':' + name], cwd=ROOT)
        assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = DEC4_AUDIT_PINS[name]
    reader_dates_transition(ROOT)
    shared = {'questions-records.html', 'assets/category-search-data.js',
              'assets/search-index.js', 'data/category-search.json'}
    assert shared == fixture['content_sha256'].keys() & READER_DATES_PINS.keys()
    for name in sorted(shared):
        prior = subprocess.check_output(['git', 'show', READER_DATES_BASE + ':' + name], cwd=ROOT)
        assert hashlib.sha256(prior).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = READER_DATES_PINS[name]
    tucson_project_transition(ROOT)
    for name in sorted(fixture['content_sha256'].keys() & TUCSON_PROJECT_PINS.keys()):
        prior = subprocess.check_output(['git', 'show', TUCSON_PROJECT_BASE + ':' + name], cwd=ROOT)
        assert hashlib.sha256(prior).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = TUCSON_PROJECT_PINS[name]
    arizona_snapshot_transition(ROOT)
    snapshot_search = {'assets/category-search-data.js', 'data/category-search.json'}
    assert snapshot_search == fixture['content_sha256'].keys() & ARIZONA_SNAPSHOT_PINS.keys()
    for name in sorted(snapshot_search):
        prior = subprocess.check_output(['git', 'show', ARIZONA_SNAPSHOT_BASE + ':' + name], cwd=ROOT)
        assert hashlib.sha256(prior).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = ARIZONA_SNAPSHOT_PINS[name]
    phoenix_cards_transition(ROOT)
    phoenix_cards_search = {'assets/category-search-data.js', 'data/category-search.json'}
    assert phoenix_cards_search == fixture['content_sha256'].keys() & PHOENIX_CARDS_PINS.keys()
    for name in sorted(phoenix_cards_search):
        prior = subprocess.check_output(['git', 'show', PHOENIX_CARDS_BASE + ':' + name], cwd=ROOT)
        assert hashlib.sha256(prior).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = PHOENIX_CARDS_PINS[name]
    fixture['category_count'] += 13
    with verified_q016_history() as prior:
        verify_reviewed_phoenix_funding(prior)
    assert fixture['category_count'] == 256
    assert phoenix_cards_search == PHOENIX_FUNDING_SEARCH_PINS.keys()
    for name, digest in PHOENIX_FUNDING_SEARCH_PINS.items():
        prior = subprocess.check_output(['git', 'show', PHOENIX_FUNDING_BASE + ':' + name], cwd=ROOT)
        assert hashlib.sha256(prior).hexdigest() == fixture['content_sha256'][name], name
        fixture['content_sha256'][name] = digest
    with verified_q016_history() as prior:
        verify_tucson_cards_candidate(prior)
    assert set(TUCSON_CARDS_Q016_SEARCH_PINS) <= fixture['content_sha256'].keys()
    for name, digest in TUCSON_CARDS_Q016_SEARCH_PINS.items():
        reviewed = subprocess.check_output(
            ['git', 'show', TUCSON_CARDS_APPROVED_HEAD + ':' + name], cwd=ROOT)
        assert hashlib.sha256(reviewed).hexdigest() == digest, name
        fixture['content_sha256'][name] = digest
    la_victoria_search = la_victoria_records_q016_search_transition(ROOT)
    if la_victoria_search:
        assert set(la_victoria_search) == set(LA_VICTORIA_RECORDS_Q016_SEARCH_PINS)
        for name, digest in LA_VICTORIA_RECORDS_Q016_SEARCH_PINS.items():
            predecessor = subprocess.check_output(
                ['git', 'show', LA_VICTORIA_RECORDS_CANDIDATE + '^:' + name], cwd=ROOT)
            assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
            fixture['content_sha256'][name] = digest
    lariat_search = verify_lariat_pr122_successor(ROOT)
    if lariat_search:
        generated_search = set(LARIAT_PR122_BLOBS) & fixture['content_sha256'].keys()
        assert generated_search == {
            'assets/search-index.js', 'assets/search-source-urls.js', 'data/search-coverage.json'
        }
        for name in sorted(generated_search):
            predecessor = subprocess.check_output(
                ['git', 'show', LARIAT_PR122_BASE + ':' + name], cwd=ROOT)
            assert hashlib.sha256(predecessor).hexdigest() == fixture['content_sha256'][name], name
            fixture['content_sha256'][name] = hashlib.sha256((ROOT / name).read_bytes()).hexdigest()
    (target / 'expectations-q016.json').write_text(json.dumps(fixture))
    subprocess.run(['node', str(target / 'q016.mjs'), *sys.argv[1:]], check=True)
