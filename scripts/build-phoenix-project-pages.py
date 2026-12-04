#!/usr/bin/env python3
"""Build project files and correction history from reviewed, existing public evidence."""
from pathlib import Path
from html import escape, unescape
from urllib.parse import urlsplit, urlunsplit
from datetime import date
import json
import posixpath
import re
from city_layout import apply as city_layout
from importlib import import_module

pages = import_module('build-phoenix-connections')
ROOT = Path(__file__).resolve().parents[1]


def rebase(output, filename):
    """The shared shell renders in /phoenix; nested files keep the same targets."""
    target = posixpath.dirname('phoenix/' + filename)
    if target == 'phoenix':
        return output

    def replace(match):
        attr, raw = match.groups()
        url = urlsplit(unescape(raw))
        if url.scheme or url.netloc or raw.startswith(('#', '/')):
            return match.group(0)
        path = posixpath.relpath(posixpath.normpath(posixpath.join('phoenix', url.path)), target)
        return f'{attr}="{escape(urlunsplit((url.scheme, url.netloc, path, url.query, url.fragment)), quote=True)}"'

    return re.sub(r'(href|src)="([^"]*)"', replace, output)


def record_panel(record):
    paragraphs = ''.join(f'<p>{escape(p)}</p>' for p in record['summary'])
    context = ''.join(f'<p>{escape(p)}</p>' for p in record['context'] if not p.startswith(record['id']))
    limits = ''.join(f'<p>{escape(p)}</p>' for p in record['limitations'])
    return f'<div class="project-record" data-origin-record="{escape(record["id"])}"><span class="label">{escape(" · ".join(record["labels"]))}</span>{paragraphs}<div class="claim-meta">{context}</div><div class="connection-limit">{limits}</div><a href="records.html#{escape(record["id"])}">Read the indexed finding · {escape(record["id"])}</a></div>'


def build_project(spec, records, sources):
    scope = records[spec['scope_record_id']]
    record_ids = [scope['id'], *[phase['record_id'] for phase in spec['phases']]]
    assert all(rid in records for rid in record_ids)
    citations = []
    seen = set()
    for rid in record_ids:
        for citation in records[rid]['citations']:
            key = (citation['url'], citation['locator'])
            if key in seen:
                continue
            seen.add(key)
            citations.append(f'<li><a href="{escape(citation["url"], quote=True)}">{escape(citation["title"])}</a><p>{escape(citation["locator"])}</p><span>{escape(" · ".join(citation["source_ids"]))}</span></li>')
    source_keys = {
        'council_june': 'PHX-EXT-PROJECT-002', 'earlier': 'PHX-EXT-PROJECT-004',
        'ceiling': 'PHX-EXT-PROJECT-003', 'ida': 'PHX-EXT-PROJECT-114',
        'arpa': 'PHX-EXT-PROJECT-005', 'adoption': 'PHX-EXT-PROJECT-001',
        'credits': 'PHX-N19-03-01', 'trust': 'PHX-N19-03-02', 'agency': 'PHX-CITY-010',
    }
    links = {
        key: f'<a href="{escape(sources[sid]["url"], quote=True)}">{escape(sources[sid]["title"])}</a>'
        for key, sid in source_keys.items()
    }
    template = (ROOT / '_data/moreland_project_brief.html').read_text()
    body = template.format(citations=''.join(citations), scope_limits=escape(spec['limits']),
                           record_panels=''.join(record_panel(records[rid]) for rid in record_ids),
                           **links)
    output = pages.shell(spec['filename'], spec['title'], spec['intro'], body)
    banner = '<div class="city-page-banner" aria-hidden="true"><img src="../assets/arizona-landscape.webp" width="1983" height="793" alt="" decoding="async"></div>'
    output = output.replace('</header>', '</header>' + banner, 1)
    output = output.replace('</head>', '<link rel="stylesheet" href="../assets/phoenix-project-file.css"><script src="../assets/phoenix-project-file.js" defer></script></head>')
    (ROOT / 'phoenix' / spec['filename']).write_text(city_layout(rebase(output, spec['filename']), 'phoenix/' + spec['filename']))


def validate_corrections(log, records, sources):
    seen = set()
    for entry in log['entries']:
        required = ['id', 'published_on', 'record_ids', 'previous_statement', 'corrected_statement', 'reason', 'source_ids', 'previous_reference_url']
        assert all(entry.get(field) for field in required), 'A correction requires its date, both statements and evidence'
        assert entry['id'] not in seen
        seen.add(entry['id'])
        date.fromisoformat(entry['published_on'])
        assert set(entry['record_ids']) <= set(records)
        assert set(entry['source_ids']) <= set(sources)
        assert urlsplit(entry['previous_reference_url']).scheme == 'https'


def build_corrections(log, records, sources):
    validate_corrections(log, records, sources)
    entries = []
    for entry in sorted(log['entries'], key=lambda e: (e['published_on'], e['id']), reverse=True):
        citations = ''.join(f'<li><a href="{escape(sources[sid]["url"], quote=True)}">{escape(sources[sid]["title"])}</a> · {escape(sid)}</li>' for sid in entry['source_ids'])
        entries.append(f'<article id="{escape(entry["id"])}" class="correction-entry"><p><time datetime="{escape(entry["published_on"])}">{escape(entry["published_on"])}</time></p><h2>Published correction</h2><h3>Earlier statement</h3><p>{escape(entry["previous_statement"])}</p><h3>Corrected statement</h3><p>{escape(entry["corrected_statement"])}</p><h3>Why it changed</h3><p>{escape(entry["reason"])}</p><a href="{escape(entry["previous_reference_url"], quote=True)}">Read the preserved earlier version</a>{pages.record_links(entry["record_ids"], records)}<ul>{citations}</ul></article>')
    empty = '<section class="correction-empty"><h2>No correction entries are recorded in this log yet.</h2><p>This describes the log, not the verification status of every finding or the absence of earlier edits. Unresolved source differences remain visible in the comparisons and questions.</p></section>'
    body = f'<div class="wrap project-file"><section class="project-file-section"><h2>What belongs in this history?</h2><p>When a supported correction changes a published finding, an entry preserves the earlier statement, the corrected statement, the reason, the evidence and the publication date. A layout improvement or an unexplained source discrepancy is not a correction.</p><p><a href="comparisons.html">Read the unresolved source comparisons</a> · <a href="questions.html">Explore the evidence still needed</a></p></section>{"".join(entries) if entries else empty}</div>'
    output = pages.shell('corrections.html', 'Corrections & change history', 'Follow documented changes to Phoenix findings, with earlier statements and supporting evidence preserved.', body)
    output = output.replace('</head>', '<link rel="stylesheet" href="../assets/phoenix-project-file.css"></head>')
    (ROOT / 'phoenix/corrections.html').write_text(city_layout(output, 'phoenix/corrections.html'))


def build():
    index = json.loads((ROOT / 'data/phoenix-records.json').read_text())
    connections = json.loads((ROOT / 'data/phoenix-connections.json').read_text())
    records = {r['id']: r for r in index['records']}
    sources = {s['id']: s for s in index['sources']}
    for spec in connections['project_details']:
        build_project(spec, records, sources)
    log = json.loads((ROOT / 'data/phoenix-corrections.json').read_text())
    build_corrections(log, records, sources)
    print(f'Built {len(connections["project_details"])} project file and a history with {len(log["entries"])} documented corrections.')


if __name__ == '__main__':
    build()
