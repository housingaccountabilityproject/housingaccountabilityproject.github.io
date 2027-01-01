#!/usr/bin/env python3
"""Exercise the actual additions, source bindings, historical inverse and rejection paths."""
import json
from _january_transition import verify_search, verify_registry, verify_archive, check_questions, read
import subprocess
from lxml import html
import post215_evidence as evidence
from post215_registry import restore_registry, restore_projection
from copy import deepcopy

t = evidence.approved()
root = evidence.ROOT
def baseline(path):
    return subprocess.check_output(['git', 'show', t['base'] + ':' + path], cwd=root)

def js(text, name):
    return json.JSONDecoder().raw_decode(text.split('window.' + name + '=')[1])[0]

def records(text):
    return js(text, 'HAP_UNIFIED_RECORDS') + js(text, 'HAP_PUBLIC_PASSAGES')['cards']

data = 'assets/unified-search-data.js'
january = (root / data).read_bytes()
current = verify_search(january).decode()
old = baseline(data).decode()
rows = records(current)
assert len(rows) == 2648 and len(js(current, 'HAP_UNIFIED_RECORDS')) == 2520
assert evidence.restore_records(rows) == records(old)
assert evidence.apply_records(records(old)) == rows
assert js(current, 'HAP_PUBLIC_PASSAGES') == js(old, 'HAP_PUBLIC_PASSAGES')
assert js(current, 'HAP_UNIFIED_META') == js(old, 'HAP_UNIFIED_META')
assert js(current, 'HAP_EVIDENCE_CITATIONS') == t['supplemental']
assert evidence.predecessor_archive() == baseline('december-evidence.html')
doc = html.fromstring(verify_archive((root / 'december-evidence.html').read_bytes()).decode())
ids = doc.xpath('//*[@id]/@id')
assert len(ids) == len(set(ids))
index = {r['key']: r for r in rows}
assert len(index) == len(rows)
replaced = set()
for c in t['changes']:
    key = c['key']
    row = index[key]
    assert row == c['after']
    article, = doc.xpath('//article[@id=$id]', id=c['fragment'])
    assert article.xpath('./h2/text()') == [row['title']]
    live = 'https://housingaccountabilityproject.org/december-evidence.html#' + c['fragment']
    if c['before']:
        if not row['desc'].startswith(c['before']['desc']):
            replaced.add(key)
        assert row['limit'].startswith(c['before']['limit'])
        assert c['before']['live'] in article.xpath('.//a/@href')
        refs = t['supplemental'][key]
        assert refs[-1]['url'] == live
        refs = refs[:-1]
    else:
        assert row['live'] == live and row['type'] == 'Sources'
        refs = row['citations']
    assert refs == [{'url': s.get('url') or live, 'label': s['label']} for s in c['sources']]
    for source in c['sources']:
        if source.get('url'):
            link, = article.xpath('./ul/li/a[@href=$url]', url=source['url'])
            assert source['label'] in link.text_content()
        else:
            assert source['label'] in article.xpath('./ul/li/text()')
    assert all(note in article.text_content() for note in c['methods'])
assert replaced == {'tucson:tucson:evidence.html#src-096', 'phoenix:PHX-AM-MESA-OTS-2025'}
reg = json.loads((root / '_data/providers.json').read_bytes())
pub = js(verify_registry((root / 'assets/provider-registry.js').read_bytes()).decode(), 'HAP_PROVIDER_REGISTRY')
assert restore_registry(reg) == json.loads(baseline('_data/providers.json'))
assert restore_projection(pub) == js(baseline('assets/provider-registry.js').decode(), 'HAP_PROVIDER_REGISTRY')

def reject(check, value):
    try:
        check(value)
    except (AssertionError, KeyError, ValueError):
        return
    raise AssertionError('Unreviewed change accepted')

# Challenge both the serialized guard and the independent meaning checks.
january_rows = read(january, 'UNIFIED_RECORDS')
questions = json.loads((root / '_data/january-questions.json').read_bytes())
for key, field in [('Q-038', 'title'), ('Q-039', 'limit'), ('Q-040', 'desc'),
                   ('Q-037', 'recordAliases'), ('Q-028', 'url'), ('Q-021', 'evidenceNotes')]:
    altered = deepcopy([r for r in january_rows if r['type'] == 'Questions'])
    row, = [r for r in altered if r['readerId'] == key]
    row[field] = [] if isinstance(row[field], list) else 'changed'
    reject(lambda value: check_questions(value, questions), altered)
for value in (january + b' ', january.replace(b'Q-040', b'Q-041'), january.replace(b'Q-038', b'Q-039')):
    assert january != value
    reject(verify_search, value)
for verify, path in [(verify_registry,'assets/provider-registry.js'), (verify_archive,'december-evidence.html')]:
    reject(verify, (root / path).read_bytes() + b' ')
print('PASS January inverse, six semantic mutations and five asset mutations rejected')
for field in ('desc', 'limit', 'key', 'id', 'title', 'url', 'locator', 'stage', 'period', 'program'):
    altered = dict(rows[2470])
    altered[field] += ' $1'
    reject(evidence.restore_records, rows[:2470] + [altered] + rows[2471:])
for bad in (rows[:-1], rows + rows[:1], rows[1:] + rows[:1]):
    reject(evidence.restore_records, bad)
for field in ('role', 'provider', 'evidence', 'record'):
    altered = deepcopy(reg)
    altered['links'][-1][field] = 'unapproved'
    reject(restore_registry, altered)
print('PASS 50 new identities, 26 exact updates, all evidence and archive bindings, #215 reversal, 17 negative controls')
