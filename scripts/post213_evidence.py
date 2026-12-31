"""Apply the reviewed December 30 cards after proving the full #213 input."""
from hashlib import sha256
from html import escape
from pathlib import Path
import json
import re

from lxml import html
from dec29_evidence import pin

ROOT = Path(__file__).resolve().parents[1]
INPUT = 'e788ae4194b65081de8e4a6fbc38f0112edb2234fb4444ee14a204e850d3a923'
CORRECTION = 'tucson:TUC-PROP-EL-CAMINO-PO2500034691'


def approved():
    raw = (ROOT / '_data/post213-evidence.json').read_bytes()
    assert sha256(raw).hexdigest() == INPUT, 'Unreviewed December 30 input'
    return json.loads(raw)


def apply_records(rows):
    t = approved()
    assert pin(rows) == t['beforeCore']
    records = {r['key']: r for r in rows}
    assert len(records) == len(rows) == 2443
    for change in t['changes']:
        old, new, key = change['before'], change['after'], change['key']
        assert new['key'] == key and records.get(key) == old
        if old:
            allowed = {'desc', 'citations'}
            if key in {'phoenix:phoenix:PHX-WEB-031', 'phoenix:PHX-S6-ARM-SCHOLAR'}:
                allowed.update(('title', 'limit'))
            if key == 'phoenix:dec22:PHX-D21-FLEX':
                allowed.add('limit')
            assert {k for k in new if old.get(k) != new[k]} == allowed and set(new) == set(old)
            assert new['desc'].startswith(old['desc']) or key == CORRECTION
            assert new['citations'] == old['citations'] + change['sources']
        else:
            assert new['type'] == 'Sources' and new['citations'] == change['sources']
            assert not any(new[k] for k in ('filterPrograms', 'filterSourceTypes', 'filterPairs', 'facetValues'))
            assert new['live'] == 'https://housingaccountabilityproject.org/december-evidence.html#' + new['id']
        pairs = [(s['url'], s['label']) for s in new['citations']]
        assert all(url and label for url, label in pairs)
        assert len(pairs) == len(set(pairs)), key
        records[key] = new
    result = list(records.values())
    assert len(result) == len({(r['scope'], r['id']) for r in result}) == 2470
    assert pin(result) == t['afterCore']
    return result


def restore_records(rows):
    from reader_wording import original_rows
    rows = original_rows(rows)
    t = approved()
    assert len(rows) in (2470, 2598)
    scope = 'Core' if len(rows) == 2470 else 'All'
    assert pin(rows) == t['after' + scope], 'Unreviewed Search change'
    changes = {c['key']: c for c in t['changes']}
    prior = []
    for row in rows:
        change = changes.pop(row['key'], None)
        if change:
            assert row == change['after']
            row = change['before']
        if row:
            prior.append(row)
    assert not changes and pin(prior) == t['before' + scope]
    return prior


def paragraphs(text):
    return ''.join('<p>' + escape(p) + '</p>' for p in text.split('\n\n') if p)


def archive_edit(article, change, reverse=False):
    old, new = change['before'], change['after']
    fields = ['title', 'limit']
    if change['key'] == CORRECTION:
        fields.append('desc')
    for field in fields:
        if old[field] and old[field] != new[field]:
            a, b = escape(old[field]), escape(new[field])
            if reverse:
                a, b = b, a
            assert article.count(a) == 1
            article = article.replace(a, b)
    return article


def render(prior, t):
    assert sha256(prior.encode()).hexdigest() == t['archiveBefore']
    cards = []
    for c in t['changes']:
        old, new, fragment = c['before'], c['after'], c['fragment']
        tag = re.search(r'<article\b[^>]*\bid="' + re.escape(fragment) + r'"[^>]*>.*?</article>', prior, re.S)
        article = archive_edit(tag[0], c) if tag else ''
        if tag:
            text = '' if c['key'] == CORRECTION else new['desc'][len(old['desc']):].strip()
            body = paragraphs(text)
            if new['limit'] and not old['limit']:
                body += paragraphs(new['limit'])
        else:
            body = paragraphs(new['desc']) + paragraphs(new['limit'])
        groups = {}
        for s in (c['sources'] if tag else new['citations']):
            labels = groups.setdefault(escape(s['url']), [])
            if s['label'] not in labels:
                labels.append(s['label'])
        links = []
        for url, labels in groups.items():
            label = ' · '.join(map(escape, labels))
            anchor = re.search(r'<a\b[^>]*href="' + re.escape(url) + r'"[^>]*>.*?</a>', article, re.S)
            if anchor:
                pos = anchor.end() - 4
                article = article[:pos] + '<span class="dec30-locators"> · ' + label + '</span>' + article[pos:]
            else:
                links.append('<li><a href="' + url + '">' + label + '</a></li>')
        if links:
            body += '<ul>' + ''.join(links) + '</ul>'
        if tag:
            update = '<div class="dec30-update">' + body + '</div>' if body else ''
            prior = prior[:tag.start()] + article[:-10] + update + '</article>' + prior[tag.end():]
        else:
            cards.append('<article class="evidence" id="' + escape(fragment) + '"><h2>' +
                         escape(new['title']) + '</h2>' + body + '</article>')
    assert prior.count('</main>') == 1
    return prior.replace('</main>', '<section id="dec30-evidence"><h2>Additional December 30 evidence</h2>' +
                         ''.join(cards) + '</section></main>')


def render_archive(prior):
    t = approved()
    out = render(prior, t)
    assert sha256(out.encode()).hexdigest() == t['archiveAfter']
    return out


def predecessor_archive():
    t = approved()
    from post215_evidence import predecessor_archive as prior_archive
    data = prior_archive()
    assert sha256(data).hexdigest() == t['archiveAfter']
    doc = html.fromstring(data.decode())
    ids = doc.xpath('//*[@id]/@id')
    assert len(ids) == len(set(ids))
    original = re.sub(r'<section id="dec30-evidence">.*?</section></main>', '</main>', data.decode(), flags=re.S)
    original = re.sub(r'<div class="dec30-update">.*?</div>|<span class="dec30-locators">.*?</span>', '', original, flags=re.S)
    for c in t['changes']:
        node, = doc.xpath('//article[@id=$key]', key=c['fragment'])
        for s in c['sources']:
            anchors = node.xpath('.//a[@href=$url]', url=s['url'])
            assert any(s['label'] in a.text_content() for a in anchors), c['key']
        pattern = r'<article\b[^>]*\bid="' + re.escape(c['fragment']) + r'"[^>]*>.*?</article>'
        original = re.sub(pattern, lambda m: archive_edit(m[0], c, True), original, flags=re.S)
    assert sha256(original.encode()).hexdigest() == t['archiveBefore']
    assert render(original, t) == data.decode()
    return original.encode()


# Only these two existing relationships change role. Neither gains Outcomes.
ROLE_TRANSITIONS = {
    ('ORG-AZ-LEAF', 'phoenix:phoenix:PHX-WEB-031'): ('selected_partner', 'project_partner', ['projects']),
    ('ORG-AZ-ARM', 'phoenix:PHX-S6-ARM-SCHOLAR'): ('developer', 'listed_developer', ['projects', 'payments']),
}


def validate_registry(registry, rows):
    from post212_evidence import validate_registry as validate_prior
    t = approved()
    prior = t['registryBefore']
    assert pin(registry) == t['registryAfterSHA256'], 'Unreviewed provider input'
    validate_prior(prior, restore_records(rows))
    assert registry['providers'] == prior['providers'] and len(registry['providers']) == 62
    assert registry['reviewedThrough'] == '2026-12-30'
    providers = {p['id'] for p in registry['providers']}
    records = {r['key']: r for r in rows}
    assert len(records) == len(rows) == 2598
    links = registry['links']
    pairs = {(e['provider'], e['record']) for e in links}
    assert len(links) == len(pairs) == 431 and len({k for _, k in pairs}) == 318
    assert len({(e['provider'], e['role'], e['event']) for e in links}) == len(links)
    assert ('ORG-AZ-PCCLT', 'tucson:TUC-P30-PCCLT-REGIONAL-FUND-FY26') not in pairs
    sources = registry['roleSources']
    for k, refs in prior['roleSources'].items():
        assert sources[k][:len(refs)] == refs
    used = set()
    for i, e in enumerate(links):
        pid, key = e['provider'], e['record']
        assert pid in providers and e['status'] == 'verified'
        assert e['reviewedHash'] == pin(records[key])
        revised = (pid, key) in ROLE_TRANSITIONS
        if i < len(prior['links']):
            old = prior['links'][i]
            if revised:
                before, after, categories = ROLE_TRANSITIONS[pid, key]
                assert all(e[f] == old[f] for f in ('provider', 'record', 'period', 'event'))
                assert (old['role'], e['role'], e['assignment']['categories']) == (before, after, categories)
            else:
                assert dict(e, reviewedHash=old['reviewedHash']) == old
        else:
            assert 'assignment' in e and e['period'] == 'record' and e['event'] == records[key]['id']
        if 'assignment' in e:
            spec = e['assignment']
            assert spec['period'] and spec['region'] and spec['roleLabel']
            assert spec['categories'] and set(spec['categories']) <= {'funding', 'projects', 'payments', 'outcomes'}
            if revised or i >= len(prior['links']):
                assert spec['note']
        assert len(e['evidence']) == len(set(e['evidence'])) > 0
        for ptr in e['evidence']:
            kind, n = ptr.split(':')
            assert n.isdecimal()
            n = int(n)
            if 'assignment' in e:
                assert kind == 'roleSources'
                ref = sources[key][n]
                used.add((key, n))
                if n >= len(prior['roleSources'].get(key, [])):
                    assert ref in records[key]['citations'], 'Unbound provider locator'
            else:
                assert kind in ('citations', 'extraSources')
                ref = records[key][kind][n]
            assert ref['url'].startswith('https://') and (ref.get('label') or ref.get('locator'))
    assert used == {(k, i) for k, refs in sources.items() for i in range(len(refs))}
    return registry


def question_projection(result, records):
    from provider_registry import accountability, relationship_id
    from pathlib import Path
    # Replay #213 against its original rows and all 407 original relationships.
    # Its renderer pins the exact question pages, seven nodes and all older mappings.
    prior = approved()['registryBefore']
    old_rows = restore_records(list(records.values()))
    original = accountability(prior, {r['key']: r for r in old_rows}, Path(__file__).resolve().parents[1])
    assert sum(len(a['questions']) for a in result.values()) == 2
    for e in prior['links']:
        old_id = relationship_id(e)
        old = original['byRelationship'][old_id]
        change = ROLE_TRANSITIONS.get((e['provider'], e['record']))
        if change:
            new_id = relationship_id(dict(e, role=change[1]))
            assert old['questions'] == result[new_id]['questions'] == []
            assert old['categories'] == result[new_id]['categories'] == change[2]
            continue
        view = result[old_id]
        assert set(view['questions']) <= set(old['questions'])
        view['questions'] = old['questions'].copy()
        assert view == old
    assert sum(len(a['questions']) for a in result.values()) == 20
    assert pin(result) == '794f8c63df17612b1707ec8f8a8d845424b10d5cb902fa61b4dc3953d96fccee', 'Relationship display or category drift'
    return dict(byRelationship=result, questionIndex=original['questionIndex'])
