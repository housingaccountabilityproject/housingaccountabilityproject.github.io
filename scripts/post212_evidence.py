"""The reviewed additions to the December 29 source cards and provider directory."""
from pathlib import Path
from hashlib import sha256
from html import escape
from collections import Counter
import json
import re
from lxml import html
from dec29_evidence import pin

ROOT = Path(__file__).resolve().parents[1]
INPUT = 'b0168ffd61d199a3907bb6b7cb8d4b0f148001c036a1732d49642f3cbce6988f'


def approved():
    data = (ROOT / '_data/post212-evidence.json').read_bytes()
    assert sha256(data).hexdigest() == INPUT, 'Unreviewed transition input'
    return json.loads(data)


def original_notices(rows):
    # Check the regenerated category cards before validating the #212 input.
    notices = {c['key']: c for c in approved()['notices']}
    assert {v['before']['id'] for v in notices.values()} == {
        'abc-mainstream-plan-public-comment', 'pima-rural-csbg-faq-2026-12-02'}
    result = []
    for row in rows:
        change = notices.pop(row['key'], None)
        if change:
            assert row == change['after'], row['key']
            row = change['before']
        result.append(row)
    assert not notices
    return result


def retained(c, t):
    previous = c['before']['desc'] if c['before'] else ''
    edit = t['replacement']
    if c['key'] == edit['key']:
        assert edit['key'] == 'tucson:TUC-PROP-PMHDC-FY25-AUDIT'
        assert previous == edit['retained'] + edit['remove']
        return edit['retained']
    return previous


def apply_records(rows):
    t = approved()
    assert pin(rows) == t['beforeCore']
    by_key = {r['key']: r for r in rows}
    for c in t['changes']:
        k, old, new = c['key'], c['before'], c['after']
        assert by_key.get(k) == old and k == new['key']
        if old is not None:
            assert new['desc'].startswith(retained(c, t))
            assert new['citations'][:len(old['citations'])] == old['citations']
            assert dict(new, desc=old['desc'], citations=old['citations']) == old
        else:
            assert new['type'] == 'Sources' and not new['filterPrograms'] and not new['filterSourceTypes']
        assert all(s in new['citations'] for s in c['sources'])
        by_key[k] = new
    for c in t['notices']:
        old, new = c['before'], c['after']
        fields = {k for k in new if old.get(k) != new[k]}
        assert fields == ({'desc'} if old['scope']=='tucson' else {'title','desc','period','limit'})
        assert set(old) == set(new) and by_key[c['key']] == old
        by_key[c['key']] = new
    result = list(by_key.values())
    assert len(result) == len({(r['scope'], r['id']) for r in result}) == 2443
    assert pin(result) == t['afterCore']
    return result


def restore_records(rows):
    t = approved()
    assert len(rows) in (2443, 2571)
    scope = 'Core' if len(rows) == 2443 else 'All'
    assert pin(rows) == t['after'+scope], 'Unreviewed Search data'
    changes = {c['key']: c for c in t['changes'] + t['notices']}
    prior = []
    for r in rows:
        c = changes.get(r['key'])
        if c:
            assert r == c['after']
            if c['before'] is None:
                continue
            r = c['before']
        prior.append(r)
    assert pin(prior) == t['before'+scope]
    return prior


def additions(t):
    cards = []
    for c in t['changes']:
        r = c['after']
        key = c['fragment']
        paragraphs = ''.join('<p>'+escape(p)+'</p>' for p in r['desc'].split('\n\n'))
        if r['limit']:
            paragraphs += '<p>'+escape(r['limit'])+'</p>'
        links = ''.join('<li><a href="'+escape(s['url'])+'">'+escape(s['label'])+'</a></li>'
                        for s in r['citations'] if not s['url'].endswith('/december-evidence.html#'+key))
        cards.append('<article class="evidence" id="update-'+escape(key)+'"><h2>'+escape(r['title'])+
                     '</h2>'+paragraphs+'<ul>'+links+'</ul></article>')
    return cards


def render(prior, t):
    assert sha256(prior.encode()).hexdigest() == t['archiveBefore']
    cards = []
    edit = t['replacement']
    before = escape(edit['retained'] + edit['remove']) + '</p>'
    assert prior.count(before) == 1
    prior = prior.replace(before, escape(edit['retained']) + '</p>')
    for c, card in zip(t['changes'], additions(t)):
        key = c['fragment']
        # Retain every original node, article anchor and source. Add the new
        # paragraphs at the existing anchor when one is already present.
        tag = re.search(r'<(article|section)\b[^>]*\bid="'+re.escape(key)+r'"[^>]*>', prior)
        if tag:
            close = prior.index('</'+tag[1]+'>', tag.end())
            extra = c['after']['desc'][len(retained(c, t)):].strip()
            links = ''.join('<li><a href="'+escape(s['url'])+'">'+escape(s['label'])+'</a></li>'
                            for s in c['sources'])
            insert = '<div class="evidence-update">'+''.join('<p>'+escape(p)+'</p>' for p in extra.split('\n\n'))+'<ul>'+links+'</ul></div>'
            prior = prior[:close]+insert+prior[close:]
        else:
            cards.append(card.replace('id="update-', 'id="', 1))
    assert prior.count('</main>') == 1
    return prior.replace('</main>', '<section id="dec29-additional-sources"><h2>Additional December 29 evidence</h2>'+''.join(cards)+'</section></main>')


def render_archive(prior):
    t = approved()
    result = render(prior, t)
    assert sha256(result.encode()).hexdigest() == t['archiveAfter']
    return result


def predecessor_archive(data=None):
    t = approved()
    if data is None:
        data = (ROOT/'december-evidence.html').read_bytes()
    assert sha256(data).hexdigest() == t['archiveAfter']
    doc = html.fromstring(data.decode())
    ids = doc.xpath('//*[@id]/@id')
    assert len(ids) == len(set(ids))
    for c in t['changes']:
        node, = doc.xpath('//*[@id=$key]', key=c['fragment'])
        assert {s['url'] for s in c['sources']} <= set(node.xpath('.//a/@href'))
        extra = c['after']['desc'][len(retained(c, t)):].strip()
        assert ' '.join(extra.split()) in ' '.join(' '.join(node.itertext()).split())
    original = re.sub(r'<div class="evidence-update">.*?</div>', '', data.decode(), flags=re.S)
    original = re.sub(r'<section id="dec29-additional-sources">.*?</section></main>', '</main>', original, flags=re.S)
    edit = t['replacement']
    prefix = escape(edit['retained'])
    assert original.count(prefix + '</p>') == 1
    original = original.replace(prefix + '</p>', prefix + escape(edit['remove']) + '</p>')
    assert sha256(original.encode()).hexdigest() == t['archiveBefore']
    return original.encode()


def validate_registry(registry, rows):
    from provider_registry import REVIEWED_GROUPS, normalized
    from dec29_evidence import validate_registry as prior_validate
    from provider_registry import validate
    t = approved()
    assert pin(registry) == t['registryAfterSHA256'], 'Unreviewed provider input'
    prior = t['registryBefore']
    prior_validate(prior, restore_records(rows), validate)
    profiles, links = registry['providers'], registry['links']
    assert len(profiles) == 62 and profiles[:60] == prior['providers']
    aliases = [normalized(name) for p in profiles for name in [p['id'], p['name'], *p['aliases']]]
    assert len(aliases) == len(set(aliases)) and min(map(len, aliases)) >= 3
    assert {p['id'] for p in profiles[60:]} == {'ORG-AZ-PPEP','ORG-AZ-ISDA'}
    records = {r['key']:r for r in rows}
    assert len(records) == len(rows) == 2571
    pairs = {(e['provider'],e['record']) for e in links}
    assert len(pairs) == len(links) == 407 and len({key for _,key in pairs}) == 304
    assert len({(e['provider'], e['role'], e['event']) for e in links}) == len(links)
    reserved = {e['record'] for e in links[:183] if e['provider'] in REVIEWED_GROUPS}
    overlap = [(e['provider'], e['record'], e['role']) for e in links[234:] if e['record'] in reserved]
    assert sorted(overlap) == sorted([
        ('ORG-AZ-HABITAT-TUC','tucson:TUC-D23-HTFQ1-920-24','named_organization'),
        ('ORG-AZ-COPE','tucson:TUC-D23-HTFQ1-925-24','named_organization')])
    for k, refs in prior['roleSources'].items():
        assert registry['roleSources'][k][:len(refs)] == refs
    used = set()
    for i, edge in enumerate(links):
        key = edge['record']
        assert edge['provider'] in {p['id'] for p in profiles}
        assert edge['status'] == 'verified' and edge['reviewedHash'] == pin(records[key])
        if i < 325:
            old = prior['links'][i]
            assert all(edge[f]==old[f] for f in ('provider','record','role','period','event'))
            assert edge['evidence'][:len(old['evidence'])] == old['evidence']
            if i not in (151,153):
                assert dict(edge, reviewedHash=old['reviewedHash']) == old
        else:
            assert 'assignment' in edge
        if 'assignment' in edge:
            spec = edge['assignment']
            assert spec['roleLabel'] and (spec['note'] or (i < 325 and spec == prior['links'][i]['assignment'])) and spec['period'] and spec['region']
            assert spec['categories'] and set(spec['categories']) <= {'funding','projects','payments','outcomes'}
            assert len(set(edge['evidence'])) == len(edge['evidence']) > 0
            for pointer in edge['evidence']:
                assert re.fullmatch('roleSources:[0-9]+',pointer)
                offset = int(pointer.split(':')[1])
                used.add((key, offset))
                source = registry['roleSources'][key][offset]
                assert source['url'].startswith('https://') and source['label']
    assert used == {(k,i) for k, sources in registry['roleSources'].items() for i in range(len(sources))}
    return registry


def question_projection(result, records):
    t = approved()
    for f, digest in t['questionPages'].items():
        from january_search import baseline, verify_page
        assert sha256(baseline(f)).hexdigest() == digest, 'Original question page changed'
        verify_page(f)
    index = t['questionIndex']
    assert len(index) == 7
    for key in index:
        assert records[key]['type'] == 'Questions' and pin(records[key]) == t['questionPins'][key]
    assert sum(len(a['questions']) for a in result.values()) == 2
    prior = {k:v['questions'] for k,v in result.items() if v['questions']}
    assert pin(prior) == 'd6e697e0dd86d9e390e98ac2830b7bfbc634194fab9e2e9221fbcce09b6c0eaa'
    assert len(t['newQuestions']) == 18
    for pid, record, role, q in t['newQuestions']:
        view = result['|'.join([pid,record,role])]
        assert q in index and q not in view['questions']
        view['questions'].append(q)
        view['questions'].sort()
    assert sum(len(a['questions']) for a in result.values()) == 20
    assert len({key.split('|')[0] for key,a in result.items() if a['questions']}) == 12
    # Bind the rendered labels, category sets and question tuples, including
    # explicit empty question lists on relationships with role approval only.
    assert pin(result) == '8d450ad8712cabcc7649fd0234b9adf8ae6858df77c907dde6f136be8874342b'
    return dict(byRelationship=result, questionIndex=index)
