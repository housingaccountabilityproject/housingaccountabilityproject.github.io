#!/usr/bin/env python3
"""Check source or real Pages output against the frozen .org search inventory."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from urllib.parse import urlsplit
from lxml import etree, html
from org_search_preservation import BASE, MANIFEST, canonical_successor, homepage_wording_successor

from site_inspection_preservation import (HUD_DEC4_MERGE, RELEASE_BASE, atom_feed_legacy_bytes,
                                          hud_dec4_candidate, phoenix_questions_transition,
                                          released_source, verify_atom_feed, verify_release)

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'https://housingaccountabilityproject.org'
OLD_ARCHIVES = {'research-updates-archive.html',
                *(f'research-updates-archive-{n}.html' for n in range(2, 7))}
CURRENT_ARCHIVE = 'archive-tucson.html'
TEST_EXPECTATION_BASE = 'f5935cd29716452c9db5691669b9dab13aa69d09'
HOMEPAGE_RELEASE_BASE = '1c9d6146757bc03c358cdfb01c7f260b46a82264'
HOMEPAGE_RELEASE_PATHS = {
    'index.html',
    '_data/org_search_transition.json',
    'scripts/check-list-baseline.py',
    'scripts/check-regional-editions.py',
    'scripts/org_search_preservation.py',
    'scripts/check-org-search.py',
}
TEST_EXPECTATION_EDITS = {
    'scripts/test-portable-print.mjs': (
        b"new URL(href,'https://housingaccountabilityproject.github.io/evidence.html')",
        b"new URL(href,'https://housingaccountabilityproject.org/evidence.html')"),
    'scripts/test-funding-framework.mjs': (
        b"assert.equal(url.origin,'https://housingaccountabilityproject.github.io')",
        b"assert.equal(url.origin,'https://housingaccountabilityproject.org')"),
}


def verified_test_expectation_paths():
    # Admit these two paths only after checking their complete bytes against
    # the frozen prior head plus the independently specified literal edit.
    # An unrelated assertion/comment change in either allowed path still fails.
    for name, (before, after) in TEST_EXPECTATION_EDITS.items():
        prior = subprocess.check_output(['git', 'show', TEST_EXPECTATION_BASE + ':' + name], cwd=ROOT)
        assert prior.count(before) == 1, ('Ambiguous saved test expectation', name)
        assert released_source(ROOT, name) == prior.replace(before, after, 1), ('Unexpected test expectation edit', name)
    return set(TEST_EXPECTATION_EDITS)


def verified_homepage_release_paths():
    # Keep the original migration inventory exact and separately constrain the
    # later homepage release to its reviewed HTML and preservation-validation files.
    changed = set(subprocess.check_output(
        ['git', 'diff', '--no-renames', '--name-only', HOMEPAGE_RELEASE_BASE, RELEASE_BASE, '--'], cwd=ROOT
    ).decode().splitlines())
    assert changed == HOMEPAGE_RELEASE_PATHS, ('Unexpected homepage release diff',
                                              sorted(changed ^ HOMEPAGE_RELEASE_PATHS))
    return HOMEPAGE_RELEASE_PATHS


def locs(content):
    return etree.fromstring(content).xpath('//*[local-name()="loc"]/text()')


def canonical(content):
    nodes = html.fromstring(content).xpath('//link[@rel="canonical"]/@href')
    assert len(nodes) == 1, 'Missing or duplicate canonical'
    return nodes[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    output = args.output.resolve()
    transition = json.loads((ROOT / MANIFEST).read_text())
    assert transition['base'] == BASE
    assert json.loads((ROOT / '_data/canonical_origin.json').read_text()) == {'origin': ORIGIN}
    original = lambda name: subprocess.check_output(['git', 'show', BASE + ':' + name], cwd=ROOT)
    old_urls = locs(original('sitemap.xml'))
    historical_urls = locs(released_source(ROOT, 'sitemap.xml'))
    source_urls = locs((ROOT / 'sitemap.xml').read_bytes())
    new_urls = locs((output / 'sitemap.xml').read_bytes())
    assert new_urls == source_urls, 'Built sitemap differs from current source'
    suffix = lambda url: (urlsplit(url).path, urlsplit(url).query, urlsplit(url).fragment)
    assert len(old_urls) == len(historical_urls) == 38
    assert [suffix(u) for u in historical_urls] == [suffix(u) for u in old_urls], 'Historical sitemap changed'
    assert len(set(new_urls)) == len(new_urls), 'Duplicate sitemap URL'
    assert all(urlsplit(u).scheme + '://' + urlsplit(u).netloc == ORIGIN for u in new_urls)
    release_paths = verify_release(ROOT)
    rows = []
    redirects = []
    for name in transition['canonical_files']:
        old = original(name)
        expected = canonical_successor(old)
        if name == 'index.html':
            expected = homepage_wording_successor(expected)
        tracker_page = name == 'phoenix/questions.html' and name in phoenix_questions_transition(ROOT)
        assert released_source(ROOT, name) == expected, ('Editorial HTML or historical citation changed', name)
        if tracker_page:
            expected = (ROOT / name).read_bytes()
        assert (output / name).is_file() == (ROOT / name).is_file(), ('Built/source route inventory differs', name)
        if not (ROOT / name).is_file():
            continue
        built = (output / name).read_bytes()
        current = canonical(built)
        if name in OLD_ARCHIVES:
            target = CURRENT_ARCHIVE + '#archived-updates'
            doc = html.fromstring(built)
            assert current == ORIGIN + '/' + CURRENT_ARCHIVE, ('Incorrect archive canonical', name)
            assert doc.xpath('//meta[@http-equiv="refresh"]/@content') == ['0; url=' + target], name
            assert doc.xpath('//main//a/@href') == [target], name
            assert not doc.xpath('//main//*[@data-update-summary]'), name
            redirects.append(name)
        else:
            assert current == canonical(expected), ('Built canonical mismatch', name)
            rows.append({'file': name, 'canonical': current})
    assert set(redirects) == OLD_ARCHIVES
    assert html.parse(str(output / CURRENT_ARCHIVE)).xpath('//*[@id="archived-updates"]')
    canonical_urls = {r['canonical'] for r in rows}
    assert len(canonical_urls) == len(new_urls) + 2
    for url in new_urls:
        path = urlsplit(url).path.lstrip('/')
        name = path + 'index.html' if not path or path.endswith('/') else path
        assert (output / name).is_file(), ('Sitemap destination absent from output', url)
        assert canonical((output / name).read_bytes()) == url, ('Sitemap/canonical disagreement', url)
    existing_exceptions = sorted(canonical_urls - set(new_urls))
    assert existing_exceptions == [
        ORIGIN + '/watch-phoenix.html', ORIGIN + '/watch-tucson.html']
    robots = (output / 'robots.txt').read_text()
    directives = [s.partition(':')[2].strip() for s in robots.splitlines() if s.lower().startswith('sitemap:')]
    assert directives == [ORIGIN + '/sitemap.xml'], 'Wrong or duplicate robots Sitemap directive'
    for name in ('feed.xml', 'google7522bd7ac47935b5.html', 'CNAME', '_config.yml'):
        if name == 'feed.xml':
            verify_atom_feed(ROOT)
            assert atom_feed_legacy_bytes(ROOT) == original(name), 'Protected historical feed changed'
            assert (output / name).read_bytes() == (ROOT / name).read_bytes(), 'Built Atom successor differs from source'
            continue
        assert (ROOT / name).read_bytes() == original(name), ('Protected source changed', name)
        if name != '_config.yml':
            assert (output / name).read_bytes() == original(name), ('Protected output changed', name)
    allowed = (set(transition['files']) | set(transition['added']) | {MANIFEST} |
               verified_test_expectation_paths() | verified_homepage_release_paths() | release_paths)
    # verify_release verified history through the HUD merge for its descendants.
    # Compare that same range here, including paths changed in earlier releases.
    history_end = HUD_DEC4_MERGE if hud_dec4_candidate(ROOT) else 'HEAD'
    changed = set(subprocess.check_output(
        ['git', 'diff', '--no-renames', '--name-only', BASE, history_end, '--'], cwd=ROOT
    ).decode().splitlines())
    assert changed == allowed, ('Unexpected migration diff', sorted(changed ^ allowed))
    report = {'base': BASE, 'origin': ORIGIN, 'sitemapCount': len(new_urls), 'canonicalCount': len(canonical_urls),
              'builtPathInventoryMatchesSource': True, 'duplicates': 0, 'canonicalPages': rows,
              'existingSitemapOmissions': existing_exceptions, 'archiveRedirects': sorted(redirects),
              'feedSHA256': hashlib.sha256((output / 'feed.xml').read_bytes()).hexdigest(),
              'scope': 'Built Pages output' if output != ROOT else 'Committed source'}
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2) + '\n')
    print(f'PASS {report["scope"]}: {len(new_urls)} current sitemap paths, {len(canonical_urls)} .org canonicals, '
          'sitemap/canonical agreement, robots directive, exact Atom successor and unchanged verification/config/CNAME.')
    print('PASS six retired Tucson archive routes redirect; two existing Watchlists remain outside the sitemap.')


if __name__ == '__main__':
    main()
