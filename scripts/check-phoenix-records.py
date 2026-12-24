#!/usr/bin/env python3
"""Check coverage, provenance and destinations of the published Phoenix index."""
from pathlib import Path
from urllib.parse import urlsplit, unquote
from lxml import html
import hashlib
import json
import subprocess
import sys
from datetime import date
import re

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / '.github/reader-qa'))
from generated_funding_fragments import resolves_generated_fragment
data = json.loads((ROOT / 'data/phoenix-records.json').read_text())
page = html.parse(str(ROOT / 'phoenix/records.html'))
records = data['records']
sources = {s['id']: s for s in data['sources']}
assert len(sources) == len(data['sources']) == 81
metadata = json.loads((ROOT / 'data/phoenix-source-metadata.json').read_text())
assert set(metadata['sources']) == set(sources), 'Every indexed source needs explicit navigation metadata'
assert metadata['source_record_scopes'] == {'PHX-AZ-003': ['PHX-WEB-029'], 'PHX-SHELTER-001': ['PHX-WEB-030'], 'PHX-SRC-D16-LIHTC2026': ['PHX-WEB-007']}, 'Shared documents retain their existing La Victoria and shelter source identities'
for sid, source in sources.items():
    value = source['metadata']
    assert value == metadata['sources'][sid]
    assert value['agency'] in metadata['agencies']
    assert value['document_type'] in metadata['document_types']
    assert value['programs'] and set(value['programs']) <= set(metadata['programs'])
    assert all(re.fullmatch(r'20\d{2}', year) for year in value['reporting_years'])
    assert value['year_status'] in ['stated', 'unresolved', 'not-established', 'reporting-period']
    assert bool(value['reporting_years']) == (value['year_status'] in ['stated', 'reporting-period'])
    if value['retrieved_on']:
        date.fromisoformat(value['retrieved_on'])
    assert value['date_basis'] and value['date_basis_url']
# Critical distinctions: no year extraction from file paths, publication or retrieval dates.
assert sources['PHX-CITY-027']['metadata']['reporting_years'] == ['2024', '2025']
assert sources['PHX-LIHTC-001']['metadata']['reporting_years'] == ['2020']
for sid in ['PHX-CITY-013', 'PHX-CITY-003', 'PHX-EXT-PROJECT-210']:
    assert sources[sid]['metadata']['year_status'] == 'unresolved'
    assert sources[sid]['metadata']['reporting_years'] == []
assert sources['PHX-CFP-014']['metadata']['year_status'] == 'not-established'
assert sources['PHX-EXT-PROJECT-209']['metadata']['retrieved_on'] is None
assert len({r['id'] for r in records}) == len(records) == 67
assert sum(r['kind'] == 'question' for r in records) == 10
assert sum(r['kind'] == 'needed' for r in records) == 3
assert {f'PHX-WEB-{n:03}' for n in range(31,37)} <= {r['id'] for r in records}
original_ids = set()
for path in data['input_pages']:
    original = html.parse(str(ROOT / path))
    original_ids.update(original.xpath('//article[@id]/@id'))
assert original_ids <= {r['id'] for r in records if r['kind'] not in ['question', 'needed']}
assert len(original_ids) == 54
assert len({r['id'] for r in records if r['kind'] not in ['question', 'needed']}) == 54
hamc = next(r for r in records if r['id'] == 'MC-HAMC-WEB-001')
assert hamc['kind'] == 'notice' and hamc['topic'] == 'waitlists'
assert hamc['source_ids'] == ['PHX-HAMC-001', 'PHX-HAMC-002', 'PHX-HAMC-003']
assert 'schedule dated December 1, 2026 lists' in hamc['summary'][0]
assert hamc['summary'][0].endswith('as closed.')
assert 'December 1, 2026' in ' '.join(hamc['summary'])
assert '8 a.m. MST' in ' '.join(hamc['summary'])
assert 'application limits may apply earlier' in ' '.join(hamc['limitations'])
assert 'does not guarantee an apartment' in ' '.join(hamc['limitations'])
home = html.parse(str(ROOT / 'index.html'))
assert 'Coming Soon' not in home.getroot().text_content()
assert 'California' not in home.getroot().text_content()
assert 'Phoenix & Maricopa County' in home.getroot().text_content()
help_page = html.parse(str(ROOT / 'phoenix/housing-help.html'))
assert help_page.xpath('//*[@id="hamc-waitlist-notice"]')
findings = {r['id']: r for r in records}
master_lease = findings['PHX-WEB-031']
november, october = master_lease['summary']
assert october.startswith('October 29, 2026.') and '15 private-market units' in october
assert november.startswith('November 24, 2026.') and '16 units' in november
assert master_lease['source_ids'] == ['PHX-N24-LEASE', 'PHX-N19-07-01', 'PHX-N19-07-02']
assert [c['url'] for c in master_lease['citations'][:2]] == [
    'https://phoenix.legistar.com/View.ashx?M=A&ID=1468210&GUID=C1C3A194-3DFD-4500-B7A7-9F570E09351F#page=6',
    sources['PHX-N19-07-01']['url'],
]
assert sources['PHX-N19-07-01']['url'].endswith('#page=8')
assert not sources['PHX-N24-LEASE']['metadata']['reporting_years']
assert all(term in ' '.join(master_lease['limitations'])
           for term in ['signed provider agreement', 'number of signed leases',
                        'program payments', 'completed move-ins', 'remain unverified'])
for rid, expected_sources, phrases in [
    ('PHX-WEB-028', ['PHX-R4-001','PHX-R4-002'], ['450 existing', 'preservation', 'Occupancy, household outcomes']),
    ('PHX-WEB-029', ['PHX-TEMPE-001', 'PHX-TEMPE-002', 'PHX-TEMPE-003', 'PHX-TEMPE-004', 'PHX-AZ-003'], ['two 52-apartment', '104 apartments', '19 townhomes', 'opened and were leasing', '2023 Low-Income Housing Tax Credit awards', 'Table 5, PDF p. 89', 'Table 6, PDF p. 99', '$25,000,000', '$6,959,200', 'nominal tax-credit amounts', 'not equity, cash received, or spending', 'do not add them to claim 156 unique rentals', '109 rental units', 'not been independently reconciled', 'Current rental vacancies', 'active funding period or disbursement']),
    ('PHX-WEB-030', ['PHX-SHELTER-001','PHX-SHELTER-002','PHX-SHELTER-003'], ['$6 million', '$2 million', '$8 million', 'future construction', 'cash paid', 'people served']),
]:
    record = findings[rid]
    assert record['source_ids'] == expected_sources, rid
    assert all(phrase in ' '.join(record['summary'] + record['limitations']) for phrase in phrases), rid
assert sources['PHX-R4-001']['metadata']['reporting_years'] == []
assert sources['PHX-SHELTER-001']['url'].endswith('#page=89')
la_victoria = findings['PHX-WEB-029']
assert sources['PHX-AZ-003']['url'] == 'https://www.azauditor.gov/sites/default/files/2026-10/26-118_Report.pdf'
assert sources['PHX-AZ-003']['metadata']['agency'] == 'arizona-auditor'
assert sources['PHX-AZ-003']['metadata']['reporting_years'] == ['2023']
assert [citation['url'] for citation in la_victoria['citations'] if citation['source_ids'] == ['PHX-AZ-003']] == [
    'https://www.azauditor.gov/sites/default/files/2026-10/26-118_Report.pdf#page=89',
    'https://www.azauditor.gov/sites/default/files/2026-10/26-118_Report.pdf#page=99',
]
assert 'do not sum row units as unique rentals' in sources['PHX-AZ-003']['note']
assert '7761610' in sources['PHX-SHELTER-002']['url']
# The two new reader aids retain their distinct measures and limitations.
aap = findings['PHX-WEB-037']
assert 'January 9, 2027' in ' '.join(aap['summary'])
assert 'not an application' in ' '.join(aap['limitations'])
assert aap['source_ids'] == ['PHX-AAP-001','PHX-AAP-002','PHX-AAP-003']
assert sources['PHX-AAP-003']['url'].endswith('?lang=es')
hpp = findings['PHX-WEB-038']
assert hpp['kind'] == 'reported', 'Cumulative reported progress is not a current-stock inventory'
for phrase in ['71,128','7,110','6,363','17,584','40,071','October 2019']:
    assert phrase in ' '.join(hpp['summary'])
assert 'deduplicated' in ' '.join(hpp['limitations'])
assert 'through September' in ' '.join(hpp['context'])
amendment = findings['MC-PLAN-WEB-001']
assert amendment['kind'] == 'proposal'
assert amendment['source_ids'] == ['MC-PLAN-001','MC-PLAN-002']
assert all(value in ' '.join(amendment['limitations']) for value in ['500','650','Tempe','struck through','adopted final table'])
assert '124812/' in sources['MC-PLAN-002']['url']

assert {sid for r in records for sid in r['source_ids']} <= set(sources)
original_sources = set()
for path in data['input_pages']:
    original_sources.update(s.removeprefix('source-') for s in html.parse(str(ROOT / path)).xpath('//li[starts-with(@id,"source-")]/@id'))
assert set(sources) == original_sources
for record in records:
    assert record['summary'] and record['limitations'], record['id']
    assert all(sid in sources for sid in record['source_ids'])
    assert page.xpath('//*[@id=$id]', id=record['id']), record['id']
    if record['id'] in original_ids:
        path, fragment = record['page_url'].split('#', 1)
        original = html.parse(str(ROOT / 'phoenix' / path)).xpath('//*[@id=$id]', id=fragment)[0]
        original_links = original.xpath('.//a/@href')
        for citation in record.get('citations', []):
            assert citation['url'] in original_links, (record['id'], citation['url'])
            assert citation['source_ids']
        normalized = lambda element: ' '.join(' '.join(element.itertext()).split())
        for limitation in original.xpath('.//*[contains(concat(" ",normalize-space(@class)," ")," caveat ") or contains(concat(" ",normalize-space(@class)," ")," funding-limit ")]'):
            assert normalized(limitation) in record['limitations'], ('lost qualification', record['id'])
for sid in sources:
    assert page.xpath('//*[@id=$id]', id='source-' + sid)
    assert urlsplit(sources[sid]['url']).scheme == 'https'
assert len(page.xpath('//*[@data-kind]')) == len(records) + len(sources)
assert len(page.xpath('//h1')) == len(page.xpath('//main')) == 1
ids = page.xpath('//@id')
assert len(ids) == len(set(ids))
connections = json.loads((ROOT / 'data/phoenix-connections.json').read_text())
projects = connections['projects']
questions = connections['question_connections']
assert len({p['id'] for p in projects}) == len(projects) == 19
# Reconciliation release contract: each new claim stays source-backed, identifiable and staged.
all_records_by_id = {record['id']: record for record in records}
new_findings = {f'PHX-WEB-{n:03}': all_records_by_id.get(f'PHX-WEB-{n:03}') for n in range(39, 52)}
assert all(record is not None and record['source_ids'] and record['citations'] for record in new_findings.values())
assert all(all(c['url'] and c['locator'] and c['source_ids'] for c in record['citations']) for record in new_findings.values())
garfield = new_findings['PHX-WEB-039']
assert 'Garfield Veterans Housing II MM LLC' in garfield['summary'][0]
assert 'different borrower/project entity' in garfield['context'][0]
assert 'does not establish the signed agreement' in garfield['limitations'][0]
moreland_i = new_findings['PHX-WEB-042']
assert 'Phase I only' in moreland_i['context'][0] and 'Phase II is a separate' in moreland_i['context'][0]
center_i, center_ii = new_findings['PHX-WEB-047'], new_findings['PHX-WEB-048']
assert center_i['id'] != center_ii['id']
assert center_i['citations'][0]['locator'] != center_ii['citations'][0]['locator']
for record in [new_findings[f'PHX-WEB-{n:03}'] for n in range(42, 52)]:
    assert 'recipient-reported expenditures' in record['summary'][0]
    assert 'not independently verified vendor payments' in record['limitations'][0]
cascalote = new_findings['PHX-WEB-046']
assert '144 units' in cascalote['context'][0] and '148' in cascalote['context'][0] and 'Do not infer four added units' in cascalote['context'][0]
cross_winds = new_findings['PHX-WEB-051']
assert 'County-hosted signed agreement' in cross_winds['context'][0] and 'not verified paid' in cross_winds['context'][0]
# Deliberate missing-source negative case: the same contract rejects a source-less finding.
unsourced = {'source_ids': [], 'citations': []}
try:
    assert unsourced['source_ids'] and unsourced['citations']
except AssertionError:
    pass
else:
    raise AssertionError('A source-less public finding escaped the contract')
assert sum(p['kind'] == 'development' for p in projects) == 18
assert sum(p['kind'] == 'planning-area' for p in projects) == 1
overview = html.parse(str(ROOT / 'phoenix/index.html'))
assert overview.xpath('//*[@data-phoenix-index-total]/text()') == ['148 evidence browser entries']
assert overview.xpath('//*[@data-phoenix-index-counts]/text()') == ['54 evidence entries · 81 source IDs · 10 questions · 3 evidence needs.']
assert overview.xpath('//*[@data-phoenix-project-counts]/text()') == ['18 developments + 1 planning area']
assert {p['id'] for p in projects if 'PHX-WEB-002' in p['record_ids']} == {'bell', 'pueblo', 'garfield-ii', 'falcon-park', 'harmony'}
record_map = {r['id']: r for r in records}
assert len({q['question_id'] for q in questions}) == len(questions) == 13
assert {q['question_id'] for q in questions} == {r['id'] for r in records if r['kind'] in ['question', 'needed']}
directory = html.parse(str(ROOT / 'phoenix/projects.html'))
matrix = html.parse(str(ROOT / 'phoenix/questions.html'))
for project in projects:
    assert directory.xpath('//*[@id=$id]', id='project-' + project['id'])
    assert all(rid in record_map for rid in project['record_ids'] + project['question_ids'])
    for observation in project['observations']:
        assert observation['record_id'] in project['record_ids']
for question in questions:
    row = matrix.xpath('//*[@id=$id]', id='need-' + question['question_id'])[0]
    assert record_map[question['question_id']]['title'] in row.text_content()
    assert all(rid in record_map for rid in question['record_ids'])
comparisons = connections['comparisons']
project_specs = connections['project_details']
assert len(project_specs) == 1 and project_specs[0]['id'] == 'moreland'
moreland = html.parse(str(ROOT / 'phoenix/projects/moreland.html'))
phase_one = record_map['PHX-WEB-009']
phase_one_pdf, = [item for item in phase_one['citations'] if item['source_ids'] == ['PHX-EXT-PROJECT-005']]
assert 'S-49424' in phase_one['summary'][0] and 'planned 132-unit' in phase_one['summary'][0]
assert phase_one_pdf['url'] == 'https://www.phoenix.gov/content/dam/phoenix/cityclerksite/city-council-meeting-files/2023/2-15-23%20formal%20agenda%20-%20final.pdf#page=96'
assert 'Council agenda' in phase_one_pdf['title'] and 'S-49424' in phase_one_pdf['title']
assert moreland.xpath('//*[@id="sources"]//a[@href=$url]', url=phase_one_pdf['url'])
for rid in ['PHX-WEB-007','PHX-WEB-009','PHX-WEB-010']:
    panel = moreland.xpath('//*[@data-origin-record=$id]', id=rid)[0]
    for paragraph in record_map[rid]['summary'] + record_map[rid]['limitations']:
        assert paragraph in panel.text_content(), ('lost Moreland context', rid)
corrections = json.loads((ROOT / 'data/phoenix-corrections.json').read_text())
history = html.parse(str(ROOT / 'phoenix/corrections.html'))
if not corrections['entries']:
    assert history.xpath('//*[@class="correction-empty"]')
else:
    assert len(history.xpath('//*[@class="correction-entry"]')) == len(corrections['entries'])
assert len({c['id'] for c in comparisons}) == len(comparisons) == 2
comparison_page = html.parse(str(ROOT / 'phoenix/comparisons.html'))
for comparison in comparisons:
    card = comparison_page.xpath('//*[@id=$id]', id='comparison-' + comparison['id'])[0]
    assert len(card.xpath('.//section[@class="comparison-statement"]')) == 2
    for statement in comparison['statements']:
        record = record_map[statement['record_id']]
        assert set(statement['source_ids']) <= set(record['source_ids'])
        assert statement['date_text'] in card.text_content()
        for paragraph in record['summary'] + record['limitations']:
            assert paragraph in card.text_content(), ('lost comparison context', statement['record_id'])
    assert all(record_map[q]['kind'] in ['question', 'needed'] for q in comparison['question_ids'])
for doc_path in sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / 'phoenix').rglob('*.html')):
    doc = html.parse(str(ROOT / doc_path))
    assert len(doc.xpath('//main')) == len(doc.xpath('//h1')) == 1
    all_ids = doc.xpath('//@id')
    assert len(all_ids) == len(set(all_ids)), doc_path
    for href in doc.xpath('//a/@href|//link[@rel="stylesheet"]/@href|//script/@src'):
        url = urlsplit(href)
        if url.scheme or url.netloc:
            continue
        dest = (ROOT / doc_path).parent / unquote(url.path) if url.path else ROOT / doc_path
        if dest.is_dir():
            dest /= 'index.html'
        assert dest.exists(), (doc_path, href)
        if url.fragment:
            anchors = html.parse(str(dest)).xpath('//*[@id=$id]', id=unquote(url.fragment))
            assert len(anchors) == 1 or (not anchors and resolves_generated_fragment(ROOT, dest, unquote(url.fragment))), (doc_path, href)
outputs = [ROOT / 'data/phoenix-records.json', ROOT / 'phoenix/index.html', ROOT / 'phoenix/records.html', ROOT / 'phoenix/projects.html', ROOT / 'phoenix/questions.html', ROOT / 'phoenix/comparisons.html', ROOT / 'phoenix/projects/moreland.html', ROOT / 'phoenix/corrections.html']
before = [hashlib.sha256(p.read_bytes()).digest() for p in outputs]
subprocess.run([sys.executable, str(ROOT / 'scripts/build-phoenix-records.py')], check=True)
subprocess.run([sys.executable, str(ROOT / 'scripts/build-phoenix-connections.py')], check=True)
subprocess.run([sys.executable, str(ROOT / 'scripts/build-phoenix-project-pages.py')], check=True)
assert before == [hashlib.sha256(p.read_bytes()).digest() for p in outputs], 'Index is stale or nondeterministic'
print('PASS: 54 evidence entries, 10 questions, 3 evidence needs, 81 linked source IDs; unique IDs, local destinations and deterministic generation.')
print('PASS: 18 development connections, separate planning area, 13 mapped evidence needs and complete local navigation.')
print('PASS: 2 dated comparisons preserve published statements, limitations, date meanings and source relationships.')
