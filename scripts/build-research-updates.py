#!/usr/bin/env python3
"""Generate the six-entry journal front and six legacy archive redirects."""
from pathlib import Path
from html import escape
from collections import Counter
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from lxml import html, etree
import argparse
import hashlib
import json
import re
import runpy
import shutil
import subprocess
import sys
import textwrap

ROOT = Path(__file__).resolve().parents[1]
from site_inspection_preservation import atom_feed_legacy_bytes
PAGE = 'research-updates.html'
LIMIT = 6
LEGACY_ARCHIVE_COUNT = 6
ARCHIVE_TARGET = "archive-tucson.html#archived-updates"
ARCHIVE_CANONICAL = "https://housingaccountabilityproject.org/archive-tucson.html"
START = '<!-- BEGIN UPDATE BROWSER -->'
END = '<!-- END UPDATE BROWSER -->'
SOURCE_START = '<!-- BEGIN UPDATE SOURCE --><div class="updates-content">'
SOURCE_END = '</div><!-- END UPDATE SOURCE -->'
OPINION_ID = 'desert-cove-approvals-2026-11-19'
OPINION_URL = 'https://tucson.com/opinion/column/article_23b038c4-d708-449e-bf8e-afdaec6548ba.html'
ASSETS_START = '<!-- UPDATE BROWSER ASSETS -->'
ASSETS_END = '<!-- END UPDATE BROWSER ASSETS -->'


def clean(value):
    return ' '.join(value.split())


def original(raw):
    raw = re.sub(re.escape(START) + r'.*?' + re.escape(END), '', raw, flags=re.S)
    raw = re.sub(re.escape(ASSETS_START) + r'.*?' + re.escape(ASSETS_END), '', raw, flags=re.S)
    return raw.replace(SOURCE_START, '').replace(SOURCE_END, '')


def entries(raw, root=ROOT):
    """Use the recorded publication sequence, independently of dates in article text."""
    doc = html.fromstring(original(raw))
    result = {}
    nodes = doc.xpath('//main//article | //main/section[@id="craycroft-towers-board-action-2026-11-18" or @id="hud-oversight"]')
    for node in nodes:
        meta = node.xpath('./p[contains(concat(" ",normalize-space(@class)," ")," meta ")]')
        headings = node.xpath('./h2|./h3')
        title = clean(headings[0].text_content())
        paragraphs = node.xpath('./p[not(contains(concat(" ",normalize-space(@class)," ")," meta "))]')
        summary = textwrap.shorten(clean(paragraphs[0].text_content()), width=330, placeholder='…') if paragraphs else title
        if node.get('id') == 'pima-rural-csbg-faq-2026-12-02':
            # Keep the dated article intact. Both summary lists use the reviewed Search text.
            assert hashlib.sha256(summary.encode()).hexdigest() == 'c4a6c2cbe4e0485254f51f1afa1aab64e121d8bb7320c23388b1640e52de8cd0'
            catalog = json.loads((root / 'data/category-search.json').read_text())['records']
            card, = [r for r in catalog if r['key'] == 'tucson:research-updates.html#' + node.get('id')]
            summary, = card['summary']
            assert hashlib.sha256(summary.encode()).hexdigest() == '37c4ec1c85e6796f14e9ba86ccf926bed4abb572a39f82d0771d38a770c300f9'
        result[node.get('id')] = {'id': node.get('id'), 'title': title,
                                 'date_label': clean(meta[0].text_content()) if meta else 'Original article dates and sources are retained in full.',
                                 'summary': summary}
    order = json.loads((root / '_data/research_updates_publication_order.json').read_text())['records']
    identities = [record['id'] for record in order]
    assert len(identities) == len(set(identities)) and set(identities) == set(result), 'Record the publication order for every article'
    return [result[aid] for aid in identities]


def archive_path(number):
    return 'research-updates-archive' + (f'-{number}' if number > 1 else '') + '.html'


def cards(items):
    return '<ol class="updates-summaries">' + ''.join(
        f'<li data-update-summary="{e["id"]}"><h2><a href="{PAGE}#{e["id"]}">{escape(e["title"])}</a></h2>'
        f'<p class="meta">{escape(e["date_label"])}</p><p>{escape(e["summary"])}</p>'
        f'<a class="updates-read" href="{PAGE}#{e["id"]}">Read full article &amp; sources<span class="updates-sr-only">: {escape(e["title"])}</span></a></li>'
        for e in items) + '</ol>'


def generated(root=ROOT):
    raw = original((root / PAGE).read_text())
    items = entries(raw, root)
    recent = START + '<section id="updates-recent" class="city-design-ui">' \
        '<p>Read the six latest published research notes. Open an article for its full text, qualifications and sources.</p>' \
        '<nav class="updates-actions" aria-label="Browse research updates">' \
        '<a href="archive-tucson.html#archived-updates">Browse all research updates</a>' \
        '<a href="search.html">Search updates</a><a href="#current-research-status">Topic status</a>' \
        '<a href="#method">Methods &amp; corrections</a><a href="#follow-updates">Follow updates</a></nav>' \
        + cards(items[:LIMIT]) + '</section>' \
        '<nav id="updates-reading-tools" class="city-design-ui updates-actions" aria-label="Article tools">' \
        '<a href="research-updates.html">Latest six summaries</a><a href="archive-tucson.html#archived-updates">Browse all research updates</a>' \
        '<button type="button" id="updates-print" hidden>Print full article &amp; sources</button></nav>' + END
    main = re.search(r'(<main\b[^>]*>)(.*?)(</main>)', raw, flags=re.S)
    body = main[2].replace('</h1>', '</h1>' + recent, 1)
    page = raw[:main.start(2)] + SOURCE_START + body + SOURCE_END + raw[main.end(2):]
    versions = {ext: hashlib.sha256((root / f'assets/research-updates.{ext}').read_bytes()).hexdigest()[:12] for ext in ('css', 'js')}
    assets = ASSETS_START + f'<link rel="stylesheet" href="assets/research-updates.css?v={versions["css"]}">' \
        f'<script src="assets/research-updates.js?v={versions["js"]}" defer></script>' + ASSETS_END
    # The established reader contract keeps the shared city theme last.
    theme = '<link rel="stylesheet" href="assets/city-layout.css'
    assert theme in page
    # Keep the dated follow-up stylesheet between the journal and city styles.
    january = '<link rel="stylesheet" href="assets/january-questions.css">'
    marker = january + theme if january + theme in page else theme
    page = page.replace(marker, assets + marker, 1)
    output = {PAGE: page}
    # These six retired routes keep the exact shell of their original release.
    # New journal entries live in the consolidated archive, not on these redirects.
    for number in range(1, LEGACY_ARCHIVE_COUNT + 1):
        path = archive_path(number)
        output[path] = subprocess.check_output(
            ['git', 'show', '4614ccbbddcf3ac8cb085142b1ca60116f7c7842:' + path],
            cwd=ROOT, text=True)
    return output


def verify_inventory(root=ROOT):
    inventory = json.loads((root / '_data/research_updates_inventory.json').read_text())
    saved = inventory['original_html']
    assert hashlib.sha256(saved.encode()).hexdigest() == inventory['sha256']
    current = original((root / PAGE).read_text())
    approved_insert = '<p data-feed-exclude="true">Past scheduled session. Tucson Housing and Community Development scheduled a listening session on a potential Community Preference Policy for December 2, 2026, from 5:30 to 7:30 p.m. MST at Quincie Douglas Recreation Center, 1575 E. 36th St.</p><p data-feed-exclude="true"><a href="https://www.tucsonaz.gov/Departments/Housing-and-Community-Development/HCD-News/CITY-TO-HOLD-PUBLIC-FORUMS-ON-HOUSING-PREFERENCE-POLICY">City listening-session notice</a></p>'
    assert current.count(approved_insert) == 1, 'Expected exactly one approved listening-session insertion'
    historical = current.replace(approved_insert, '', 1)
    # Verify the approved dated addition before checking the original article
    # bytes, destinations, source links and publication history below.
    followup_id = 'pima-state-reservations-2026-11-19'
    original_article = next(entry['exact_html'] for entry in inventory['entries']
                            if entry['id'] == followup_id)
    pattern = r'<article id="' + re.escape(followup_id) + r'">.*?</article>'
    updated_article, = re.findall(pattern, historical, re.S)
    original_prefix = original_article.removesuffix('</article>')
    assert updated_article.startswith(original_prefix), 'Changed original Pima reservations article'
    followup = updated_article[len(original_prefix):-len('</article>')]
    assert hashlib.sha256(followup.encode()).hexdigest() == (
        '1cb559342c3b9da1361f4f9d2eed1e1155c90a2b93de64de66156f2e6b27dcee'
    ), 'Changed December 16 Pima reservations follow-up'
    historical = historical.replace(updated_article, original_article, 1)
    # Match the exact current notices before applying historical checks.
    # The original deadline addendum and all inventory assertions still
    # run below against the pinned pre-correction articles in release #166.
    initial = subprocess.check_output(
        ['git', 'show', '70288c8850be3019eff0006869d22d740aab5c81:' + PAGE], cwd=ROOT, text=True)
    notices = {
        'pchip-qa-2026-11-24': '7701c771eb0f5956d1bd2944caee60b3ff91378f3d5b6f610ad61f10679fc034',
        'pima-rural-csbg-faq-2026-12-02': '7554829c1a7177232762fedec74cd588be1662c86a05ac2145bfa6b3b6b96761',
    }
    for key, digest in notices.items():
        pattern = r'<article id="' + re.escape(key) + r'">.*?</article>'
        updated, = re.findall(pattern, historical, re.S)
        previous, = re.findall(pattern, initial, re.S)
        assert hashlib.sha256(updated.encode()).hexdigest() == digest, ('Unexpected notice change', key)
        historical = historical.replace(updated, previous, 1)
    # End current notices.
    deadline_note = '<p>December 4, 2026 is the last day for program questions about CDBG public services and ESG proposals. After that date, the City will answer technical questions about submitting an application, including formatting problems, at HCDGrants@tucsonaz.gov.</p><p>Deadline and submission instructions checked December 4, 2026. <a href="https://tucsonaz.gov/files/sharedassets/public/v/1/hcd/hub-sites/pchip/pchip-fy28/fy28_pchip_hcdgrants_qa_dec_1_26-1.pdf">December 1 applicant Q&amp;A</a> · <a href="https://www.tucsonaz.gov/files/sharedassets/public/v/2/hcd/hub-sites/pchip/pchip-fy28/fy28-cot-p-chip-cdbg-rfp.pdf#page=28">CDBG instructions, page 28</a> · <a href="https://www.tucsonaz.gov/files/sharedassets/public/v/1/hcd/hub-sites/pchip/pchip-fy28/fy28-cot-p-chip-esg-rfp.pdf#page=34">ESG instructions, page 34</a>.</p>'
    assert historical.count(deadline_note) == 1, 'Expected the dated CDBG and ESG clarification'
    historical = historical.replace(deadline_note, '', 1)
    corrections_link = '<a href="mailto:info@housingaccountabilityproject.org">info@housingaccountabilityproject.org</a>'
    assert historical.count(corrections_link) == 1, 'Expected the reviewed corrections address exactly once'
    historical = historical.replace(corrections_link,
        '<a href="mailto:hap.research.info@gmail.com">hap.research.info@gmail.com</a>', 1)
    reviewed_topics = {
        'El Portal and Applicant Policies': 'f98b2432e4747063871a9d64ebcc29117d94d51daad5343133b189498896cb2d',
        'Craycroft and Lee Street': '553a1db7acd1071c35ee645c7697ad697265e58ff96c7e7b242ecbfcc469e8b5',
    }
    for title, digest in reviewed_topics.items():
        pattern = r'<details><summary>' + re.escape(title) + r'</summary>.*?</details>'
        reviewed_topic, = re.findall(pattern, historical, re.DOTALL)
        historic_topic, = re.findall(pattern, saved, re.DOTALL)
        assert hashlib.sha256(reviewed_topic.encode()).hexdigest() == digest, ('Unexpected topic update', title)
        historical = historical.replace(reviewed_topic, historic_topic, 1)
    # Shell destinations are historical assertions; research entries below
    # continue to use the current journal's complete article bytes.
    for tag in ('header', 'footer'):
        pattern = r'<' + tag + r'\b[^>]*>.*?</' + tag + '>'
        old_shell, = re.findall(pattern, saved, re.S)
        current_shell, = re.findall(pattern, historical, re.S)
        historical = historical.replace(current_shell, old_shell, 1)
    # Verify the exact reviewed FY2025 addendum before reconstructing the
    # historical entry for the unchanged inventory checks below.
    outcomes_pattern = r'<article id="housing-outcomes-2026-11-05-1500">.*?</article>'
    outcomes, = re.findall(outcomes_pattern, historical, re.S)
    marker = '\n<p>December 26, 2026 update • The HUD HDX reports'
    assert outcomes.count(marker) == 1, 'Missing or duplicated reviewed outcomes addendum'
    prefix, tail = outcomes.split(marker)
    addendum = marker + tail.removesuffix('</article>')
    assert hashlib.sha256(addendum[1:].encode()).hexdigest() == (
        '11a34a87f30895c3995f33888c753a7fb72e485bdbb1ef1b49f3eb0190f378bf'
    ), 'Changed reviewed outcomes addendum'
    historical = historical.replace(outcomes, prefix + '</article>', 1)
    # Verify the exact reviewed One Stop grant-period addendum.
    payments_pattern = r'<article id="payments-projects-outcomes-2026-11-07">.*?</article>'
    payments, = re.findall(payments_pattern, historical, re.S)
    marker = '<p data-feed-exclude="true">December 26, 2026 update • The O'
    assert payments.count(marker) == 1, 'Missing or duplicated reviewed One Stop addendum'
    addendum = re.search(re.escape(marker) + r'.*?</p>', payments, re.S).group()
    assert hashlib.sha256(addendum.encode()).hexdigest() == (
        '55f0d3186bb9f5c0c7fc9c02d9887d12e9b6ed795ba7f7e65d1def10ec540cd0'
    ), 'Changed reviewed One Stop addendum'
    historical = historical.replace(payments, payments.replace(addendum, '', 1), 1)
    # Verify the exact reviewed Craycroft inspection addendum.
    craycroft_pattern = r'<section id="craycroft-towers-board-action-2026-11-18"[^>]*>.*?</section>'
    craycroft, = re.findall(craycroft_pattern, historical, re.S)
    marker = '<p>December 26, 2026 update • Tucson approved a development-plan revision'
    assert craycroft.count(marker) == 1, 'Missing or duplicated reviewed Craycroft addendum'
    addendum = re.search(re.escape(marker) + r'.*?</p>', craycroft, re.S).group()
    assert hashlib.sha256(addendum.encode()).hexdigest() == (
        '7b2c38b041c257d86c2a5f75b466c62709a6e10477b7d66a962a7fa0bd217948'
    ), 'Changed reviewed Craycroft addendum'
    historical = historical.replace(craycroft, craycroft.replace('\n' + addendum, '', 1), 1)
    doc = html.fromstring(historical)
    for entry in inventory['entries']:
        if entry['id'] == OPINION_ID:
            current, = doc.xpath('//*[@id=$id]', id=OPINION_ID)
            assert [child.tag for child in current][-4:] == ['p', 'p', 'p', 'p']
            meta, title, summary, link = list(current)[-4:]
            assert meta.get('class') == 'meta' and meta.text_content() == 'Related opinion · Arizona Daily Star · December 6, 2026'
            assert meta.xpath('./time/@datetime') == ['2026-12-06']
            assert title.text_content() == 'Tucson approved shelter funding. Now taxpayers deserve to see the results'
            assert summary.text_content() == ('HAP founder William Connell asks Tucson and Pima County to show what was paid under the Desert Cove agreement and what the shelter delivered, including how many people moved into permanent housing.')
            assert link.xpath('./a/@href') == [OPINION_URL]
            assert link.text_content() == 'Read William Connell’s guest opinion at the Arizona Daily Star'
            for child in (meta, title, summary, link):
                current.remove(child)
            assert html.tostring(current, encoding='unicode', with_tail=False) == entry['exact_html']
        else:
            assert historical.count(entry['exact_html']) == 1, ('Changed or duplicated full entry', entry['id'])
        assert hashlib.sha256(entry['exact_html'].encode()).hexdigest() == entry['sha256']
        node = doc.xpath('//*[@id=$id]', id=entry['id'])
        assert len(node) == 1, entry['id']
        assert node[0].xpath('.//a/@href') == entry['source_links'], entry['id']
        assert node[0].xpath('.//time/@datetime') == entry['dates'], entry['id']
    ids = Counter(doc.xpath('//@id'))
    assert all(ids[aid] == 1 for aid in inventory['destinations']), 'Missing/duplicated legacy destination'
    before = html.fromstring(saved)
    for aid in inventory['destinations']:
        # Compare the entire target subtree, not just the existence of its ID.
        old = before.xpath('//*[@id=$id]', id=aid)[0]
        new = doc.xpath('//*[@id=$id]', id=aid)[0]
        if aid != 'main':
            if aid == 'desert-cove-approvals-2026-11-19':
                # Check the complete reviewed successor before testing its predecessor.
                current = html.tostring(new, with_tail=False)
                previous = html.tostring(old, with_tail=False)
                assert hashlib.sha256(previous).hexdigest() == 'd0b2997ccfc1d24a2877ee9075d2b89d4cd0dbbe4874768ce074eb9a2f70d9b1'
                assert hashlib.sha256(current).hexdigest() == '4bfe1c5acc5f0727f0d8f1f884b33e87d45ebbb428b1a06e4ca702940014859e'
            else:
                assert html.tostring(old, with_tail=False) == html.tostring(new, with_tail=False), ('Changed legacy destination', aid)
    assert Counter(doc.xpath('//a/@href')) >= Counter(inventory['links']), 'Lost original destination'
    publication = json.loads((root / '_data/research_updates_publication_order.json').read_text())
    baseline_ids = [e['id'] for e in inventory['entries'] if e['tag'] == 'article'
                    or e['id'] in {'hud-oversight', 'craycroft-towers-board-action-2026-11-18'}]
    if (root / '.git').exists():
        # Prove the recorded sequence against first appearance on protected main.
        commits = subprocess.check_output(['git', 'log', '--first-parent', '--reverse', '--format=%H',
                                           inventory['base'], '--', PAGE], cwd=root, text=True).splitlines()
        first = {}
        for sequence, commit in enumerate(commits):
            prior = html.fromstring(subprocess.check_output(['git', 'show', commit+':'+PAGE], cwd=root))
            for aid in prior.xpath('//@id'):
                if aid in baseline_ids and aid not in first:
                    first[aid] = (sequence, commit)
        expected_order = sorted(baseline_ids, key=lambda aid: first[aid][0], reverse=True)
        actual = [record for record in publication['records'] if record['id'] in baseline_ids]
        assert [record['id'] for record in actual] == expected_order, 'Publication order differs from protected-main history'
        for record in actual:
            assert (record['publication_sequence'], record['first_main_commit']) == first[record['id']]
    # Preserve the historical feed pin; the additive Atom successor verifies
    # the one selected new entry before reconstructing these exact old bytes.
    historical_feed = atom_feed_legacy_bytes(root)
    assert hashlib.sha256(historical_feed).hexdigest() == publication['feed_sha256'], 'Historical feed bytes changed'
    ns = {'a': 'http://www.w3.org/2005/Atom'}
    feed = etree.fromstring(historical_feed)
    assert feed.xpath('//a:entry/a:link/@href', namespaces=ns) == publication['feed_destinations'], 'Feed destinations changed'
    for url in publication['feed_destinations']:
        parsed = urlsplit(url)
        destination = html.parse(str(root / parsed.path.lstrip('/')))
        assert len(destination.xpath('//*[@id=$id]', id=parsed.fragment)) == 1, ('Lost feed destination', url)
    print(f'PASS inventory: {len(inventory["entries"])} exact entries, {len(inventory["destinations"])} destinations, {len(inventory["links"])} links; {len(baseline_ids)} article/archive destinations; publication order, feed bytes and all feed destinations preserved.')


def verify_outputs(root=ROOT):
    expected = generated(root)
    assert {p.name for p in root.glob('research-updates-archive*.html')} == set(expected) - {PAGE}
    for path, content in expected.items():
        assert (root / path).read_text() == content, ('Regenerate Research Updates', path)
        doc = html.fromstring(content)
        if path == PAGE:
            assert len(doc.xpath('//*[@data-update-summary]')) == LIMIT
            continue
        assert not doc.xpath('//*[@data-update-summary]'), ('Duplicate archive content', path)
        assert doc.xpath('//meta[@http-equiv="refresh"]/@content') == ['0; url=' + ARCHIVE_TARGET]
        assert doc.xpath('//link[@rel="canonical"]/@href') == [ARCHIVE_CANONICAL]
        assert doc.xpath('//main//a/@href') == [ARCHIVE_TARGET]
    archive = html.parse(str(root / 'archive-tucson.html'))
    assert len(archive.xpath('//*[@id="archived-updates"]')) == 1
    archive_ids = archive.xpath('//*[@data-update-summary]/@data-update-summary')
    assert archive_ids == [e['id'] for e in entries((root / PAGE).read_text(), root)], 'Archive publication order'
    for aid in archive_ids:
        assert len(archive.xpath('//*[@data-update-summary=$id]//a[@href=$url]', id=aid, url=PAGE+'#'+aid)) == 1
    print(f'PASS deterministic generation: six front summaries; {len(archive_ids)} entries on one archive; six old routes redirect.')


def fixture_test():
    with TemporaryDirectory(prefix='hap-update-growth-') as temp:
        root = Path(temp)
        shutil.copytree(ROOT, root, dirs_exist_ok=True,
                        ignore=shutil.ignore_patterns('.git', 'node_modules', '_site'))
        source = root / PAGE
        original_six = entries(source.read_text(), root)[:LIMIT]
        displaced = original_six[-1]['id']
        fixture = json.loads((root / 'scripts/fixtures/research-update-new-article.json').read_text())
        publication_path = root / '_data/research_updates_publication_order.json'
        publication = json.loads(publication_path.read_text())
        publication['records'].insert(0, {'id': fixture['id'], 'first_main_commit': None, 'publication_sequence': 'fixture-newest'})
        publication_path.write_text(json.dumps(publication, indent=2)+'\n')
        raw = source.read_text().replace('<article id="pchip-qa-2026-11-24">',
                                        fixture['html'] + '<article id="pchip-qa-2026-11-24">', 1)
        source.write_text(raw)
        for path, content in generated(root).items():
            (root / path).write_text(content)
        subprocess.run([sys.executable, str(root / 'scripts/build-regional-editions.py')], cwd=root, check=True)
        verify_inventory(root)
        verify_outputs(root)
        front = html.parse(str(source)).xpath('//*[@data-update-summary]/@data-update-summary')
        assert len(front) == LIMIT and fixture['id'] in front and displaced not in front
        assert front[0] == fixture['id'], 'New publication sorts first despite its deliberately old source-check date'
        assert len(html.parse(str(source)).xpath('//*[@id=$id]', id=displaced)) == 1
        assert len(html.parse(str(root / 'archive-tucson.html')).xpath('//*[@data-update-summary=$id]//a[@href=$url]',
                   id=displaced, url=PAGE+'#'+displaced)) == 1
        subprocess.run([sys.executable, str(root / 'scripts/build-reader-data.py')], cwd=root, check=True)
        assert (root / 'feed.xml').read_bytes() == (ROOT / 'feed.xml').read_bytes(), 'Adding a fixture changed the feed'
        index = json.loads((root / 'assets/search-index.js').read_text().split('window.HAP_SEARCH_INDEX=', 1)[1].rstrip(';\n'))
        for aid in (displaced, fixture['id']):
            assert len([r for r in index['records'] if r['url'] == PAGE+'#'+aid]) == 1, ('Search reachability / uniqueness', aid)
        assert all('research-updates-archive' not in r['url'] for r in index['records'])
        print(f'PASS new-article fixture: front remains six; displaced {displaced} survives its old link, archive and search exactly once.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--fixture-test', action='store_true')
    args = parser.parse_args()
    if args.check:
        verify_inventory()
        verify_outputs()
    else:
        for path, content in generated().items():
            (ROOT / path).write_text(content)
        print('Built the six-summary journal and redirects for former archive routes.')
    if args.fixture_test:
        fixture_test()
