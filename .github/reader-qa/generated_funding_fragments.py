"""Resolve only source-verified Phoenix funding anchors rendered by the existing UI."""
from copy import deepcopy
import json
from pathlib import Path
from urllib.parse import unquote, urlsplit
from lxml import html

TARGET = 'phoenix/records.html'
ASSETS = ['assets/phoenix-funding-data.js', 'assets/phoenix-funding-match.js', 'assets/phoenix-funding.js']

def funding_records(root):
    root = Path(root).resolve()
    page = root / TARGET
    doc = html.parse(str(page))
    assert len(doc.xpath('//*[@id="phx-explorer"]')) == 1, 'One funding renderer mount required'
    assert len(doc.xpath('//*[@class="record-views" or contains(concat(" ", @class, " "), " record-views ")]//button[@data-view="funding"]')) == 1
    scripts = []
    for src in doc.xpath('//script/@src'):
        url = urlsplit(src)
        if not url.scheme and not url.netloc:
            scripts.append(((page.parent / unquote(url.path)).resolve()).relative_to(root).as_posix())
    for asset in ASSETS:
        assert scripts.count(asset) == 1 and (root / asset).is_file(), 'Existing funding renderer/data/matcher required'
    assert scripts.index(ASSETS[0]) < scripts.index(ASSETS[2])
    raw = json.loads((root / '_data/phoenix_funding.json').read_text())
    expected = deepcopy(raw)
    for row in expected['rows']:
        source = expected['documents'][row['source']]
        row['url'] = source['url'] + row.pop('fragment', '')
        row['aliases'] = source.get('aliases', '')
    del expected['documents']
    text = (root / ASSETS[0]).read_text()
    prefix = 'window.PHXFunding = '
    assert text.startswith(prefix) and text.endswith(';\n'), 'Recognized generated funding data required'
    actual = json.loads(text[len(prefix):-2])
    assert actual == expected, 'Every generated funding field must match its authored source'
    ids = [row['id'] for row in actual['rows']]
    assert len(ids) == len(set(ids)), 'Generated funding IDs must be unique'
    assert all(isinstance(i, str) and i and not any(c.isspace() for c in i) for i in ids)
    return {row['id']: row for row in actual['rows']}

def resolves_generated_fragment(root, destination, fragment):
    root = Path(root).resolve()
    if Path(destination).resolve() != root / TARGET:
        return False
    if html.parse(str(destination)).xpath('//*[@id=$id]', id=fragment):
        return False  # Existing static anchors stay on the ordinary strict path.
    return fragment in funding_records(root)

def referenced_targets(root):
    root = Path(root).resolve()
    records = funding_records(root)
    targets = {}
    for path in sorted((root / 'phoenix').rglob('*.html')):
        for href in html.parse(str(path)).xpath('//a/@href'):
            url = urlsplit(href)
            if url.scheme or url.netloc or not url.fragment:
                continue
            dest = (path.parent / unquote(url.path)).resolve() if url.path else path
            if dest != root / TARGET:
                continue
            fragment = unquote(url.fragment)
            if html.parse(str(dest)).xpath('//*[@id=$id]', id=fragment):
                continue
            assert fragment in records, ('Broken generated fragment', str(path.relative_to(root)), href)
            target = targets.setdefault(fragment, {'id': fragment, 'path': TARGET, 'record': records[fragment], 'references': []})
            reference = {'source_path': path.relative_to(root).as_posix(), 'href': href}
            if reference not in target['references']:
                target['references'].append(reference)
    return list(targets.values())

if __name__ == '__main__':
    print(json.dumps(referenced_targets(Path(__file__).resolve().parents[2]), ensure_ascii=False))
