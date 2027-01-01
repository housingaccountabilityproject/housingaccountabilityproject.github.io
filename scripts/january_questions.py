"""One set of public answers for the regional registers, records and Search."""
from html import escape
import json
from pathlib import Path
import re
from urllib.parse import urljoin
from lxml import html

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'https://housingaccountabilityproject.org/'
EXTRA = {'county':'Pima County', 'price':'PRICE', 'pit':'Point-in-Time count', 'usda':'USDA repairs'}
STYLE = 'assets/january-questions.css'


def data(root=ROOT):
    return json.loads((root / '_data/january-records.json').read_text())


def links(items):
    return ' · '.join(f'<a href="{escape(url)}">{escape(label)}</a>' for label, url in items)


def load(root=ROOT):
    questions = json.loads((root / '_data/january-questions.json').read_text())
    assert list(questions) == [f'Q-{n:03}' for n in range(1,41)]
    assert len({q['legacy'] for q in questions.values()}) == 40
    assert sum(q['region']=='Phoenix' for q in questions.values()) == 13
    for key, q in questions.items():
        assert key == q['id'] and q['paragraphs'] and q['gap'] and q['links']
        assert all(url.startswith(('https://','/')) and not url.startswith('//') for _,url in q['links'])
        q['answer'] = ' '.join(q['paragraphs'])
        q['source'] = paragraphs(q['notes']) + '<p class="question-links">' + links(q['links']) + '</p>'
    return questions


def paragraphs(parts):
    return ''.join('<p>'+escape(t)+'</p>' for t in parts)


def plain(parts):
    result = []
    for x in parts:
        node = html.fromstring(x)
        if node.xpath('.//table'):
            for tr in node.xpath('.//tbody/tr'):
                name, printed, calculated = tr.xpath('td/text()')
                result.append(f'{name} · Printed ${printed} · Recalculated ${calculated}')
        else:
            result.append(' '.join(' '.join(node.itertext()).split()))
    return result


def local(body, depth=0):
    return body.replace('href="/','href="' + '../'*depth)


def source_note(q, depth=0):
    label = 'Evidence and conflicting quarter dates' if q['id']=='Q-040' else 'Evidence &amp; source notes'
    content = local(q['source'],depth)
    if q['id'] == 'Q-038':
        content = content.replace('<p>', '<p id="FQ-049" tabindex="-1">', 1)
    return f'<details class="question-sources"><summary>{label}</summary>{content}</details>'


def style(page, depth=0):
    tag = '<link rel="stylesheet" href="'+'../'*depth+STYLE+'">'
    page = page.replace(tag, '')
    layout = '<link rel="stylesheet" href="'+'../'*depth+'assets/city-layout.css'
    marker = layout if layout in page else '</head>'
    return page.replace(marker,tag+marker,1)


def article(q, earlier):
    key = q['id']
    anchor = key.lower()
    aliases = [key]
    group = key in ('Q-021','Q-022','Q-023')
    if q['legacy'] != key and not group:
        aliases += [q['legacy']]
    if q['alias'] and key != 'Q-038':
        aliases.append(q['alias'])
    alias = ''.join(f'<span id="{i}"></span>' for i in aliases)
    if key=='Q-021':
        alias += '<span id="county-questions-title"></span>'
    label = key + (' · '+q['legacy'] if q['legacy'].startswith('FQ-') else '')
    if key == 'Q-038':
        # The certificate inquiry links to the broader, existing follow-up.
        assert q['alias'] == 'FQ-049' and 'FQ-049' in q['notes'][0]
        label += ' · <a href="#FQ-049">FQ-049</a>'
    elif q['alias']:
        label += ' · '+q['alias']
    reference = ''
    if int(key[2:])<=20:
        reference = f'<a class="question-index" href="evidence.html#{anchor}">Evidence index · {key}</a>'
    start = end = ''
    if group:
        panel = ' class="reader-callout"' if key=='Q-023' else ''
        start = f'<div id="{q["legacy"]}"{panel}>'
        end = '</div>'
    prior = ''
    if earlier:
        prior = '<details class="question-history"><summary>Earlier published record</summary>'+earlier+'</details>'
    return f'''<article id="{anchor}" class="card january-question" data-catalog-entry data-group="{q['group']}" data-reader-id="{key}">
{alias}<p class="meta"><strong>{label}</strong> · {q['status']} · {q['date']}</p>
<h3>{escape(q['title'])}</h3>{start}{paragraphs(q['paragraphs'])}
<div class="question-gap"><strong>{q['gapLabel']}</strong><p>{escape(q['gap'])}</p></div>
{local(''.join(q['context']))}{source_note(q)}{end}{reference}{prior}</article>'''


def render_tucson(root, questions):
    target = root/'questions-records.html'
    text = target.read_text()
    earlier = {}
    # The original notes stay with their bookmarks. Subsequent builds only
    # replace the current copy, including when December's generator ran again.
    start = '<!-- JANUARY REGISTER -->'
    end = '<!-- END JANUARY REGISTER -->'
    if start in text:
        for key, body in re.findall(r'data-reader-id="(Q-\d+)">(.*?)</article>\n?', text, re.S):
            _, sep, contents = body.partition('<details class="question-history"><summary>Earlier published record</summary>')
            if sep:
                earlier[key] = contents.removesuffix('</details>')
    else:
        page = html.fromstring(text)
        for key,q in questions.items():
            if q['region']!='Tucson' or int(key[2:])>37:
                continue
            anchor = q['legacy'] if int(key[2:])>20 else key.lower()
            node = page.get_element_by_id(anchor)
            for child in node.xpath('.//*[@id="county-questions-title"]'):
                del child.attrib['id']
            for child in node.xpath('.//article'):
                child.tag = 'div'
            earlier[key] = ''.join(html.tostring(child,encoding='unicode') for child in node)
        text = re.sub(r'<section aria-labelledby="catalog-title">.*?(?=<section id="review-2026-11-06")',start+end+'\n', text, flags=re.S)
        text = re.sub(r'<section id="county-price-records-2026">.*?</section>','',text,flags=re.S)
        text = text.replace('These 20 publicly indexed questions are not the full internal research backlog, allegations, or records requests known to have been sent. A question&#39;s research status is not an agency response.', 'The 27 Tucson and Pima County questions separate documented facts from open issues. A question alone does not imply wrongdoing or a submitted request.')
    text = re.sub(r'<!-- DEC17 QUESTION START -->.*?<!-- DEC17 QUESTION END -->','',text,flags=re.S)
    assert len(earlier)==24 and text.count(start)==text.count(end)==1
    topics = dict(cdbg='CDBG', home='HOME', esg='ESG', caper='CAPER', pbv='PBV / HCV', hcv='HCV',
                  coc='CoC', bonds='Bond Financing', projects='Projects', hopwa='HOPWA', **EXTRA)
    options = ''.join(f'<option value="{k}">{v}</option>' for k,v in topics.items())
    cards = '\n'.join(article(q,earlier.get(k)) for k,q in questions.items() if q['region']=='Tucson')
    register = f'''<section aria-labelledby="catalog-title" class="january-register"><h2 id="catalog-title">Questions we’re following</h2>
<p>27 Tucson &amp; Pima County questions · <a href="phoenix/questions.html">13 Phoenix &amp; Maricopa County questions</a> · <a href="search.html#questions">Search all 40</a></p>
<div class="toolbar"><div class="search"><label for="catalog-search">Search Questions &amp; Records Tracker</label><input id="catalog-search" type="search" placeholder="Number, program, project or amount"></div><div class="select-field"><label for="catalog-filter">Filter by Topic</label><select id="catalog-filter"><option value="">All Topics</option>{options}</select></div></div>
<p id="catalog-count" class="counter" role="status" aria-live="polite">Showing 27 questions.</p><div class="grid">{cards}</div><p class="empty" id="catalog-empty" hidden>No matching records. Try a different term or choose All topics.</p></section>'''
    text = text.split(start)[0]+start+register+end+text.split(end)[1]
    pima = data(root)['providers']['ORG-AZ-PIMA']
    hud = questions['Q-005']['context'][1]
    body = f'''<div class="card" id="pima-hpg"><h3>{pima['title']}</h3>{paragraphs(pima['paragraphs'])}
<p><a href="#q-040">Evidence and quarter dates</a> · <a href="search.html#provider=ORG-AZ-PIMA&amp;view=questions">Pima County profile</a> · <a href="december-evidence.html#TUC-P26-PIMA-HPG-10433-FY14-23">Earlier USDA grants, FY2014–23</a></p></div>
<div class="card"><h3>HUD records request · January 1, 2027 follow-up</h3>{hud}<a href="#q-005">Q-005 · Tucson’s report</a></div>'''
    header = '<h2 id="record-request">Public Records-Request Activity</h2>'
    text = re.sub(r'<!-- REQUEST UPDATE -->.*?<!-- END REQUEST UPDATE -->','',text,flags=re.S)
    text = text.replace(header,header+'<!-- REQUEST UPDATE -->'+body+'<!-- END REQUEST UPDATE -->')
    # Keep the November status as written, under its own date.
    match = re.search(r'<!-- END REQUEST UPDATE -->(<div class="card"><p class="meta">PROJECT RESEARCH REQUEST.*?</div></div>)',text,re.S)
    if match:
        text = text.replace(match[0],'<!-- END REQUEST UPDATE --><details class="question-history"><summary>Earlier entry · November 3, 2026</summary>'+match[1]+'</details>')
    target.write_text(style(text))


def phoenix_records(rows, questions):
    lookup = {q['legacy']:q for q in questions.values() if q['region']=='Phoenix'}
    for row in rows:
        if row['id'] not in lookup:
            continue
        q = lookup.pop(row['id'])
        row.update(title=q['title'], aliases=[q['id'], q['alias']],
                   labels=[f"{q['id']} · {q['alias']} · {q['status']} · {q['date']}"],
                   summary=q['paragraphs']+plain(q['context']), limitations=[q['gap']],
                   context=[q['period'],*q['notes']], access_links=[
                       dict(title=label,url=('../'+url[1:] if url.startswith('/') else url))
                       for label,url in q['links']])
    assert not lookup


def archive_notes(root, page):
    for anchor, org in [('TUC-A24-ANGELS-2026','ORG-AZ-HABITAT-TUC'),('TUC-A24-SISTER-JOSE-FY26','ORG-AZ-SISTER-JOSE')]:
        note = data(root)['providers'][org]
        extra = '<details><summary>Check the source totals</summary>'+paragraphs(note['paragraphs'][1:])+'</details>' if 'SISTER' in org else paragraphs(note['paragraphs'][1:])
        followup = f'''<aside class="january-followup" data-provider="{org}"><h3>January 1, 2027 · {note['title']}</h3>{paragraphs(note['paragraphs'][:1])}{extra}<p>{links(note['links'])} · <a href="search.html#provider={org}">Provider profile</a></p></aside>'''
        page = re.sub(fr'<aside class="january-followup" data-provider="{org}">.*?</aside>','',page,flags=re.S)
        prefix, marker, tail = page.partition('id="'+anchor+'"')
        assert marker
        page = prefix + marker + tail.replace('</article>',followup+'</article>',1)
    return style(page)
