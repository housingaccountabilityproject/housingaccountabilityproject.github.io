"""Validated presentation text. The canonical Search index remains independent."""
from collections import defaultdict
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
DIGESTS = {
    'directory-copy': '8712ecb464566d3d674a21d24d727e3a1aa8eaca5a448e7be4a6c31281044f36',
    'search-display': 'b445e4a908d19db3cefbfd28d0d0c15da8eb8362648aefe64ca2feed708660ff',
}


def checked(name):
    data = (ROOT / '_data' / (name + '.json')).read_bytes()
    assert sha256(data).hexdigest() == DIGESTS[name], ('Changed display text', name)
    return json.loads(data)


def digest(value):
    data = json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':'))
    return sha256(data.encode()).hexdigest()


def records(all_rows):
    source = {r['key']: r for r in all_rows}
    assert len(source) == len(all_rows)
    copy = checked('search-display')
    rendered, expected = {}, {}
    for key, fields in copy['entries'].items():
        row = source[key]
        assert fields.keys() <= {'desc', 'limit', 'period'}
        rendered[key], expected[key] = {}, {}
        for field, (prior, after) in fields.items():
            assert after and sha256(row[field].encode()).hexdigest() == prior, (key, field)
            expected[key][field] = row[field]
            rendered[key][field] = after
    for key, flags in copy['layout'].items():
        r = source[key]
        assert set(flags) <= {'long', 'lead', 'id', 'period'}
        if 'lead' in flags:
            assert r['lead'] == r['desc']
        if 'id' in flags:
            assert r['desc'].startswith(r['id'] + ' · ')
    for node in copy['archive']:
        key, field = node['key'], node['field']
        assert source[key]['id'] == node['id'] and node['before'].strip() in source[key][field]
        assert node['after'].strip() in rendered[key][field]
    return {'entries': rendered, 'expected': expected, 'layout': copy['layout']}


def directory(registry, profiles, notes):
    copy = checked('directory-copy')
    assert {p['id'] for p in profiles} == set(copy['profiles'])
    for p in profiles:
        assert copy['profiles'][p['id']].pop('source') == digest(p), p['id']
    views = registry['accountability']['byRelationship']
    assert set(views) == set(copy['relationships'])
    labels = {}
    for edge in registry['links']:
        role = edge['role']
        key = '|'.join([edge['provider'], edge['record'], role])
        view = views[key]
        entry = copy['relationships'][key]
        assert entry['source'] == digest(view), ('Changed role', key)
        assert role in copy['roles']
        assert not view.get('roleLabel') or view['roleLabel'] == entry['original']
        labels[key] = {name: entry[name] for name in ('group', 'label', 'limit') if name in entry}
        if key in notes:
            assert 'limit' not in labels[key]
    return {'profiles': copy['profiles'], 'relationships': labels}


def archive(page):
    """Only replace a whole paragraph at its verified position in the named article."""
    changes = defaultdict(list)
    for item in checked('search-display')['archive']:
        changes[item['id']].append(item)

    def revise(match):
        article = match[0]
        identity = html.fromstring(article).get('id')
        if identity not in changes:
            return article
        assert not identity.startswith('update-')
        pieces = list(re.finditer(r'<p\b[^>]*>.*?</p>', article, re.S))
        for node in sorted(changes.pop(identity), key=lambda i: -i['index']):
            start, stop = pieces[node['index']].span()
            marker = '<strong>Evidence limits:</strong>' if node['slot'] == 'strong.tail' else ''
            assert article[start:stop] == '<p>' + marker + escape(node['before']) + '</p>', node['key']
            article = article[:start] + '<p>' + marker + escape(node['after']) + '</p>' + article[stop:]
        return article

    result = re.sub(r'<article\b.*?</article>', revise, page, flags=re.S)
    assert not changes
    return result
