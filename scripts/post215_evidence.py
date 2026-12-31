"""Exact December 30 evidence additions on the approved concise reader text."""
from copy import deepcopy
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


# PY2019 plan download IDs changed. Record keys and versioned filenames did not.
# The source card is first in each group. Only it has a plan URL in "live".
PLANS = (
    ('10327', '10331', ('phoenix:CPD-AAP-10327',
                       'phoenix:FFY2019-MARICOPA-COUNTY-ESG',
                       'phoenix:FFY2019-MARICOPA-COUNTY-HOME')),
    ('16474', '16479', ('phoenix:CPD-AAP-16474',
                       'phoenix:FFY2019-PHOENIX-ESG',
                       'phoenix:FFY2019-PHOENIX-HOME',
                       'phoenix:FFY2019-PHOENIX-HOPWA')),
    ('10676', '10681', ('tucson:CPD-AAP-10676',
                       'tucson:tucson:funding-explorer.html#ffy2019-pima-county-esg')),
)
CORRECTED = {
    2405: '43630f0a488920305ccedc67293fd5aef0b258723a47d92af0211404bffc105d',
    2520: 'cd86d76854e20a217b2667264ec032e3aa16685047a9ccc6a729ec8c0fdbf6a3',
    2648: '0559f79f6efa547071920da64da76beed2cdf7dd15981fbf7313deb61f42384b',
}


def plan_urls(rows, reverse):
    """Require exact ordered inputs and outputs on both sides of the HUD correction."""
    count = len(rows)
    if count == 2405:
        from post212_evidence import approved as post212
        historical = post212()['beforeCore']
    elif count in (2520, 2648):
        historical = approved()['core' if count == 2520 else 'all']['after']
    else:
        raise AssertionError('Unexpected HUD plan record count')
    start, end = (CORRECTED[count], historical) if reverse else (historical, CORRECTED[count])
    if pin(rows) != start:
        raise AssertionError('Unexpected HUD plan input or record order')
    index = {row['key']: i for i, row in enumerate(rows)}
    result = list(rows)
    prefix = 'https://cpd.hud.gov/cpd-public/api/con-plans/downloads/'
    for old, new, keys in PLANS:
        source, target = (new, old) if reverse else (old, new)
        url = rows[index[keys[0]]]['url']
        path, separator, filename = url.partition('?fileName=')
        if path != prefix + source or not filename:
            raise AssertionError(keys[0])
        replacement = prefix + target + separator + filename
        for key in keys:
            i = index[key]
            row = deepcopy(rows[i])
            if row['url'] != url or row['citations'][0]['url'] != url:
                raise AssertionError(key)
            row['url'] = row['citations'][0]['url'] = replacement
            if key == keys[0]:
                if row['live'] != url:
                    raise AssertionError(key)
                row['live'] = replacement
            result[i] = row
    if pin(result) != end:
        raise AssertionError('HUD plan correction did not reproduce the reviewed records')
    return result


def apply_records(rows):
    return plan_urls(transition(rows, False), reverse=False)


def restore_records(rows):
    return transition(plan_urls(rows, reverse=True), True)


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
    from december_guide import predecessor
    data = predecessor((ROOT / 'december-evidence.html').read_text())
    assert sha256(data.encode()).hexdigest() == t['archiveAfter']
    original = data.replace(section(t) + '</main>', '</main>')
    assert render_archive(original) == data
    return original.encode()
