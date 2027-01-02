#!/usr/bin/env python3
"""Check source or real Pages output against the frozen .org search inventory."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from urllib.parse import unquote, urljoin, urlsplit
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
RETIRED_ROUTES = {'watch-phoenix.html', 'watch-tucson.html', 'search-all.html'}
FEATURE_ARTICLES = {
    '2026-12-28-pima-safr-contract.html',
    '2026-12-28-pima-affordable-portfolio.html',
    '2026-12-28-maricopa-cdbg-audit.html',
    '2026-12-28-phoenix-rio-fresco.html',
}
JANUARY_BASE = 'b0971b92af96830dba3160354674e3f6f48ef363'
JANUARY_ROUTES = ('point-in-time.html', 'december-evidence.html')
JANUARY_EXCLUSIONS = (
    'scripts/build-january.py', 'scripts/january_questions.py', 'scripts/january_placements.py',
    'scripts/january_search.py', 'scripts/january_regions.py',
)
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


def january_inventory(root, output, rows, historical_config):
    """Verify the frozen inventory first, then the two additions and five build exclusions."""
    previous = lambda name: subprocess.check_output(['git', 'show', JANUARY_BASE + ':' + name], cwd=root)
    original_map = previous('sitemap.xml')
    original_urls = locs(original_map)
    assert len(original_urls) == 39 == len(rows) - 1
    assert set(original_urls) == {r['canonical'] for r in rows}, 'Migration inventory changed before January'
    marker = f'  <url>\n    <loc>{ORIGIN}/tucson.html</loc>\n  </url>\n'.encode()
    assert original_map.count(marker) == 1
    addition = b''.join(f'  <url>\n    <loc>{ORIGIN}/{name}</loc>\n  </url>\n'.encode() for name in JANUARY_ROUTES)
    january_map = original_map.replace(marker, addition + marker)
    expected_map = january_map.replace(marker, marker.replace(b'/tucson.html', b'/reports/2026-year-end.html') + marker)
    assert len(locs(expected_map)) == len(locs(january_map)) + 1
    for tree in (root, output):
        assert (tree / 'sitemap.xml').read_bytes() == expected_map, 'Unexpected January sitemap delta'
    additions = []
    for name in JANUARY_ROUTES:
        url = ORIGIN + '/' + name
        assert canonical(previous(name)) == url, ('Historical canonical changed', name)
        assert canonical((root / name).read_bytes()) == url, ('January canonical mismatch', name)
        assert (output / name).read_bytes() == (root / name).read_bytes(), ('Built January page differs', name)
        additions.append({'file': name, 'canonical': url})
    assert previous('_config.yml') == historical_config, 'Protected historical config changed'
    expected_config = historical_config + b''.join(f'  - {name}\n'.encode() for name in JANUARY_EXCLUSIONS)
    assert (root / '_config.yml').read_bytes() == expected_config, 'Unexpected January Pages configuration'
    for name in JANUARY_EXCLUSIONS:
        assert (root / name).is_file(), ('Missing build module', name)
        if output != root:
            assert not (output / name).exists(), ('Build script in production output', name)
    return additions


def check_retired_routes(output):
    # Historical inventories and QA fixtures may describe old paths. Check the
    # actual documents and scripts they load, including generated Pages HTML.
    for name in RETIRED_ROUTES:
        assert not (output / name).exists() and not (ROOT / name).exists(), name
    assert (output / '404.html').read_bytes() == (ROOT / '404.html').read_bytes()
    assert html.parse(str(output / '404.html')).xpath('//main//a[@href="/search.html"]')
    scripts = set()
    for page in output.rglob('*.html'):
        rel = page.relative_to(output)
        if output == ROOT and ('node_modules' in rel.parts or rel.parts[0].endswith('-qa-screenshots')):
            continue
        doc = html.parse(str(page))
        links = doc.xpath('//@href | //@action | //@src')
        for tag in doc.xpath('//meta[@http-equiv]'):
            if tag.get('http-equiv').lower() == 'refresh':
                links.append(tag.get('content', '').partition('=')[2].strip(" \"'"))
        for link in links:
            path = unquote(urlsplit(urljoin(ORIGIN + '/' + rel.as_posix(), link)).path).strip('/')
            assert path not in RETIRED_ROUTES, ('Active retired route', rel, link)
        for script in doc.xpath('//script'):
            src = script.get('src')
            if not src:
                assert not any(name in (script.text or '') for name in RETIRED_ROUTES), rel
                continue
            url = urlsplit(urljoin(ORIGIN + '/' + rel.as_posix(), src))
            if url.hostname in ('housingaccountabilityproject.org', 'housingaccountabilityproject.github.io'):
                scripts.add(unquote(url.path).lstrip('/'))
    classic = scripts & {'assets/site-search.js', 'assets/search-index.js', 'assets/search-source-urls.js'}
    assert not classic, ('Retired Classic Search scripts in active pages', sorted(classic))
    for asset in scripts | {'feed.xml', 'sitemap.xml'}:
        content = (output / asset).read_text()
        assert not any(name in content for name in RETIRED_ROUTES), ('Active retired route', asset)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    output = args.output.resolve()
    check_retired_routes(output)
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
            expected_url = ORIGIN + '/search.html' if name == 'phoenix/search.html' else canonical(expected)
            assert current == expected_url, ('Built canonical mismatch', name)
            rows.append({'file': name, 'canonical': current})
    assert set(redirects) == OLD_ARCHIVES
    assert html.parse(str(output / CURRENT_ARCHIVE)).xpath('//*[@id="archived-updates"]')
    # The frozen migration inventory above still pins its 35 historical
    # canonicals. Admit only the four separately reviewed new feature routes.
    for name in sorted(FEATURE_ARTICLES):
        expected_url = ORIGIN + '/' + name
        assert (ROOT / name).is_file() and (output / name).is_file(), ('Feature route missing', name)
        assert canonical((ROOT / name).read_bytes()) == expected_url, ('Feature source canonical', name)
        assert canonical((output / name).read_bytes()) == expected_url, ('Feature output canonical', name)
        rows.append({'file': name, 'canonical': expected_url})
    rows.extend(january_inventory(ROOT, output, rows, original('_config.yml')))
    report = 'reports/2026-year-end.html'
    report_url = ORIGIN + '/' + report
    assert canonical((ROOT / report).read_bytes()) == report_url
    for name in (report, 'reports/2026-year-end.pdf', 'assets/home-year-end.css'):
        assert (ROOT / name).read_bytes() == (output / name).read_bytes(), ('Report output differs', name)
    rows.append({'file': report, 'canonical': report_url})
    canonical_urls = {r['canonical'] for r in rows}
    # Only the Phoenix compatibility entry shares another page's canonical.
    assert len(canonical_urls) == len(rows) - 1 == len(new_urls)
    assert {r['file'] for r in rows if r['canonical'] == ORIGIN + '/search.html'} == {'search.html', 'phoenix/search.html'}
    for url in new_urls:
        path = urlsplit(url).path.lstrip('/')
        name = path + 'index.html' if not path or path.endswith('/') else path
        assert (output / name).is_file(), ('Sitemap destination absent from output', url)
        assert canonical((output / name).read_bytes()) == url, ('Sitemap/canonical disagreement', url)
    existing_exceptions = sorted(canonical_urls - set(new_urls))
    assert not existing_exceptions, ('Unexpected omission from sitemap', existing_exceptions)
    robots = (output / 'robots.txt').read_text()
    directives = [s.partition(':')[2].strip() for s in robots.splitlines() if s.lower().startswith('sitemap:')]
    assert directives == [ORIGIN + '/sitemap.xml'], 'Wrong or duplicate robots Sitemap directive'
    for name in ('feed.xml', 'google7522bd7ac47935b5.html', 'CNAME', '_config.yml'):
        if name == 'feed.xml':
            verify_atom_feed(ROOT)
            assert atom_feed_legacy_bytes(ROOT) == original(name), 'Protected historical feed changed'
            assert (output / name).read_bytes() == (ROOT / name).read_bytes(), 'Built Atom successor differs from source'
            continue
        if name == '_config.yml':
            # january_inventory checked both the historical bytes and the exact successor.
            continue
        assert (ROOT / name).read_bytes() == original(name), ('Protected source changed', name)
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
          'sitemap/canonical agreement, robots directive, exact Atom/config successors and unchanged verification/CNAME.')
    print('PASS six archive redirects, both Watchlists and Classic Search retired, custom 404 recovery and no retired links.')


if __name__ == '__main__':
    main()
