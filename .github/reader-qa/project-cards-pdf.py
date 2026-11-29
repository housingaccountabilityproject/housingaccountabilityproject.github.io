"""Inspect actual printed records and their clickable annotations inside record boundaries."""
import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path
from urllib.parse import urljoin
import pymupdf

surface, title, filename = sys.argv[1:]
fixture = json.loads(Path(__file__).with_name('project-cards-r5.json').read_text())[surface]
origin = 'https://housingaccountabilityproject.org/' + surface
def compact(text):
    text = unicodedata.normalize('NFKC', text).replace('\u00ad', '').replace('\u200b', '')
    return re.sub(r'\s+', '', text).casefold()

report = {'file': Path(filename).name, 'sha256': hashlib.sha256(Path(filename).read_bytes()).hexdigest(), 'cards': {}}
with pymupdf.open(filename) as doc:
    assert compact(title) in compact(doc[0].get_text()), title
    assert 'fullevidence·allmatches' in compact(doc[0].get_text())
    rows, links = [], []
    for page in doc:
        for block in page.get_text('dict')['blocks']:
            for line in block.get('lines', []):
                text = ''.join(s['text'] for s in line['spans'])
                if text.strip():
                    box = pymupdf.Rect(line['bbox'])
                    assert box.x0 >= -1 and box.y0 >= -1 and box.x1 <= page.rect.width+1 and box.y1 <= page.rect.height+1, (page.number+1,text,box)
                    rows.append(((page.number,box.y0),text))
        for link in page.get_links():
            if link.get('uri'):
                links.append(((page.number,link['from'].y0),link['uri']))
    ids = fixture['order']
    starts = []
    for key in ids:
        matches = [p for p,t in rows if compact(t)==compact('Record ID: '+key)]
        assert len(matches)==1,(key,matches)
        starts.append(matches[0])
    assert starts == sorted(starts)
    starts.append((len(doc),0))
    for i,key in enumerate(ids):
        if key not in fixture['cards']:
            continue
        expected = fixture['cards'][key]
        lo,hi = starts[i:i+2]
        section = compact(' '.join(t for p,t in rows if lo<=p<hi))
        urls = {u for p,u in links if lo<=p<hi}
        required = {u for _,u in expected['links'][1:]} | {urljoin(origin,'#'+key)}
        assert urls == required, (key,'missing',required-urls,'extra',urls-required)
        for u in urls:
            section = section.replace('('+compact(u)+')','')
        for text in [expected['title'],*expected['fields'],*expected['paragraphs'],*expected['summaries'],
                     *expected['other'],*[label for label,_ in expected['links'][1:]]]:
            assert compact(text) in section, (key,'missing printed text',text)
        report['cards'][key] = {'first_page':lo[0]+1,'destinations':sorted(urls)}
    report['pages'] = len(doc)
Path(filename+'.audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(f"{report['file']}: {report['pages']} pages, {len(report['cards'])} selected records verified")
