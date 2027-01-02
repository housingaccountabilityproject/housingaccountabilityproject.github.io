"""Present the complete, pinned evidence archive after the final evidence build."""
from collections import Counter
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re
import subprocess
from lxml import html
import library_guide
import post215_evidence
import reader_wording
import search_display
from approved_library_filters import BATCHES, expected_search_url

ROOT = Path(__file__).resolve().parents[1]
BASE = '1e023bf4940f36a74771ff0ad00d4b731da0b1ef'
PLAN = '9dbe2545e7aa13068c7b47f122a9d1bfe0665a5d8281effe445a834d6ef086da'
SECTIONS = (
    ('archive', 171), ('dec29-evidence', 52), ('dec29-additional-sources', 48),
    ('dec30-evidence', 41), ('dec30-housing-evidence', 50),
)


def batch_keys(page, rows):
    """One Search key per archived identity. Notes never establish membership."""
    doc = html.fromstring(page)
    notes = {x['fragment'] for x in post215_evidence.approved()['changes'] if x['before']}
    assert len(notes) == 26
    by_id = {}
    for row in rows:
        by_id.setdefault(row['id'], []).append(row['key'])
    groups = []
    for anchor, size in SECTIONS:
        container, = doc.xpath('//*[@id=$anchor]', anchor=anchor)
        ids = (container.xpath('./article/@id | ./section[@id="tucson" or @id="phoenix" or @id="shared"]//article/@id')
               if anchor == 'archive' else container.xpath('.//article/@id'))
        keys = []
        for identity in ids:
            if identity in notes:
                assert anchor == 'dec30-housing-evidence'
                continue
            key, = by_id[identity]
            keys.append(key)
        assert len(keys) == size
        groups.append(keys)
    assert len(set(sum(groups, []))) == 362
    assert Counter(doc.xpath('//article/@id')) == Counter(set(doc.xpath('//article/@id')))
    assert len(doc.xpath('//article')) == 388 and notes <= set(doc.xpath('//article/@id'))
    return dict(zip(BATCHES, (groups[0], groups[1]+groups[2], groups[3]+groups[4])))


def plain(value):
    return ' '.join(value.split())


def concise(source):
    # Triples specify first paragraph, exclusive end and offset into the pinned
    # Search field. Treat intervening qualifications and source lists as barriers.
    raw = (ROOT / '_data/december-paragraphs.json').read_bytes()
    assert sha256(raw).hexdigest() == PLAN
    plan = json.loads(raw)
    changes = {(x['key'], x['field']): x for x in reader_wording.approved()['recordFields']}
    newer = {x['key']: x for x in post215_evidence.approved()['changes'] if x['before']}
    touched = Counter()

    def render(match):
        block = match[0]
        identity = html.fromstring(block).get('id')
        if identity not in plan:
            return block
        fields = plan.pop(identity)
        key = fields.pop('key')
        qualifications = fields.pop('qualifications', [])
        paragraphs = list(re.finditer(r'<p\b[^>]*>.*?</p>', block, re.S))
        edits = []
        for field, groups in fields.items():
            change = changes[key, field]
            after = change['after']
            original = []
            stops = [n for _, _, n in groups[1:]] + [len(after)]
            for (start, end, offset), stop in zip(groups, stops):
                parts = paragraphs[start:end]
                left, right = parts[0].start(), parts[-1].end()
                assert ''.join(p[0] for p in parts) == block[left:right]
                label = '<strong>Evidence limits:</strong> '
                marked = parts[0][0].startswith('<p>' + label)
                for p in parts:
                    node = html.fromstring(p[0])
                    assert node.tag == 'p' and not node.attrib
                    assert not len(node) or (marked and len(node) == 1 and node[0].tag == 'strong')
                    original.append(node.text_content().removeprefix('Evidence limits: '))
                portion = after[offset:stop]
                for name, short, precise in qualifications:
                    if name == field and short in portion:
                        assert portion.count(short) == 1
                        portion = portion.replace(short, precise)
                        touched['qualified'] += 1
                text = [escape(s.strip()) for s in portion.splitlines() if s.strip()]
                assert text and (not marked or field == 'limit')
                if marked:
                    text[0] = label + text[0]
                edits.append((left, right, ''.join('<p>' + line + '</p>' for line in text)))
            assert plain(' '.join(original)) == plain(change['before']), (identity, field)
            touched['fields'] += 1
            if key in newer:
                update = newer[key]
                assert after == update['before'][field]
                new = update['after'][field]
                assert new.startswith(after)
                if new != after:
                    note = html.fromstring(source).get_element_by_id(update['fragment'])
                    assert plain(new[len(after):]) in plain(' '.join(note.itertext()))
                    touched['updated'] += 1
        previous = len(block)
        for left, right, replacement in sorted(edits, reverse=True):
            assert right <= previous
            block = block[:left] + replacement + block[right:]
            previous = left
        return block

    result = re.sub(r'<article\b.*?</article>', render, source, flags=re.S)
    assert not plan and touched == {'fields': 223, 'updated': 21, 'qualified': 35}
    return result


def guide():
    links = ''.join(
        f'<a data-filter="{key}" href="{expected_search_url(key)}"><strong>{label}</strong>'
        f'<span>{count} records in Search →</span></a>'
        for key, label, count in zip((*BATCHES, 'december'), ('Original archive','December 29','December 30','All December'), (171,100,91,362)))
    topics = library_guide.GUIDE.split('<div class="hap-columns">', 1)[1].split('<p class="hap-tip">')[0]
    return f'''<div class="hap-guide">
<p class="hap-kicker"><a href="library.html">Research Library</a> / December 2026</p>
<h1>Funding decisions, service reports and policy records</h1>
<h2>Browse the December collection</h2>
<p>Choose a collection to open its records in Search. These dates describe the archive.
Check each record for the reporting period, payment or service dates and evidence limits.</p>
<nav class="batch-links" aria-label="December collections">{links}</nav>
<p class="hap-tip">December 29 combines 52 and 48 records. December 30 combines 41 and 50.
The 26 evidence notes update existing records.</p>
<p class="evidence-tools"><a href="#archive">Read all evidence and citations</a>
<a href="data/december-funding-export.csv" download>Download 53 funding decisions (CSV)</a>
<button class="print-control" type="button" hidden>Print full archive</button></p>
<details class="topic-guide"><summary>Search by program or place</summary><div class="hap-columns">{topics}</details>
</div>'''


def present(original):
    assert sha256(original.encode()).hexdigest() == post215_evidence.approved()['archiveAfter']
    page = search_display.archive(concise(original))
    start = page.index('<div class="hap-guide">')
    intro = page.index('<div class="intro">', start)
    page = page[:start] + guide() + (
        '<details id="archive"><summary>Full evidence · 362 records and 26 notes</summary>'
        '<nav class="jumps" aria-label="Evidence sections">'
        '<a href="#tucson">Original regional records</a><a href="#maricopa-caper-py2025">Comparisons</a>'
        '<a href="#dec29-evidence">December 29</a><a href="#dec30-evidence">December 30</a>'
        '<a href="#dec30-housing-evidence">Housing evidence and notes</a></nav>') + page[intro:]
    page = page.replace('<p>Evidence checked through ', '<p>Initial review cutoff for the original release only. Evidence checked through ', 1)
    page = re.sub(r'<button class="print-control" onclick="window.print\(\)".*?</button>', '', page, count=1)
    boundary = '</details><section id="dec29-evidence"'
    assert page.count(boundary) == 1
    page = page.replace(boundary, '<section id="dec29-evidence"').replace('</main>', '</details></main>')
    page = page.replace('assets/archive-navigation.js?v=94e99e71b655', library_guide.asset('assets/archive-navigation.js'))
    return page.replace('</head>', '<link rel="stylesheet" href="' + library_guide.asset('assets/reader-paths.css') + '"></head>')


def predecessor(page):
    """Require the full reviewed forward transform before returning historical bytes."""
    source = subprocess.check_output(['git', 'show', BASE + ':december-evidence.html'], cwd=ROOT).decode()
    from january_questions import archive_notes
    from january_regions import december
    expected = archive_notes(ROOT, december(present(source),ROOT))
    marker = '<span>Across both regions</span>'
    assert expected.count(marker) == 1
    addition = '<a href="reports/2026-year-end.html">HAP 2026 Year-End Report</a>'
    from site_menu import motto_versions
    assert motto_versions(expected.replace(marker, marker + addition).encode()) == page.encode(), 'Unexpected evidence, presentation, citation or anchor change'
    return source
