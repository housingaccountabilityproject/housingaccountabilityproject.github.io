"""Verify the exact approved Amazon Flats and search-label release."""
import hashlib
import subprocess
from functools import lru_cache
import re

RELEASE_BASE = '2986596a080a97ce31222cd4c94a591aea5ec7a6'
REVIEWED = {
    'assets/category-search-data.js': '410099b93a96ed2b88fb991de337b8e1b0ba54ba8329871af044f44c3aed58e8',
    'assets/search-index.js': '0f9ab765e7ad88a3a057f17cd70eaf19065092b37a9d753a0799a6f256602890',
    'assets/search-source-urls.js': '3eeafe43083bf77a9f9efe4c80c504d71a2de8991a84f33efdc4b44972668501',
    'data/category-search.json': 'cc8eac8317737cb8e3965b3fc6a6c63fe151fe798974b83190b90ffff2c08601',
    'data/search-coverage.json': 'fe5838ea15baa6abb39699771e8c14b02e98b0de3c2a08ac6afebcb3d61c9f2f',
    'evidence.html': 'e7c103eb4e4acceed2ff8351ba85337aa54559b42d147f0355b6e2926e512f26',
    'findings.html': 'be295ca0b19290471da693252f337b0b1767076196adf7310bb42fe47a2ef7c2',
    'housing-projects.html': 'b25785e918dccc8d01a9b10aa222442ab41bfc8e39ca36b9481051de248c5864',
    'phoenix/records.html': 'fc01a53a6dce8d48fbb66c917f233e7332fe5131ce6cf8b1b5300e69a6b7f0ed',
    'questions-records.html': 'ffa6292d22146ca87c8358c74d033624375bbec30c07f51b3bdb595de836e135',
    'scripts/build-phoenix-records.py': '3f61558b491885564b6605c1550d1ea8aa3e16775320788a6cb8ece45596727a',
}
VALIDATION_PATHS = {
    'scripts/check-org-search.py',
    'scripts/org_search_preservation.py',
    'scripts/site_inspection_preservation.py',
}

VALIDATION_HASHES = {'scripts/check-org-search.py': '32dfe8575f0ad0df1c602d75d9a2025e44696fd18dfd6d080838c37523fc659e', 'scripts/org_search_preservation.py': 'e7c5e0b1950154ac2bf57f314989dea80309f3ad0cf36acfd1515024edc778cd'}

# Additive Q-016 transition. Historical release pins and entry checks remain intact.
Q016_BASE = 'e98cfb39700043e17631396b40c5acbb97abf6dd'
Q016_CONTENT = '8c274c5d221e100e2c4eaba80ccb1786cae9a7d2'
Q016_TREE = '41fc775af7d9631b5888c9dfdbd77b85b0cee4a1'
Q016_MANIFEST = '_data/fqv_q016_transition.json'
Q016_FILES = frozenset(('evidence.html', 'questions-records.html',
    'data/category-search.json', 'data/search-coverage.json',
    'assets/category-search-data.js', 'assets/search-index.js', 'assets/search-source-urls.js'))
Q016_PROFILES = (
    frozenset(('scripts/site_inspection_preservation.py',)),
    frozenset(('scripts/site_inspection_preservation.py', '.github/workflows/phoenix-records-qa.yml')),
    frozenset(('scripts/site_inspection_preservation.py', '.github/workflows/phoenix-records-qa.yml',
        '.github/workflows/reader-tools-qa.yml', '.github/reader-qa/q016.mjs',
        '.github/reader-qa/expectations-q016.json')),
)

R5_BASE = 'ff21cdb3aaa48574be90f2ed40c1ed2569bd6cb8'
R5_CONTENT = '7daae0fde8319e95ad01a5cc17938820c33c9587'
R5_TREE = 'c851b2605539e5046a0c9da3924cf3a374540a0e'
R5_SEAL = '_data/project_cards_r5_validation.txt'
R5_VALIDATION = {
    '.github/reader-qa/project-cards-r5.json', '.github/reader-qa/project-cards-r5.mjs',
    '.github/reader-qa/project-cards-pdf.py', '.github/reader-qa/project-cards-q016.py',
    '.github/workflows/reader-tools-qa.yml', 'scripts/check-phoenix-records.py',
    'scripts/test-phoenix-index.mjs', 'scripts/test-approved-site-design.mjs',
    'scripts/test-list-browser.mjs', 'scripts/test-search.cjs', 'scripts/test-city-reader-journeys.mjs',
    'scripts/site_inspection_preservation.py',
}


@lru_cache(maxsize=1)
def project_card_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root, text=True).strip()

    seal_path = root / R5_SEAL
    assert seal_path.is_file() and not seal_path.is_symlink() and not seal_path.stat().st_mode & 0o111
    seal = seal_path.read_bytes()
    assert re.fullmatch(rb'[0-9a-f]{40}\n', seal), 'Invalid project-card validation seal'
    qa = seal.decode().strip()
    assert git('rev-parse', R5_CONTENT + '^') == R5_BASE
    assert git('rev-parse', R5_CONTENT + '^{tree}') == R5_TREE
    assert git('rev-list', '--parents', '-n1', qa).split() == [qa, R5_CONTENT]
    qa_paths = set(git('diff', '--name-only', R5_CONTENT, qa).splitlines())
    assert qa_paths == R5_VALIDATION, ('Unexpected project-card validation scope', qa_paths ^ R5_VALIDATION)
    # The private review seal names the exact QA commit. Compare the whole checkout,
    # including file modes, to its tree. Only the one-line seal is added afterward.
    subprocess.run(['git', 'diff', '--quiet', qa, '--', '.', ':(exclude)' + R5_SEAL],
                   cwd=root, check=True)
    assert git('ls-files', '--stage', '--', R5_SEAL).startswith('100644 '), 'Wrong seal mode'
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked files'
    return set(git('diff', '--name-only', R5_BASE, qa).splitlines()) | {R5_SEAL}


def predecessor_bytes(root, name):
    if name in project_card_transition(root):
        return subprocess.check_output(['git', 'show', R5_BASE + ':' + name], cwd=root)
    return (root / name).read_bytes()


@lru_cache(maxsize=1)
def q016_transition(root):
    import json
    path = root / Q016_MANIFEST
    if not path.exists():
        return None
    manifest = json.loads(path.read_text())
    assert set(manifest) == {'schema', 'base', 'content', 'tree', 'files', 'validation_bindings'}
    assert (manifest['schema'], manifest['base'], manifest['content'], manifest['tree']) == (
        1, Q016_BASE, Q016_CONTENT, Q016_TREE), 'Wrong Q-016 transition identity'
    assert subprocess.check_output(['git', 'rev-parse', Q016_CONTENT + '^{tree}'], cwd=root,
        text=True).strip() == Q016_TREE
    assert set(manifest['files']) == Q016_FILES, 'Wrong Q-016 content scope'
    for name, pins in manifest['files'].items():
        assert set(pins) == {'before', 'after'}
        for key, revision in (('before', Q016_BASE), ('after', Q016_CONTENT)):
            expected = subprocess.check_output(['git', 'show', revision + ':' + name], cwd=root)
            assert hashlib.sha256(expected).hexdigest() == pins[key], ('Wrong immutable source pin', name)
        assert hashlib.sha256(predecessor_bytes(root, name)).hexdigest() == pins['after'], (
            'Unreviewed Q-016 content change', name)
    bindings = manifest['validation_bindings']
    assert frozenset(bindings) in Q016_PROFILES, 'Unreviewed validation profile'
    for name, digest in bindings.items():
        assert hashlib.sha256(predecessor_bytes(root, name)).hexdigest() == digest, (
            'Unreviewed Q-016 validation bytes', name)
    changed = set(subprocess.check_output(['git', 'diff', '--name-only', RELEASE_BASE, R5_BASE, '--'],
        cwd=root, text=True).splitlines())
    expected = set(REVIEWED) | VALIDATION_PATHS | Q016_FILES | {Q016_MANIFEST} | set(bindings)
    assert changed == expected, ('Unexpected Q-016 transition paths', sorted(changed ^ expected))
    untracked = subprocess.check_output(['git', 'ls-files', '--others', '--exclude-standard'],
        cwd=root, text=True).splitlines()
    assert not untracked, ('Unreviewed untracked files', untracked)
    return expected


def released_source(root, name):
    transition = q016_transition(root)
    current = predecessor_bytes(root, name)
    if transition and (name in Q016_FILES or name == '.github/workflows/reader-tools-qa.yml'):
        current = subprocess.check_output(['git', 'show', Q016_BASE + ':' + name], cwd=root)
    if name not in REVIEWED:
        return current
    assert hashlib.sha256(current).hexdigest() == REVIEWED[name], (
        'Unreviewed inspection or search change', name)
    return subprocess.check_output(['git', 'show', RELEASE_BASE + ':' + name], cwd=root)


def verify_release(root):
    changed = set(subprocess.check_output(
        ['git', 'diff', '--name-only', RELEASE_BASE, '--'], cwd=root, text=True).splitlines())
    expected = q016_transition(root) | project_card_transition(root)
    assert changed == expected, ('Unexpected inspection release paths', sorted(changed ^ expected))
    for name, digest in VALIDATION_HASHES.items():
        assert hashlib.sha256(predecessor_bytes(root, name)).hexdigest() == digest, (
            "Unreviewed validation change", name)
    for name in REVIEWED:
        released_source(root, name)
    return expected
