"""January follow-ups on the December inventory, without changing record identities."""
from copy import deepcopy
from functools import lru_cache
from urllib.parse import urljoin
from lxml import html
import json
import subprocess
from january_questions import ROOT, ORIGIN, load, data, plain

BASE = 'b0971b92af96830dba3160354674e3f6f48ef363'
NEW = {'FQ-035':'Voucher policy','Q-038':'Tucson House','Q-039':'Point-in-Time count','Q-040':'USDA repairs'}
CASITAS = 'casitas-on-park-homeownership'
HPG = 'tucson:TUC-P26-PIMA-HPG-10433-FY14-23'
USDA = 'tucson:tucson:questions-records.html#q-040'


@lru_cache(None)
def baseline(path):
    # The pre-January builders use exact content and order checks, including
    # project text, thumbnail labels and the complete December archive.
    return subprocess.check_output(['git','show',BASE+':'+path],cwd=ROOT)


def aliases(q):
    return list(dict.fromkeys(filter(None,[q['id'],q['alias'],q['legacy']])))


def citations(links):
    return [dict(label=title,url=urljoin(ORIGIN,url)) for title,url in links]


def category(rows):
    questions = {q['legacy']:q for q in load().values()}
    existing = {r['id'] for r in rows if r['category']=='questions'}
    for key, topic in NEW.items():
        if key in existing:
            continue
        q = questions[key]
        anchor = key if key=='FQ-035' else key.lower()
        target = 'questions-records.html#'+anchor
        rows.append(dict(key='FQ-035' if key=='FQ-035' else 'tucson:'+target,id=key,anchor=anchor,
                         scope='tucson',category='questions',kind='Numbered question',topics=[topic],
                         agency='Tucson & Pima County',programs=[],url=ORIGIN+target,contextUrl=ORIGIN+target,
                         links=[],sourceIds=[],raw={},metadata=[],yearEvidence=[]))
    for r in rows:
        if r['category']=='questions':
            q = questions.pop(r['id'])
            r.pop('shortSummary',None)
            r.update(title=q['title'],summary=q['paragraphs'],caveats=[q['gap']],aliases=aliases(q),
                     label=' · '.join([q['id'],q['status'],q['date']]),years=list(map(str,q['years'])),
                     yearBasis=q['period'],yearNote=q['period'],notes=plain(q['context'])+q['notes'],
                     originals=[dict(title=c['label'],url=c['url']) for c in citations(q['links'])])
            if r['scope']=='tucson':
                r['raw'] = {}
        if r['id']==CASITAS:
            c = data()['casitas']
            r.update(summary=[c['answer']],caveats=[c['limit']],years=['2027'],yearBasis='Intake through March 31, 2027',
                     yearNote='Confirm the 30-day return window with Habitat Tucson.',notes=[],metadata=[],raw={},
                     originals=[dict(title=s['label'],url=s['url']) for s in citations(c['links'][1:])])
    assert not questions


def prior_category(current):
    old = json.loads(baseline('data/category-search.json'))
    # Preserve every unrelated row. Both category and unified Search consume
    # the same current answers, after validating the previous projection.
    def unchanged(source):
        return [r for r in source['records'] if r['category']!='questions' and r['id']!=CASITAS]
    assert unchanged(current)==unchanged(old), 'Unrelated category data changed'
    expected = {q['legacy']:q for q in load().values()}
    for r in current['records']:
        if r['category']=='questions':
            q = expected.pop(r['id'])
            assert r['title']==q['title'] and r['summary']==q['paragraphs'] and r['caveats']==[q['gap']]
    assert not expected
    return old


def projects(path):
    original = html.fromstring(baseline(path).decode())
    current = html.parse(str(ROOT/path))
    assert original.xpath('//article[@id]/@id') == current.xpath('//article[@id]/@id')
    # Follow-ups are indexed by identity below, not converted into new
    # projects, financial records, grant periods or citations for prior claims.
    return original


def update_question(r, q):
    refs = citations(q['links'])
    for previous in r.get('citations',[]):
        if not previous['url'].startswith(ORIGIN) and previous['url'] not in {c['url'] for c in refs}:
            refs.append(previous)
    r.update(readerId=q['id'], recordAliases=aliases(q),title=q['title'],desc=q['answer'],limit=q['gap'],
             gapLabel=q['gapLabel'],stage=' · '.join([q['id'],q['status'],q['date']]),years=q['years'],
             period=q['period'],context=plain(q['context']),evidenceNotes=q['notes'],citations=refs,
             locator=refs[0]['label'],url=refs[0]['url'],terms=' '.join(aliases(q)+[q['answer']]+plain(q['context'])+q['notes']+r['facetValues']))
    if q['region']=='Phoenix':
        r['citations'].append(dict(label='Question tracker · '+q['alias'],url=ORIGIN+q['path']))


def sync(rows,providers):
    rows = deepcopy(rows)
    questions = load()
    old = {r['id']:r for r in rows if r['type']=='Questions'}
    assert len(old)==37
    info = data()
    for q in questions.values():
        ident = q['legacy']
        row = old.pop(ident,None)
        if row is None:
            assert ident in ('Q-038','Q-039','Q-040')
            row = dict(scope='tucson',type='Questions',id=ident,key='tucson:tucson:'+q['path'],
                       region='Tucson & Pima County',place='Tucson' if ident=='Q-038' else 'Pima County',
                       lead='',program='',live=ORIGIN+q['path'],related=[],historicalLinks=[],
                       facetValues=[NEW[ident]],filterPairs=[],filterSourceTypes=[],filterPrograms=[])
            rows.append(row)
        update_question(row,q)
    assert not old and len(rows)==len({r['key'] for r in rows})==2523
    assert len({(r['scope'],r['id']) for r in rows})==len(rows)
    c = info['casitas']
    edition = json.loads((ROOT/'_data/january-regions.json').read_text())
    recovered = {edition[key]['original']:edition[key]['url'] for key in ('elstone','milagro','amazonFlats')}
    supplements = {'SRC-099':15,'SRC-111':38,'project-pub-005':38,'project-pub-002':15,
                   'project-pub-001':9,'project-bell':37,'project-moreland':27,
                   'project-pueblo':26,'project-la-victoria-commons':24,'project-phoenix-manor':25,
                   'County FY27 Q1 memo':21,'county-funding-fy27-q1':21,'county-price-funding-2026':22,
                   'county-housing-fy27-q1-2026-11-06':21,'county-housing-funding-2026-11-08':22,
                   'housing-first-outcomes-2026':17,'county-one-stop-outcomes-2026':23,
                   'craycroft-financing-2026':13,'coc-request-2026':14}
    for r in rows:
        rid = r['id']
        if rid == CASITAS:
            r.update(desc=c['answer'],limit=c['limit'],years=[2027],period='Applications through March 31, 2027',
                     citations=citations(c['links'][1:]),stage='Homeownership applications · 2027',
                     locator=c['links'][1][0],evidenceNotes=[],terms='Casitas on Park Habitat homeownership intake 30 days')
        if rid in supplements:
            q = questions['Q-%03d'%supplements[rid]]
            refs = citations(q['links'])
            if r['type']=='Projects' or rid in ('SRC-111','SRC-099','County FY27 Q1 memo','county-funding-fy27-q1'):
                r.update(desc=q['answer'],limit=q['gap'],period=q['period'],stage=q['date']+' · '+q['id'],
                         terms=' '.join([r['title'],r['id'],q['title'],*r['related']]),
                         evidenceNotes=plain(q['context'])+q['notes'],years=sorted(set(q['years']+r['years'])))
            else:
                r['desc']='January 1, 2027 follow-up · '+q['answer']+' '+q['gap']+'\n\nEarlier record · '+r['desc']
            r['citations'] += [ref for ref in refs if ref['url'] not in {x['url'] for x in r['citations']}]
            r['citations'].append(dict(url=ORIGIN+q['path'],label=q['id']+' · '+q['title']))
            r['related']=list(dict.fromkeys(r['related']+[q['legacy']]))
        if rid in ('TUC-A24-ANGELS-2026','TUC-A24-SISTER-JOSE-FY26'):
            note = info['providers']['ORG-AZ-HABITAT-TUC' if 'ANGELS' in rid else 'ORG-AZ-SISTER-JOSE']
            r['desc'] += '\n\nJanuary 1, 2027 follow-up · '+' '.join(note['paragraphs'])
            r['citations'] += citations(note['links'])
        if rid=='SRC-065':
            r['limit'] += ' January 1, 2027 · The earlier URL returned 404. The City’s December 22, 2025 notice, p. 1, is available in its environmental review archive.'
        if rid=='TUC-PIT-REPORT':
            r['desc'] += ' Pima County’s preliminary count fell from 2,218 in 2025 to 2,130 in 2026, down 88. '+questions['Q-039']['answer']
            r['citations'] += citations(questions['Q-039']['links'])
            r['related'].append('Q-039')
        if rid=='PHX-PIT-REPORT':
            r['desc'] += ' Maricopa County counted 9,734 in 2025 and 9,726 in 2026. Sheltered counts rose from 4,527 to 5,159 while unsheltered counts fell from 5,207 to 4,567.'
        for ref in [r,*r.get('citations',[]),*r.get('extraSources',[])]:
            original = ref.get('url')
            if original in recovered:
                ref['url'] = recovered[original]
                r['historicalLinks']=list(dict.fromkeys(r.get('historicalLinks',[])+[original]))
                if original == edition['milagro']['original']:
                    r['limit'] += ' The August 15, 2025 City article is archived. Its original URL returned 404 on January 1, 2027.'
    records = {r['key']:r for r in rows}
    assert USDA in records and records[USDA]['id']=='Q-040'
    if providers is not None:
        accountability = providers['accountability']
        ix = accountability['questionIndex']
        for key,entry in ix.items():
            q = questions[records[key]['readerId']]
            entry.update(status=q['status'],needed=q['gap'],tracker=ORIGIN+q['path'])
        # Connect the request to the County once. This is an inquiry, not
        # another grant, payment or outcome in the relationship inventory.
        edge, = [k for k in accountability['byRelationship'] if k.startswith('ORG-AZ-PIMA|'+HPG+'|')]
        assert not accountability['byRelationship'][edge]['questions']
        accountability['byRelationship'][edge]['questions']=[USDA]
        ix[USDA]=dict(id='Q-040',status='Partially answered · December 31, 2026',
                       needed=questions['Q-040']['gap'],tracker=ORIGIN+'questions-records.html#q-040')
        for key,view in accountability['byRelationship'].items():
            if ':'+CASITAS+'|' in key:
                view.update(period='Applications through March 31, 2027', note=c['profile'])
                entry = next(x for x in providers['links'] if x['record']=='tucson:tucson:'+CASITAS)
                entry['assignment'].update(period=view['period'],note=view['note'])
        providers['followups']=info
        notice_links([{'citations':providers['roleSources']['tucson:project-pub-003']}], ['milagro'])
    return rows


def question_labels(passages, rows):
    for row in rows:
        if row['type'] != 'Questions':
            continue
        for section in passages['extensions'].get(row['key'], {}).get('sections', []):
            if '/evidence.html#q-' in section['url'] or '#county-questions-title' in section['url']:
                section['terms'] = (section['terms'] + ' ' + section['label']).strip()
                prefix = 'Evidence crosswalk · ' if '/evidence.html' in section['url'] else ''
                section['label'] = prefix + row['readerId'] + ' · ' + row['title']


def verify_page(path):
    pins = json.loads((ROOT/'_data/january-page-pins.json').read_text())
    from hashlib import sha256
    data = (ROOT/path).read_bytes()
    if path in {'questions-records.html','phoenix/records.html','phoenix/questions.html'}:
        prefix = '../' if path.startswith('phoenix/') else ''
        marker = b'<span>Across both regions</span>'
        revised = marker + f'<a href="{prefix}reports/2026-year-end.html">HAP 2026 Year-End Report</a>'.encode()
        assert data.count(revised) == 1, ('Missing or duplicated 2026 report entry', path)
        from site_menu import motto_versions
        data = motto_versions(data.replace(revised, marker), historical=True)
    assert sha256(data).hexdigest()==pins[path], 'January page changed: '+path


def notice_links(items, keys, *, before=False):
    """Map only independently matched sources, retaining historical input for the pinned replay."""
    edition = json.loads((ROOT/'_data/january-regions.json').read_text())
    refs = [ref for item in items for ref in item.get('citations', [])]
    for key in keys:
        old, current = (edition[key][field] for field in ('original', 'url'))
        source, destination = (current, old) if before else (old, current)
        ref, = [r for r in refs if r['url'] == source]
        ref['url'] = destination


def supplemental_sources(approved):
    extra = deepcopy(approved)
    notice_links([{'citations': extra['tucson:project-pub-003']}], ['milagro'])
    return extra
