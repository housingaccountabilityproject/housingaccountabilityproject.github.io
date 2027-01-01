"""Exercise January's exact allowed changes and reject independent single-field mutations."""
import argparse
import json
from pathlib import Path
import re
import runpy
import sys
import tempfile

from lxml import html

from january_project_cards import BASE, ROOT, FOLLOWUPS, prior, project, successor

sys.path.insert(0, str(ROOT / 'scripts'))
release = runpy.run_path(str(ROOT / 'scripts/check-org-search.py'))
TRACKER = 'hud-coc-funding-court-tracker.html'
DOCKET = 'https://www.supremecourt.gov/docket/docketfiles/html/public/26a921.html'
NOTICE = 'https://www.hud.gov/sites/default/files/CPD/documents/CoC/CoC-FY26-2600-DC-0025-Modified-NOFO.pdf'
ARCHIVED = 'https://web.archive.org/web/20260804152120id_/' + NOTICE + '#page=91'
FLAG = ' <span class="meta">Archived HUD copy · HUD dates the amendment July 24, 2026. The PDF metadata shows a July 27 save. See §§ V.D.2–3, pp. 91–93.</span>'
GUIDE = ('For parcel search help, call the Maricopa County Assessor at '
         '<a href="tel:+16025063406">602-506-3406</a>. For City of Phoenix records, use the '
         '<a href="#city-records-directory">City records directory</a>.')
FILING = (
    '<li id="dec28-supreme-court-application" data-timeline-kind="action"><h3>December 28, 2026 | '
    'HUD asks the Supreme Court for a stay.</h3><p>HUD and the other applicants asked for a stay pending appeal. '
    'Justice Jackson requested a response by January 4, 2027, at noon Tucson time. '
    'The docket checked January 1 showed no ruling on the request. '
    'The application does not establish a local grant award or payment.</p>'
    f'<p class="small">Source: <a href="{DOCKET}">U.S. Supreme Court docket 26A921, December 28 entries</a></p></li>'
)
SUMMARY = (
    '<p>On December 28, 2026, HUD '
    f'<a href="{DOCKET}">asked the Supreme Court to stay the district court’s order pending appeal</a> (26A921). '
    'Justice Jackson requested a response by January 4, 2027 at 2 p.m. Eastern (noon in Tucson). '
    'As of January 1, the docket showed the request and response deadline, not a ruling on the request. '
    'Neither the filing nor the response deadline establishes local awards or payments.</p>'
)


def main_text(page):
    sections = re.findall(r'<main\b.*?</main>', page, re.S)
    assert len(sections) == 1
    return sections[0]


def expected_body(page):
    body = main_text(prior(page).decode())
    if page == 'library.html':
        old = 'Use the <a href="#city-records-directory">City records directory</a> for the official route.'
        assert body.count(old) == 1
        return body.replace(old, GUIDE)
    old = 'Latest record check · December 22, 2026</h2>'
    assert page == TRACKER and body.count(old) == 1
    body = body.replace(old, 'Latest record check · January 1, 2027</h2>\n' + SUMMARY)
    anchor = body.index('</ol>', body.index('<li id="dec21-first-circuit-order"'))
    body = body[:anchor] + FILING + '\n' + body[anchor:]
    body, count = re.subn(f'<a href="{re.escape(NOTICE)}">[^<]+</a>', lambda m: m[0].replace(NOTICE, ARCHIVED) + FLAG, body)
    assert count == 2
    return body


def rejects(tag, operation):
    try:
        operation()
    except AssertionError:
        print('REJECT', tag)
    else:
        raise AssertionError(f'Mutation survived: {tag}')


def verify_body(page, actual, expected):
    assert main_text(actual) == expected, ('Unexpected main content change', page)


def verify_sections(output):
    edits = {
        'library.html': [('602-506-3406', '602-506-3407'), ('+16025063406', '+16025063407'),
                         ('Parcel search remains unverified.', 'Parcel search verified.'),
                         ('RES22411 becomes 22411', 'RES22411 becomes 22412')],
        TRACKER: [('showed no ruling', 'showed a ruling'), ('noon Tucson time', '1 p.m. Tucson time'),
                  (DOCKET, DOCKET.replace('921', '922')), (FLAG, ''), (NOTICE, '/'), (ARCHIVED, NOTICE),
                  ('20260804152120id_', '20260727000000id_'), ('#page=91', '#page=90'), (FILING, FILING * 2),
                  ('December 21, 2026 | First Circuit', 'December 22, 2026 | First Circuit')],
    }
    for page, mutations in edits.items():
        expected = expected_body(page)
        actual = (output / page).read_text()
        verify_body(page, actual, expected)
        for before, after in mutations:
            assert before in main_text(actual)
            rejects(page + ' ' + before[:35], lambda: verify_body(page, actual.replace(before, after, 1), expected))


def verify_release(output):
    assert release['JANUARY_BASE'] == BASE
    old_urls = release['locs'](prior('sitemap.xml'))
    rows = [{'canonical': url} for url in old_urls] + [{'canonical': release['ORIGIN'] + '/search.html'}]
    old_config = prior('_config.yml')
    check = release['january_inventory']
    assert len(check(ROOT, output, rows, old_config)) == 2
    with tempfile.TemporaryDirectory() as tmp:
        dest = Path(tmp)
        for name in ['sitemap.xml', *release['JANUARY_ROUTES']]:
            (dest / name).write_bytes((output / name).read_bytes())
        def verify():
            check(ROOT, dest, rows, old_config)
        verify()
        file = dest / 'sitemap.xml'
        body = file.read_text()
        for name in ('point-in-time.html', 'december-evidence.html', 'tucson.html'):
            assert name in body
            file.write_text(body.replace(name, 'phoenix.html', 1))
            rejects(f'sitemap duplicate replacing {name}', verify)
        file.write_text(body)
        item = dest / 'point-in-time.html'
        data = item.read_bytes()
        item.write_bytes(data + b' ')
        rejects('PIT output drift', verify)
        item.write_bytes(data)
        for name in release['JANUARY_EXCLUSIONS']:
            leak = dest / name
            leak.parent.mkdir(exist_ok=True)
            leak.write_bytes(b'unexpected')
            rejects(name + ' exposed', verify)
            leak.unlink()


def verify_projects(output):
    questions = json.loads((ROOT / '_data/january-questions.json').read_text())
    checked = 0
    for path in ('housing-projects.html', 'phoenix/projects.html'):
        old = html.fromstring(prior(path))
        current = html.parse(str(output / path))
        for node in old.xpath('//*[@data-catalog-entry or @data-connection-entry]'):
            key = node.get('id')
            active, = current.xpath('//*[@id=$id]', id=key)
            successor(node, questions)
            def validate():
                assert project(active, path) == project(node, path), key
                assert [a.get('data-followup-for') for a in active.xpath('./aside[@class="january-followup"]')] == (
                    [key] if key in FOLLOWUPS else [])
            validate()
            checked += 1
            if key == 'project-pub-003':
                link, = active.xpath('.//a[contains(@href, "web.archive.org/web/20250823181846/")]')
                url = link.get('href')
                link.set('href', url.replace('20250823181846', '20260818181846'))
                rejects('Milagro wrong capture', validate)
                link.set('href', url)
            if key in FOLLOWUPS:
                link = active.xpath('./aside/details/a')[0]
                url = link.get('href')
                link.set('href', url + '-wrong')
                rejects(key + ' evidence URL', validate)
                link.set('href', url)
                label = active.xpath('./aside/details/summary')[0]
                label.text = label.text.replace('January 1, 2027', 'January 2, 2027')
                rejects(key + ' date', validate)
            if key == 'project-salvation-army-shelter':
                assert 'data-project-stages' not in active.attrib
                for stage in ('', 'occupied'):
                    active.set('data-project-stages', stage)
                    rejects(key + ' invented stage ' + repr(stage), validate)
            if key == 'project-alta-vista-ranch':
                link = active.xpath('.//a[@href="records.html#question-overview-03"]')[0]
                link.text = 'What was actually paid?'
                rejects(key + ' stale record label', validate)
    assert checked == 40


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    built = parser.parse_args().output.resolve()
    verify_sections(built)
    verify_release(built)
    verify_projects(built)
    print('PASS January tracker and library, release inventory, 40 project cards and negative controls.')
