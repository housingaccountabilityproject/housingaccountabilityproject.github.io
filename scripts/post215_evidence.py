"""Exact December 30 evidence additions on the approved concise reader text."""
from hashlib import sha256
from html import escape
from pathlib import Path
import json
from reader_wording import pin

ROOT = Path(__file__).resolve().parents[1]
INPUT = '44d88d8e7eebda57d39fcb99e49c8ffed251ab5d77f8fd94b6570cc877702bb8'


def approved():
    raw = (ROOT / '_data/post215-evidence.json').read_bytes()
    assert sha256(raw).hexdigest() == INPUT, 'Unexpected evidence input'
    return json.loads(raw)


def transition(rows, reverse):
    t = approved()
    start, end = ('after', 'before') if reverse else ('before', 'after')
    scope = 'core' if len(rows) in (2470, 2520) else 'all'
    assert pin(rows) == t[scope][start], 'Unexpected record content or ordering'
    changes = {c['key']: c for c in t['changes']}
    assert len(changes) == 76
    result = []
    for row in rows:
        c = changes.get(row['key'])
        if not c:
            result.append(row)
            continue
        assert row == c[start]
        if c[end] is not None:
            different = {k for k in row if row[k] != c[end][k]}
            assert set(row) == set(c[end]) and different and different <= {'desc', 'limit'}
            result.append(c[end])
    if not reverse:
        additions = [c['after'] for c in changes.values() if c['before'] is None]
        assert len(additions) == 50
        result[2470:2470] = additions
    assert len(result) == len({r['key'] for r in result})
    core = result[:2520 if end == 'after' else 2470]
    assert len(core) == len({(r['scope'], r['id']) for r in core})
    assert pin(result) == t[scope][end], 'December transition did not reproduce reviewed records'
    return result


def apply_records(rows):
    return transition(rows, False)


def restore_records(rows):
    return transition(rows, True)


def section(t):
    parts = ['<section id="dec30-housing-evidence"><h2>December 30 housing and program evidence</h2>']
    for c in t['changes']:
        old, row = c['before'], c['after']
        parts.append('<article class="evidence" id="' + escape(c['fragment']) + '"><h2>' +
                     escape(row['title']) + '</h2>')
        if old:
            parts.append('<p><a href="' + escape(old['live']) + '">Earlier record</a></p>')
        for field in ('desc', 'limit'):
            text = row[field]
            if old and text.startswith(old[field]):
                text = text[len(old[field]):].strip()
            for paragraph in text.split('\n\n'):
                if paragraph:
                    parts.append('<p>' + escape(paragraph) + '</p>')
        for note in c['methods']:
            parts.append('<p class="meta">' + escape(note) + '</p>')
        grouped = {}
        for source in c['sources']:
            labels = grouped.setdefault(source.get('url'), [])
            if source['label'] not in labels:
                labels.append(source['label'])
        parts.append('<ul>')
        for url, labels in grouped.items():
            if url:
                parts.append('<li><a href="' + escape(url) + '">' + ' · '.join(map(escape, labels)) + '</a></li>')
            else:
                parts.extend('<li>' + escape(label) + '</li>' for label in labels)
        parts.append('</ul></article>')
    return ''.join(parts) + '</section>'


def render_archive(prior):
    t = approved()
    assert sha256(prior.encode()).hexdigest() == t['archiveBefore']
    assert prior.count('</main>') == 1
    result = prior.replace('</main>', section(t) + '</main>')
    assert sha256(result.encode()).hexdigest() == t['archiveAfter']
    return result


def predecessor_archive():
    t = approved()
    data = (ROOT / 'december-evidence.html').read_text()
    assert sha256(data.encode()).hexdigest() == t['archiveAfter']
    original = data.replace(section(t) + '</main>', '</main>')
    assert render_archive(original) == data
    return original.encode()
