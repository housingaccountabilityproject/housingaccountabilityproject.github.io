"""Check the January addenda independently of the renderer and keep the R5 fixture intact."""
from html import escape
import json
from pathlib import Path
import subprocess
from urllib.parse import urljoin

from lxml import html

ROOT = Path(__file__).resolve().parents[2]
BASE = 'b0971b92af96830dba3160354674e3f6f48ef363'
ORIGIN = 'https://housingaccountabilityproject.org/'
FOLLOWUPS = {
    'project-pub-001': (9,), 'project-pub-002': (9, 15), 'project-pub-005': (38,),
    'project-bell': (31, 32, 33, 34, 36, 37), 'project-moreland': (26, 27),
    'project-pueblo': (26,), 'project-la-victoria-commons': (24,), 'project-phoenix-manor': (25,),
}
# Project record labels change in place. Their record URLs must not become question URLs.
LABELS = {
    24: ('overview-01', 'Which La Victoria Commons apartments are counted by more than one funder?'),
    25: ('overview-02', 'When does affordability protection end at Phoenix Manor?'),
    26: ('overview-03', 'Which housing expenses did Phoenix and Maricopa County report?'),
    27: ('overview-04', 'Which Moreland figures cover one phase and which cover both?'),
    31: ('bell-01', 'Do City and State HOME funds cover the same apartments at 25th @ Bell?'),
    32: ('bell-02', 'When do affordability restrictions at 25th @ Bell expire?'),
    33: ('bell-03', 'What records would verify current ownership at 25th @ Bell?'),
    34: ('bell-04', 'Why do the City’s reports give different affordability terms for 25th @ Bell?'),
    36: ('bell-05', 'How much was actually paid for 25th @ Bell?'),
    37: ('bell-06', 'How many apartments at 25th @ Bell are occupied now?'),
}
EVIDENCE = {
    9: 'partial inspection passes on December 31, 2026', 15: 'December 18, 2026',
    24: 'Two financing portions of 52 each', 25: '450 existing apartments',
    26: '$3,188,970.57', 27: '105 apartments in Moreland II', 31: 'same 53-unit development',
    32: 'authorization describes a term of at least 20 years', 33: 'November 2021 dedication records identify file FN 210078', 34: '2023 Council record',
    36: '$1,082,181.40 in State HOME funding', 37: '29 apartments in Building 1 and 24 in Building 2', 38: 'TC-CFO-1126-00224',
}


def prior(name):
    return subprocess.check_output(['git', 'show', BASE + ':' + name], cwd=ROOT)


def text(node):
    return ' '.join(' '.join(node.itertext()).split())


def project(node, path):
    def items(xpath):
        return [text(n) for n in node.xpath(xpath)]
    return {
        'title': text(node.xpath('./h2|./h3')[0]), 'group': node.get('data-group'),
        'stages': node.get('data-project-stages'), 'fields': items('.//*[@class="city-project-facts"]/div/*'),
        'paragraphs': items('.//p[not(@class="search-why")]'), 'summaries': items('.//summary'),
        'links': [[text(a), urljoin(ORIGIN + path, a.get('href'))] for a in node.xpath('.//a')],
        'other': items('.//details//h3|.//details//strong|.//details//span'),
    }


def successor(node, questions):
    key = node.get('id')
    for suffix, title in LABELS.values():
        for link in node.xpath('.//a[@href=$href]', href='records.html#question-' + suffix):
            assert not len(link)
            link.text = title
    if key == 'project-pub-003':
        original = ('https://www.tucsonaz.gov/Departments/Housing-and-Community-Development/HCD-News/'
                    'City-of-Tucson-Receives-State-Award-for-Adaptive-Reuse-of-Old-Motel-for-Affordable-Housing')
        notice, = node.xpath('.//a[@href=$url]', url=original)
        notice.set('href', 'https://web.archive.org/web/20250823181846/' + original)
        notice.tail = ' '
        notice.addnext(html.fragment_fromstring('<span class="meta">Archived City article · August 15, 2025.</span>'))
    if key not in FOLLOWUPS:
        return
    note = html.Element('aside', {'class': 'january-followup', 'data-followup-for': key, 'data-feed-exclude': 'true'})
    for number in FOLLOWUPS[key]:
        ident = f'Q-{number:03d}'
        row = questions[ident]
        if number in LABELS:
            suffix, title = LABELS[number]
            assert row['title'] == title, ident
            href = 'questions.html#need-question-' + suffix
            path = 'phoenix/' + href
        else:
            path = href = 'questions-records.html#' + ident.lower()
        assert (row['id'], row['date'], row['path'], row['gapLabel']) == (ident, 'January 1, 2027', path, 'Still open')
        answer = ' '.join(row['paragraphs'])
        assert EVIDENCE[number] in answer and row['gap'], ident
        if number == 37:
            assert 'The certificates do not show how many households moved in.' in answer
        detail = html.Element('details')
        detail.append(html.fragment_fromstring(f'<summary>Follow-up · January 1, 2027 · {ident} · {escape(row["title"])}</summary>'))
        detail.append(html.fragment_fromstring(f'<p>{escape(answer)}</p>'))
        if number in (37, 38):
            paragraph, = [s for s in row['context'] if s.startswith('<p>')]
            if number == 37:
                assert paragraph == (
                    '<p>The certificates match the two buildings by street address, permit and work description. '
                    'A separate project label on both forms remains unexplained. '
                    'A dated occupancy report would show how many apartments had residents.</p>')
                assert row['years'] == [2025] and 'December 15, 2026' not in str(row)
            else:
                assert 'TC-CFO-1026-00207' in paragraph
            detail.append(html.fragment_fromstring(paragraph))
        detail.append(html.fragment_fromstring(f'<p><strong>Still open</strong> · {escape(row["gap"])}</p>'))
        detail.append(html.fragment_fromstring(f'<a href="{href}">Evidence and source notes</a>'))
        note.append(detail)
    node.xpath('./details')[0].addprevious(note)


def specs():
    fixture = Path(__file__).with_name('project-cards-r5.json')
    assert fixture.read_bytes() == prior(fixture.relative_to(ROOT).as_posix()), 'Historical R5 fixture changed'
    expected = json.loads(fixture.read_text())
    questions = json.loads((ROOT / '_data/january-questions.json').read_text())
    seen = set()
    for path, spec in expected.items():
        doc = html.fromstring(prior(path))
        cases = spec['cards'] | spec.get('additional_cases', {})
        for key in spec['order']:
            node, = doc.xpath('//*[@id=$id]', id=key)
            before = project(node, path)
            if key in cases:
                assert cases[key] == before, ('R5 card differs from #219', key)
            successor(node, questions)
            after = project(node, path)
            if before != after:
                # The browser merges additional_cases last. Keep each selected case
                # in its original group so a dated fixture cannot shadow the new URL.
                extra = spec.get('additional_cases', {})
                assert key not in extra or key not in spec['cards']
                target = extra if key in extra else spec['cards']
                target[key] = after
                assert (spec['cards'] | extra)[key] == after
                seen.add(key)
    assert seen == FOLLOWUPS.keys() | {
        'project-pub-003',
        'project-alta-vista-ranch', 'project-centerline-on-glendale', 'project-cross-winds-three-star-pointe',
        'project-garfield-ii', 'project-la-esperanza-terrace', 'project-falcon-park',
        'project-salvation-army-shelter', 'project-solana-villas', 'project-suncrest-vista', 'project-the-cascalote',
    }
    return expected


if __name__ == '__main__':
    print(json.dumps(specs()))
