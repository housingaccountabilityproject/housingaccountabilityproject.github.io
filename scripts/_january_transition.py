"""Test-only inverse of the January candidate. These integrity checks confer no approval."""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://housingaccountabilityproject.org/'
BASE = 'b0971b92af96830dba3160354674e3f6f48ef363'
FIXTURE = '43607536274602cce9df6e2d4b5374335cca27e2a3ec7d66e052c3b963d8ff0a'
PREVIOUS = 'f0612f97f4b96b4f4e9d9622495cc5cfe9fa58aa76ae0963ac94e42fe248f9be'


def digest(raw):
    return sha256(raw).hexdigest()


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()


def encoded(value):
    return compact(value).replace(b'<', br'\u003c').replace('\u2028'.encode(), br'\u2028').replace('\u2029'.encode(), br'\u2029')


def manifest():
    raw = (ROOT / '.github/reader-qa/january-inventory.json').read_bytes()
    assert digest(raw) == FIXTURE, 'January inverse or test inventory changed'
    m = json.loads(raw)
    assert (m['base'], m['before']) == (BASE, PREVIOUS)
    return m


def inputs(m):
    for path, pin in m['sources'].items():
        assert digest((ROOT / path).read_bytes()) == pin, path
    return (json.loads((ROOT / '_data/january-questions.json').read_bytes()),
            json.loads((ROOT / '_data/january-records.json').read_bytes()))


def check_questions(rows, questions):
    """Compare directly to source data, without using the publication generators."""
    cards = [r for r in rows if r['type'] == 'Questions']
    by_id = {r['readerId']: r for r in cards}
    assert len(cards) == 40 and set(by_id) == set(questions) == {f'Q-{n:03}' for n in range(1, 41)}
    assert {int(k[2:]) for k, r in by_id.items() if r['scope'] == 'phoenix'} == set(range(24, 38)) - {35}
    assert sum(r['scope'] == 'tucson' for r in cards) == 27
    for key, row in by_id.items():
        q = questions[key]
        assert row['scope'] == q['region'].lower() and row['id'] == q['legacy']
        labels = [key, q['alias'], q['legacy']]
        assert row['recordAliases'] == list(dict.fromkeys(filter(None, labels))), key
        assert row['title'] == q['title'] and row['desc'] == ' '.join(q['paragraphs'])
        assert row['limit'] == q['gap'] and row['gapLabel'] == q['gapLabel']
        assert row['period'] == q['period'] and row['years'] == q['years']
        assert row['stage'] == ' · '.join((key, q['status'], q['date']))
        assert row['evidenceNotes'] == q['notes']
        cited = [{'label': name, 'url': urljoin(SITE, url)} for name, url in q['links']]
        assert row['citations'][:len(cited)] == cited and row['url'] == cited[0]['url'], key
        if row['scope'] == 'phoenix':
            assert q['alias'].startswith('PHX-Q-') and row['citations'][-1]['url'] == SITE + q['path']
    assert by_id['Q-035']['id'] == 'FQ-035' and 'FQ-049' in by_id['Q-038']['recordAliases']
    assert [x['readerId'] for x in rows[-3:]] == ['Q-038', 'Q-039', 'Q-040']
    for x in rows[-3:]:
        assert x['key'] == 'tucson:tucson:' + questions[x['readerId']]['path']
        assert x['live'] == SITE + questions[x['readerId']]['path']
    # These limits are essential even when the source data and output agree.
    for key, required in {
        'Q-028': ('proposed', '$2,713,865', '$2,842,753', '$128,888', 'does not show unspent cash'),
        'Q-037': ('29 apartments', '24 in Building 2', '53 apartments', 'do not show how many households moved in'),
        'Q-038': ('TC-CFO-1126-00224', 'January 30, 2027', 'temporary certificate is not evidence'),
        'Q-039': ('Homeless Management Information System', 'method change', 'No 2027 total'),
        'Q-040': ('Partially answered', 'four projects starting', 'April 1 through March 30', 'June 30',
                  'SF-425, box 9', 'September 30, 2026', '$0 in cash receipts',
                  '$28,957 as the federal share of unliquidated obligations', 'line 10f',
                  'December 4', 'not a payment record', 'not a December balance'),
    }.items():
        row = by_id[key]
        text = ' '.join([row['stage'], row['desc'], row['limit'], *row['context'], *row['evidenceNotes']])
        for phrase in required:
            assert phrase in text, (key, phrase)
    assert by_id['Q-037']['years'] == [2025]
    for key in ('Q-031', 'Q-032', 'Q-033', 'Q-034', 'Q-036', 'Q-037'):
        assert not any(term in str(by_id[key]) for term in (
            'CON161588', '214-26-003F', '$117,818.60', 'from certified completion',
            'December 15, 2026', 'certified completion on April 28')), key
    usda = by_id['Q-040']
    assert '$46,783' not in str(usda) and 'five completed repairs' not in str(usda)
    assert 'don’t establish how much USDA advanced or reimbursed' in usda['limit']
    return by_id


def read(raw, key):
    return json.JSONDecoder().raw_decode(raw.decode().split('window.HAP_' + key + '=', 1)[1])[0]


def verify_search(raw):
    """Undo only the named, exact field changes. Check both serialized endpoints."""
    m = manifest()
    assert digest(raw) == m['candidate'], 'Unexpected January Search bytes'
    questions, records = inputs(m)
    rows, passages = read(raw, 'UNIFIED_RECORDS'), read(raw, 'PUBLIC_PASSAGES')
    assert len(rows) == len({r['key'] for r in rows}) == len({(r['scope'], r['id']) for r in rows}) == 2523
    assert len(passages['cards']) == 128 and len(passages['extensions']) == 53
    cards = check_questions(rows, questions)
    assert next(x for x in rows if x['id'] == 'casitas-on-park-homeownership')['desc'] == records['casitas']['answer']
    assert [digest(compact(x)) for x in rows[-3:]] == m['insertions']
    prior = rows[:-3]
    assert len(m['edits']) == 63 and len(m['sections']) == 21
    changed = set()
    for i, row in enumerate(prior):
        key = row['key']
        if key not in m['edits']:
            continue
        edit = m['edits'][key]
        assert digest(compact(row)) == edit['candidate'], key
        assert not set(('key', 'type', 'scope', 'id', 'live')) & (set(edit['before']) | set(edit['inserted']))
        old = dict(row)
        for field in edit['inserted']:
            del old[field]
        for field, value in edit['before'].items():
            assert field in old and old[field] != value
            old[field] = value
        prior[i] = old
        changed.add(key)
    assert changed == set(m['edits'])
    previous = deepcopy(passages)
    for key, changes in m['sections'].items():
        question, = [r for r in cards.values() if r['key'] == key]
        for i, label, terms in changes:
            s = previous['extensions'][key]['sections'][i]
            assert s['label'].endswith(question['readerId'] + ' · ' + question['title'])
            assert s['terms'] == (terms + ' ' + label).strip()
            s.update(label=label, terms=terms)
    assert set(m['findingLinks']) == {'tucson:passage:findings.html#f-002', 'tucson:passage:findings.html#f-004'}
    for key, (i, original, archive) in m['findingLinks'].items():
        card, = [c for c in previous['cards'] if c['key'] == key]
        assert card['citations'][i]['url'] == archive
        card['citations'][i]['url'] = original
    restored = raw
    for current, before in ((rows, prior), (passages, previous)):
        blob = encoded(current)
        assert restored.count(blob) == 1
        restored = restored.replace(blob, encoded(before))
    # The last occurrence is the supplemental project citation, separate from the finding.
    _, original, archive = m['findingLinks']['tucson:passage:findings.html#f-004']
    extra = read(restored, 'EVIDENCE_CITATIONS')
    assert sum(ref['url'] == archive for ref in extra['tucson:project-pub-003']) == 1
    assert restored.count(archive.encode()) == 1
    restored = restored.replace(archive.encode(),original.encode())
    assert digest(restored) == PREVIOUS, 'Incomplete #219 Search inverse'
    return restored


def older(path, raw, m):
    before, after = m['other'][path]
    assert digest(raw) == after, path
    prior = subprocess.check_output(['git', 'show', BASE + ':' + path], cwd=ROOT)
    assert digest(prior) == before
    return prior


def verify_registry(raw):
    m = manifest()
    questions, records = inputs(m)
    old = older('assets/provider-registry.js', raw, m)
    current = read(raw, 'PROVIDER_REGISTRY')
    previous = read(old, 'PROVIDER_REGISTRY')
    assert current.pop('followups') == records
    new = current['accountability']
    prior = previous['accountability']
    qkey = 'tucson:tucson:questions-records.html#q-040'
    assert set(new['questionIndex']) - set(prior['questionIndex']) == {qkey}
    by_path = {SITE + q['path']: q for q in questions.values()}
    for key, view in new['questionIndex'].items():
        q = by_path[view['tracker']]
        assert view['needed'] == q['gap'] and view['status'].startswith(q['status'])
        assert (q['alias'] or q['legacy']) == view['id']
    keys = [k for k, v in new['byRelationship'].items() if qkey in v['questions']]
    edge, = keys
    assert edge.startswith('ORG-AZ-PIMA|tucson:TUC-P26-PIMA-HPG-10433-FY14-23|')
    assert new['byRelationship'][edge]['questions'] == [qkey]
    new['byRelationship'][edge]['questions'] = []
    changed, = [key for key, v in new['byRelationship'].items() if v != prior['byRelationship'][key]]
    assert 'casitas-on-park-homeownership' in changed
    for place, original in [(new['byRelationship'][changed], prior['byRelationship'][changed]),
                            *[(a['assignment'], b['assignment']) for a, b in zip(current['links'], previous['links'], strict=True) if a != b]]:
        assert place['note'] == records['casitas']['profile'] and 'March 31, 2027' in place['period']
        place.update(period=original['period'], note=original['note'])
    new['questionIndex'] = prior['questionIndex']
    _, city_url, capture = m['findingLinks']['tucson:passage:findings.html#f-004']
    source = current['roleSources']['tucson:project-pub-003'][1]
    assert source['url'] == capture == 'https://web.archive.org/web/20250823181846/' + city_url
    source['url'] = city_url
    assert current == previous, 'Other provider data changed'
    return old


def verify_archive(raw):
    m = manifest()
    # Invert exactly one approved menu insertion before checking the pinned January bytes.
    anchor = b'<span>Across both regions</span>'
    with_year = anchor + b'<a href="reports/2026-year-end.html">HAP 2026 Year-End Report</a>'
    assert raw.count(with_year) == 1, 'Expected one year-end link at the top of Reports'
    from site_menu import motto_versions
    old = older('december-evidence.html', motto_versions(raw.replace(with_year, anchor), historical=True), m)
    from lxml import html
    after, before = [html.fromstring(asset.decode()) for asset in (raw, old)]
    assert after.xpath('//article/@id') == before.xpath('//article/@id')
    assert len(after.xpath('//article')) == len(before.xpath('//article'))
    for anchor in ('TUC-A24-ANGELS-2026', 'TUC-A24-SISTER-JOSE-FY26'):
        assert len(after.xpath('//article[@id=$a]/aside[@data-provider]', a=anchor)) == 1
    return old
