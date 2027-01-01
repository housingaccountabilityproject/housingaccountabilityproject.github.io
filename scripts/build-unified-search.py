#!/usr/bin/env python3
"""Build the unified public search projection from the published site inventories."""
from pathlib import Path
from urllib.parse import urljoin, urlparse, quote
from collections import Counter
from provider_registry import project as project_providers
import json,re
from lxml import html
ROOT=Path(__file__).resolve().parents[1]
SITE='https://housingaccountabilityproject.org/'
def load(name): return json.loads((ROOT/name).read_text())
def clean(v):
    if isinstance(v,list): return ' '.join(clean(x) for x in v)
    if isinstance(v,dict): return ' '.join(clean(x) for x in v.values())
    return str(v or '').strip()
def safe(v):
    # Omit sentences pairing a draft with an amount: do not surface tentative figures.
    return ' '.join(s for s in re.split(r'(?<=[.!?])\s+',clean(v)) if not (re.search(r'\bdraft\b',s,re.I) and re.search(r'(?:\$\s*[\d,]|\b\d[\d,]*\s*(?:units|apartments|households|homes|people|%|percent)\b|\(\d+\s+CDBG)',s,re.I)))
def absolute(u,base=SITE): return urljoin(base,u or '')
def textnode(n,selector):
    found=n.xpath(selector);return ' '.join(' '.join(e.itertext()).strip() if hasattr(e,'itertext') else str(e).strip() for e in found).strip()
def mk(scope,id,typ,title,place='',period='',years=None,stage='',lead='',desc='',limit='',url='',locator='',live='',related=None,terms='',program='',key=''):
    return dict(scope=scope,id=id,type=typ,region=('Tucson & Pima County' if scope=='tucson' else 'Phoenix & Maricopa County'),title=safe(title),place=safe(place),period=safe(period),years=years or [],stage=safe(stage),lead=safe(lead),desc=safe(desc),limit=safe(limit),url=url,locator=safe(locator),live=live,related=related or [],terms=safe(terms),program=safe(program),key=key or scope+':'+id)
rows=[]; omitted=[]
import january_search
category_data=january_search.prior_category(load('data/category-search.json'))
source=category_data['records']
periods={x['scope']+':'+x['id']:x for x in load('data/funding-browser-periods.json')['records']}
for r in source:
    if r['category'] not in ('funding','questions','sources','updates'): continue
    originals=r.get('originals',[]); external=[x for x in originals if urlparse(x.get('url','')).hostname not in (None,'housingaccountabilityproject.org','housingaccountabilityproject.github.io')]
    original=({'url':r['correctedSourceUrl'],'title':'Corrected official source'} if r.get('correctedSourceUrl') else (external or originals or [{'url':r['url'],'title':'Published HAP record'}])[0])
    typ={'funding':'Funding','questions':'Questions','sources':'Sources','updates':'Updates'}[r['category']]
    scopes=r.get('regionalScopes',[r['scope']])
    for scope in scopes:
        period=r.get('programPeriod',{}).get('label') or r.get('yearNote') or r.get('yearBasis') or 'Period not established'
        rawsummary=' '.join(r.get('summary',[])); lead=rawsummary if r.get('tucsonFunding') else ''
        rows.append(mk(scope,r['id'],typ,r['title'],r.get('place') or r.get('agency',''),period,[int(y) for y in (r.get('programPeriod',{}).get('years',[]) if r['category']=='funding' else r.get('years',[])) if str(y).isdigit()],r.get('label') or r.get('kind',''),lead,rawsummary,r.get('caveats',[]),original.get('url',''),original.get('title',''),r['url'],r.get('sourceIds',[]),' '.join(map(clean,[r.get('aliases',[]),r.get('notes',[]),r.get('metadata',[]),r.get('topics',[])])), ' · '.join(r.get('programs',[])),scope+':'+r['key']))
# Source register includes official documents referenced by other Phoenix records.
p=load('data/phoenix-records.json');existing={(r['scope'],r['id']) for r in rows}
# The dated overview appendix remains available for historical bookmarks. Source
# cards in the canonical Phoenix records browser carry the same notes and links.
overview_source_ids={n.get('id').removeprefix('source-') for n in html.parse(str(ROOT/'phoenix/index.html')).xpath('//*[@id="sources"]//li[starts-with(@id,"source-")]')}
canonical_source_ids={n.get('id').removeprefix('source-') for n in html.parse(str(ROOT/'phoenix/records.html')).xpath('//*[@id and starts-with(@id,"source-")]')}
assert overview_source_ids <= canonical_source_ids

for s in p['sources']:
    if ('phoenix',s['id']) in existing: continue
    meta=s.get('metadata',{}); years=[int(y) for y in meta.get('reporting_years',[]) if str(y).isdigit()]
    rows.append(mk('phoenix',s['id'],'Sources',s['title'],meta.get('agency',''),meta.get('date_basis',''),years,'Official source','',s.get('note',''),'Source metadata and any limits remain attached to the linked HAP record.',s['url'],s.get('note',''),absolute(('records.html#source-'+s['id']) if s['id'] in overview_source_ids else s.get('page_url',''),SITE+'phoenix/'),[],clean(meta),clean(meta.get('programs',[]))))
# The funding register contains official source IDs that are not in the 69-row narrative crosswalk.
for sid, item in load('_data/tucson_funding.json')['sources'].items():
    if ('tucson',sid) in existing: continue
    rows.append(mk('tucson',sid,'Sources',item['title'], 'Tucson / Pima County', 'See source for period', [], 'Official source', '', 'Published funding source document.', item.get('limit','Follow the related funding record for the exact row or cell and measure.'), item['url'], item['title'], item['url']))
# Phoenix's public funding explorer has a distinct detailed register.
funding=load('_data/phoenix_funding.json')
for row in funding['rows']:
    doc=funding['documents'][row['source']]
    raw=row.get('amount','')
    try:
        from decimal import Decimal
        amount=Decimal(str(raw))
        display=('$'+format(amount,',.2f')) if amount%1 else ('$'+format(amount,',.0f'))
    except Exception: display=''
    href=doc['url']
    if row.get('fragment'): href += row['fragment'] if row['fragment'].startswith('#') else '#'+row['fragment']
    record=mk('phoenix',row['id'],'Funding',row['program']+' · '+row['period'],row['area'],row['period']+' · '+row.get('basis','')+((' · Grant FY'+str(row['grantYear'])) if row.get('grantYear') else ''),[int(row['year'])] if str(row.get('year','')).isdigit() else [],row['stage'],display,row.get('summary') or row.get('detail',''),row.get('note',''),href,row.get('locator',''),SITE+'phoenix/records.html#'+row['id'],[row['source']]+[c['source'] for c in row.get('also',[])],clean([row.get('agency',''),row.get('evidence',''),doc.get('aliases','')]),row['program'])
    if row.get('reviewBatch'):
        record['period']=row['period']
        record['related']=list(dict.fromkeys(record['related']))
        record['locator']=row['source']+' · '+doc['title']+' · '+row['locator']
        if row.get('agency'):
            record['place']+=' · '+row['agency']
    record['extraSources']=[{'url':c['url'],'locator':c['locator'],'id':c['source']} for c in row.get('also',[])]
    rows.append(record)
for sid,doc in funding['documents'].items():
    if any(r['scope']=='phoenix' and r['id']==sid and r['type']=='Sources' for r in rows): continue
    rows.append(mk('phoenix',sid,'Sources',doc.get('title') or 'Funding source '+sid,'Phoenix / Maricopa County','See cited record for period',[],'Official source','','Public document referenced by the funding register.',doc.get('limit','Follow a related funding record for its exact row or cell.'),doc['url'],doc.get('title') or sid,doc['url'],[],doc.get('aliases','')))
# Published project directory cards are the project inventory; no inferred IDs.
for scope,path in [('tucson','housing-projects.html'),('phoenix','phoenix/projects.html')]:
    doc=january_search.projects(path);base=SITE+path
    for a in doc.xpath('//article[@id]'):
        rid=a.get('id'); title=textnode(a,'./h2|./h3');place=textnode(a,'.//*[contains(concat(" ",normalize-space(@class)," ")," project-record-place ")]'); status=textnode(a,'.//*[contains(concat(" ",normalize-space(@class)," ")," project-record-status ")]'); desc=textnode(a,'.//*[contains(concat(" ",normalize-space(@class)," ")," project-record-homes ")]'); limit=textnode(a,'.//*[contains(concat(" ",normalize-space(@class)," ")," project-record-limit ")]');
        links=[x for x in a.xpath('.//a[@href]') if x.get('href') and not x.get('href').startswith('#')]; official=[x for x in links if urlparse(absolute(x.get('href'),base)).hostname not in ('housingaccountabilityproject.org','housingaccountabilityproject.github.io')]
        o=official[0] if official else None
        # Do not assign source IDs to Girasol until its separate mapping is resolved.
        related=[] if 'girasol' in rid else re.findall(r'\b(?:SRC-\d+|PHX-[A-Z]+-\d+|BELL-\d+|Q-\d+)\b',' '.join(a.itertext()))
        project_text=safe(' '.join(a.itertext())); years=sorted({int(y) for y in re.findall(r'\b(?:19|20)\d{2}\b',project_text)})
        rows.append(mk(scope,rid,'Projects',title,place,'See record for dated milestones',years,status,'',desc,limit,absolute(o.get('href'),base) if o is not None else absolute('#'+rid,base),textnode(o,'.') if o is not None else 'See the public project record for its evidence',absolute('#'+rid,base),list(dict.fromkeys(related)),project_text))
# Reviewed field-specific exclusions preserve records while withholding figures
# found only in drafts. The original sources remain linked and unchanged.
review=load('_data/unified-search-review.json')
for r in rows:
    for key,value in review.get(r['id'],{}).items(): r[key]=value
    if r['scope']=='phoenix' and r['type']=='Sources' and r['id'] in ('PHX-R4-001','PHX-R4-002'):
        manor=next(x for x in p['records'] if x['id']=='PHX-WEB-028')
        assert r['id'] in manor['source_ids']
        r['related']=list(dict.fromkeys([*r['related'],manor['id']]))
    if r['scope']=='phoenix' and r['id']=='PHX-WEB-040' and r['type']=='Funding':
        r['desc'] += ' The project’s actual HOME funding year remains unestablished. The separate LIHTC award is not project spending.'
    if r['id'] in review: r['lead']=''
    annotation=periods.get(r['scope']+':'+r['id']) if r['type']=='Funding' else None
    if annotation:
        pp=annotation.get('programPeriod',{})
        # The period review is separate from council action, reporting and application dates.
        if (r['scope'],r['id']) in {('tucson','craycroft-financing-2026'),
                                   ('tucson','county-price-funding-2026'),
                                   ('phoenix','MC-HOME-WEB-001')}:
            r['desc'] += ' Funding-period evidence checked: '+annotation['review']['checked_on']+'.'
        if r['scope']=='tucson' and r['id']=='county-price-funding-2026':
            reviewed=annotation['readerExplanation']
            components=pp['periods'][1:4]
            dates=' '.join([f"{p['label']}: July 1, 2026–June 30, 2029" for p in components[:2]]+[components[2]['label']])
            r['desc']=safe(reviewed+' '+dates+' '+r['desc'])
        r['years']=[int(y) for y in pp.get('years',[]) if str(y).isdigit()]
        r['period']=safe(pp.get('label') or r['period'])
        r['notApplicable']=pp.get('status')=='not_applicable'
        r['unknownPeriod']=pp.get('status')!='not_applicable' and (not r['years'] or bool(pp.get('hasUnknownComponent')))
        if r['unknownPeriod'] and 'unknown' not in r['period'].lower(): r['period']+=' · Unknown / not established component'
        if r['id'] not in review:
            r['periodExplanation']=safe(pp.get('explanation',''))
            r['knownDates']=[safe(clean([x.get('date'),x.get('label'),x.get('explanation')])) for x in annotation.get('knownDates',[])]
        else:
            r['periodExplanation']=''; r['knownDates']=[]
    elif r['type']=='Funding': r['unknownPeriod']=not r['years']
    # Preserve available public citations and context without importing raw workbook fields.
    original=next((x for x in source if x['id']==r['id'] and x['scope']==r['scope']),None)
    if original: r['terms']+=' '+safe(urlparse(original.get('contextUrl','')).path)+' '+safe(urlparse(original.get('contextUrl','')).fragment)
    r['facetValues']=([original.get('sourceType')] if r['type']=='Sources' and original and original.get('sourceType') else (original.get('topics',[]) if r['type']=='Questions' and original else []))
    warnings={x.get('url') for x in (original or {}).get('linkWarnings',[])}
    refs=(original or {}).get('originals',[])
    r['citations']=[{'url':x['url'],'label':safe(x.get('title','Source'))} for x in refs if x.get('url') and x['url'] not in warnings]
    if r['url'] not in [x['url'] for x in r['citations']]: r['citations'].insert(0,{'url':r['url'],'label':r['locator'] or 'Source'})
    r['historicalLinks']=[x for x in warnings if x]
    draft_update=r['type']=='Updates' and bool(re.search(r'\bdraft\b',clean((original or {}).get('notes',[])),re.I))
    if draft_update: r['terms']=safe(clean([(original or {}).get('aliases',[]),(original or {}).get('topics',[])]))
    r['evidenceNotes']=[] if r['id'] in review or draft_update else [safe(x) for x in (original or {}).get('notes',[]) if safe(x)]

# Preserve the existing verified .org destination transition.
link_js=(ROOT/'assets/category-link-targets.js').read_text()
verified=set(json.loads(re.search(r'new Set\((\[.*?\])\)',link_js,re.S).group(1)))
def canonical(u):
    parsed=urlparse(u or '')
    target=parsed.path+(('#'+parsed.fragment) if parsed.fragment else '')
    return u.replace('https://housingaccountabilityproject.github.io/','https://housingaccountabilityproject.org/',1) if parsed.hostname=='housingaccountabilityproject.github.io' and target in verified else u
for r in rows:
    r['url']=canonical(r['url']);r['live']=canonical(r['live'])
    for c in r.get('citations',[]): c['url']=canonical(c['url'])
    for c in r.get('extraSources',[]): c['url']=canonical(c['url'])
# The project directory already connects these two distinct public documents to
# Girasol Three. Add the verified board results to its existing evidence card;
# the City Council file remains a separate citation, never an alias.
girasol=next(r for r in rows if r['scope']=='phoenix' and r['id']=='PHX-WEB-020')
project=next(r for r in rows if r['scope']=='phoenix' and r['id']=='project-girasol')
board='https://phoenixida.com/wp-content/uploads/2026/10/10152026-Board-of-Directors-Meeting-Results_POSTED.pdf#page=2'
assert project['url']==board
girasol['citations'].append({'url':board,'label':'Phoenix IDA · October 15, 2026 Board results · PDF p. 2, item 6'})
# When a directory card explicitly connects to an existing public record,
# reuse that record's official source if the card itself has no external link.
by_scope_id={(r['scope'],r['id']):r for r in rows}
for r in rows:
    if r['type']!='Projects' or 'girasol' in r['id'].lower(): continue
    if urlparse(r['url']).hostname not in ('housingaccountabilityproject.org','housingaccountabilityproject.github.io'): continue
    for linked_id in r['related']:
        linked=by_scope_id.get((r['scope'],linked_id))
        if linked and urlparse(linked['url']).hostname not in (None,'housingaccountabilityproject.org','housingaccountabilityproject.github.io'):
            r['url']=linked['url'];r['locator']=linked['locator'] or ('Official source for related record '+linked_id)
            r['citations'].insert(0,{'url':r['url'],'label':r['locator']})
            break
from unified_filter_metadata import apply as apply_filter_metadata
source_catalog={('tucson',x['public_id']) for x in load('data/source-register.json')['sources']}
source_catalog.update(('tucson',x) for x in load('_data/tucson_funding.json')['sources'])
source_catalog.update(('phoenix',x['id']) for x in p['sources'])
source_catalog.update(('phoenix',x) for x in funding['documents'])
apply_filter_metadata(rows,source_catalog)
# Reviewed entries use exact registered documents and the public HAP record
# references recorded alongside them; the URL rule is not widened or normalized.
from unified_filter_metadata import doc_url
reviewed=load('data/unified-source-program-review.json')
registry={s['id']:s for s in p['sources']}
public_records={r['id']:r for r in p['records']}
for r in rows:
    if r['scope']!='phoenix' or r['type']!='Sources' or r['id'] not in reviewed: continue
    item=reviewed[r['id']]; registered=registry[r['id']]
    assert item['url']==registered['url'] and item['record']==registered['metadata']['date_basis_url']
    assert r['id'] in public_records[item['linked_record_id']]['source_ids']
    assert {doc_url(c['url']) for c in r['citations']}=={doc_url(item['url'])}
    r['filterPrograms']=sorted(set(r['filterPrograms']+[item['program']]),key=str.casefold)
    for category in r['filterSourceTypes']:
        pair=[category,item['program']]
        if pair not in r['filterPairs']: r['filterPairs'].append(pair)
    r['filterPairs'].sort()
# Restore reviewed funding memberships after source classification. A program
# on a funding record need not apply to every source that the record cites.
funding_names=load('data/funding-program-names.json')
arpa='ARPA / State and Local Fiscal Recovery Funds'
program_labels={
    'Housing Choice Vouchers (HCV)':'Housing Choice Vouchers',
    'Continuum of Care (CoC)':'Continuum of Care',
    'ARPA State and Local Fiscal Recovery Funds':arpa,
    'Choice Neighborhoods Planning Grants':'Choice Neighborhoods planning',
}
for r in rows:
    if r['type']!='Funding' or r['program'] or r['filterPrograms']: continue
    key=r['key'].removeprefix(r['scope']+':')
    if key not in funding_names: continue
    names={program_labels.get(name,name) for name in funding_names[key]}
    if key=='phoenix:PHX-WEB-009':
        # Moreland I. The ARPA ceiling is in S-49424. The issuer schedule
        # covers only conduit financing, also in Council resolution 22343.
        source_ids=set(public_records[r['id']]['source_ids'])
        for sid,tag in [('PHX-EXT-PROJECT-005','arpa'),('PHX-EXT-PROJECT-003','conduit-financing'),
                        ('PHX-EXT-PROJECT-114','conduit-financing')]:
            assert sid in source_ids and tag in registry[sid]['metadata']['programs']
            assert any(doc_url(c['url'])==doc_url(registry[sid]['url']) for c in r['citations'])
        names={arpa,'Conduit financing'}
    if not names: continue
    r['filterPrograms']=sorted(names,key=str.casefold)
    r['filterPairs']=sorted([kind,name] for kind in r['filterSourceTypes'] for name in names
                            if key!='phoenix:PHX-WEB-009' or name!=arpa or kind=='Board & council records')

# The Tucson public explorer's older summary cards explicitly cite these
# website source IDs and identify their programs on the published card.
tucson_review=load('data/unified-tucson-source-program-review.json')
funding_doc=html.parse(str(ROOT/'funding-explorer.html'))
tucson_sources={r['id']:r for r in rows if r['scope']=='tucson' and r['type']=='Sources'}
tucson_funding={r['id']:r for r in rows if r['scope']=='tucson' and r['type']=='Funding'}
for sid,entries in tucson_review.items():
    r=tucson_sources[sid]
    assert len(r['citations'])==1
    for entry in entries:
        f=tucson_funding[entry['record']];program=entry['program']
        card=funding_doc.xpath('//article[@id=$id]',id=entry['record'].lower())
        assert len(card)==1
        if sid=='SRC-074':
            assert textnode(card[0],'.//h3').startswith(program+' · HUD formula allocation')
        else:
            assert card[0].get('data-group','').lower()==program.lower()
        assert sid in f['related'] and sid in ' '.join(card[0].itertext())
        if program not in r['filterPrograms']: r['filterPrograms'].append(program)
        for category in r['filterSourceTypes']:
            pair=[category,program]
            if pair not in r['filterPairs']: r['filterPairs'].append(pair)
    r['filterPrograms'].sort(key=str.casefold);r['filterPairs'].sort()
# Use each reviewed funding card's cited documents without reclassifying the
# sources or transferring a program to other records sharing the document.
for rid,entry in load('_data/unified-tucson-funding-sources.json').items():
    card=tucson_funding[rid]
    assert card['live']==SITE+'funding-explorer.html#'+rid.lower()
    assert card['filterPrograms']==entry['programs'] and not card['filterPairs']
    refs=[]
    if rid=='county-funding-fy27-q1':
        # Use the original memo preserved on the Explorer. The County's later
        # upload is a different revision. Keep the old download URLs as history.
        section=funding_doc.getroot().get_element_by_id(rid)
        for page,label in entry['pages'].items():
            href='docs/reports/one-pima-fy2027-q1-original.pdf#page='+page
            assert href in section.xpath('.//a/@href')
            refs.append({'url':absolute(href),'label':label})
        card['historicalLinks'].extend(c['url'] for c in card['citations'])
    else:
        for item in entry['sources']:
            sid=item['source']
            assert sid in card['related']
            url=tucson_sources[sid]['url'].split('#')[0]
            if 'url' in item:
                assert sid=='SRC-074' and item['url']==url.replace('/sites/dfiles/','/sites/default/files/')
                url=item['url']
            if 'page' in item: url+='#page='+str(item['page'])
            refs.append({'url':url,'label':sid+' · '+item['locator']})
    card['url']=refs[0]['url']
    card['locator']=refs[0]['label']
    card['citations']=refs
    card['filterSourceTypes']=entry['types']
    card['filterPairs']=sorted([kind,name] for kind in entry['types'] for name in entry['programs'])

# Existing Phoenix question cards contain direct official COFO certificate links.
# They support this document-type filter only; do not infer a funding program or
# alter any previously published record text, source links, or findings.
question_cards=load('_data/phoenix_question_cards.json')
for r in rows:
    if r['scope']!='phoenix' or r['type']!='Questions': continue
    known=question_cards.get(r['id'],{}).get('known','')
    if re.search(r'certificates? of occupancy',known,re.I) and re.search(r'https://pddonline\.phoenix\.gov/Search/Reports/PDDReport\?PID=289896[34]&ReportType=COFO',known,re.I):
        if 'Certificates & inspections' not in r['filterSourceTypes']: r['filterSourceTypes'].append('Certificates & inspections')
# The short Bell summary points readers to the full answer and both certificates.
bell=by_scope_id['phoenix','question-bell-06']
assert 'Certificates & inspections' in bell['filterSourceTypes']
bell['citations'].append({'url':SITE+'phoenix/questions.html#need-question-bell-06',
                          'label':'Bell · Building 1 (COFO-2501197) and Building 2 (COFO-2501198)'})
# These reviewed period citations support the four cards and their printouts.
# Append after classification so they do not create new program associations.
for rid,count in [('PHX-WEB-039',2),('PHX-WEB-040',2),('PHX-WEB-043',1),('PHX-WEB-049',1)]:
    record=by_scope_id['phoenix',rid]
    annotation=periods['phoenix:'+rid]
    assert record['type']=='Funding' and record['key']=='phoenix:'+annotation['key']
    assert annotation['review']['batch_id']=='HAP-PHX-FUNDING-YEARS-01' and annotation['review']['handoff_status']=='verified'
    evidence=annotation['programPeriod']['evidence']
    assert len(evidence)==count
    for item in evidence:
        assert item['checkedOn']=='2026-12-05' and item['url'] not in {c['url'] for c in record['citations']}
        record['citations'].append({'url':item['url'],'label':item['locator']})
# Use the same Clerk lookups and dataset note as the published Bell articles.
# Keep the original source IDs and classifications independent of lookup URLs.
for rid in ('BELL-02','BELL-06'):
    record=by_scope_id['phoenix',rid]
    access=[{'url':absolute(a['url'],SITE+'phoenix/'),'label':a['title']}
            for a in public_records[rid]['access_links']]
    if rid=='BELL-06':
        record['url']=access[0]['url']
        record['locator']=public_records[rid]['lookup_instructions']+' '+access[0]['label']
        record['citations']=access+record['citations']
    else:
        record['citations'].extend(access)
        query=by_scope_id['phoenix','PHX-EXT-PROJECT-210']
        assert access[0]['url']==absolute(registry[query['id']]['metadata']['date_basis_url'],SITE+'phoenix/')
        query['citations'].extend(access)

# Link the earlier award snapshot to the existing adjustment and its transaction.
# These are reading links only, not new rows or filter memberships.
capital=by_scope_id['phoenix','PHX-CFP-WEB-005']
adjustment=by_scope_id['phoenix','PHX-FUND-1002']
access=[{'url':absolute(a['url'],SITE+'phoenix/'),'label':a['title']}
        for a in public_records['PHX-CFP-WEB-005']['access_links']]
assert [c['url'] for c in access]==[adjustment['live'],adjustment['url']]
assert adjustment['locator'] in access[1]['label']
capital['citations'].extend(access)

# Nine reviewed public findings use their existing records and destinations.
for finding in load('data/unified-nine-findings-review.json'):
    record=public_records[finding['id']]
    assert finding['scope']=='phoenix' and finding['type']=='Funding'
    assert not any(r['scope']=='phoenix' and r['id']==finding['id'] for r in rows)
    assert finding['title']==record['title'] and finding['desc']==safe(record['summary'])
    assert finding['limit']==safe(record['limitations']) and finding['related']==record['source_ids']
    assert finding['citations']==[{'url':c['url'],'label':c['title']} for c in record['citations']]
    assert finding['live']==SITE+'phoenix/records.html#'+finding['id']
    rows.append(finding)
# Only reviewed metadata enters Search. Never ingest unrestricted page text or
# the bodies of old search results, which can include superseded draft figures.
def public_sections(core):
    review=load('_data/unified-public-passages.json')
    core_by_key={r['key']:r for r in core}
    pages={}
    inventory={}
    cards={}
    extensions={}
    for url, entry in review.items():
        path,_,anchor=url.partition('#')
        assert re.fullmatch(r'(?:[a-z-]+/)?[a-z0-9-]+\.html',path),url
        if path not in pages:
            pages[path]=html.fromstring((ROOT/path).read_text())
        nodes=pages[path].xpath('//*[@id=$anchor]',anchor=anchor) if anchor else [pages[path]]
        assert len(nodes)==1,url
        inventory[url]=nodes[0]
        assert sum(k in entry for k in ('record','sectionOf','type'))==1,url
        if 'type' not in entry: continue
        kind=entry['type']
        scope='shared' if entry.get('shared') else 'tucson'
        identifier=entry.get('id','')
        if identifier:
            assert identifier==anchor.upper() and re.fullmatch(r'F-\d{3}',identifier),url
            assert not any(r['id']==identifier for r in core),identifier
        period=entry.get('period','')
        years=sorted({int(y) for y in re.findall(r'20\d\d',period)})
        label=entry['title']
        page=entry['page']
        note=entry.get('note','')
        if entry.get('history'):
            note+=' The original section separates historical wording from later corrections.'
        stage=entry.get('stage',{'Guides':'Reference','Findings':'Research context','Reports':'Report section',
                                  'Updates':'Published update','Housing help':'Resource guide'}[kind])
        card=mk(scope,identifier,kind,label,page,period,years,stage,
                desc=entry.get('excerpt',''),limit=note.strip(),url=absolute(url),
                locator=page+' · '+label,live=absolute(url),terms=entry.get('terms',''),
                key=scope+':passage:'+url)
        assert card['title']==label and card['terms']==entry.get('terms',''),url
        if scope=='shared': card['region']='Both regions'
        card.update(passage=True,filterPrograms=[],filterSourceTypes=[],filterPairs=[])
        if identifier:
            # Retain the published citations, PDF fragments and labels of the
            # current finding. Earlier versions stay in the original disclosure.
            citations={}
            for link in nodes[0].xpath('.//a[@href and not(ancestor::details)]'):
                target=absolute(link.get('href'),absolute(url))
                text=' '.join(link.text_content().split())
                if text and target!=card['live'] and target.startswith('https://'):
                    citations.setdefault(target,text)
            if entry.get('earlierHeading'):
                # An element fallback still selects the right finding on readers
                # without support for scroll-to-text fragments.
                heading=entry['earlierHeading']
                disclosure,=nodes[0].xpath('.//details[.//h3[normalize-space(.)=$title]]',title=heading)
                summary=disclosure.xpath('normalize-space(summary)')
                assert 'Superseded November 6, 2026' in summary
                citations[card['live']+':~:text='+quote(heading)]=heading+' — '+summary
            card['citations']=[{'url':u,'label':v} for u,v in citations.items()]
        cards[url]=card
    for url, entry in review.items():
        if 'type' in entry: continue
        label=entry['title']
        if 'record' in entry:
            key=entry['record']
            core_row=core_by_key[key]
            if url.startswith('evidence.html#q-'): assert core_row['id'].lower()==url.split('#')[1]
            if '#tracker-source-' in url:
                assert 'evidence.html#'+core_row['id'].lower() in inventory[url].xpath('.//a/@href')
            if '#shared-source-' in url:
                assert core_row['url'].split('#')[0]==inventory[url].xpath('.//a/@href')[0].split('#')[0]
            group=extensions.setdefault(key,{'sections':[]})
        else:
            group=cards[entry['sectionOf']]
            if label==group['title']: label+=' · '+('Heading' if '#' in url else 'Page')
        section={'url':absolute(url),'label':label,'terms':entry.get('terms','')}
        group.setdefault('sections',[]).append(section)
    # Additional public names on URLs that already had an exact card.
    # Keep the notice separate from the earlier article. A scheduled session
    # does not establish that it took place. No feed or source text is edited.
    archive='tucson:tucson:research-updates.html#housing-plans-2026-11-05-0839'
    article=pages['research-updates.html'].get_element_by_id(urlparse(core_by_key[archive]['live']).fragment)
    notice=article.xpath('.//p[@data-feed-exclude="true" and contains(.,"Quincie Douglas")]')
    assert len(notice)==1 and 'Past scheduled session' in notice[0].text_content()
    assert 'December 2, 2026' in notice[0].text_content()
    extensions[archive]={'terms':'Craycroft Figures Need Reconciliation', 'notice':
        'Past scheduled session · Tucson Community Preference listening session · December 2, 2026 · Quincie Douglas Recreation Center'}
    reconciliation='tucson:tucson:research-updates.html#cdbg-reconciliation'
    node=pages['research-updates.html'].get_element_by_id(urlparse(core_by_key[reconciliation]['live']).fragment)
    extensions[reconciliation]={'terms':node.xpath('normalize-space(.//details/summary)')}
    # Resolve only public aliases and two explicit, noncolliding crosswalks.
    # Other workbook IDs can collide with unrelated website IDs.
    sources={r['public_id']:r for r in load('data/source-register.json')['sources']}
    crosswalk={'SRC-126':'SRC-262','SRC-127':'SRC-263'}
    for public,source in sources.items():
        aliases=list(source.get('aliases',[]))
        if public in crosswalk:
            assert crosswalk[public] in source['workbook_source_ids']
            aliases.append(crosswalk[public])
        if not aliases: continue
        key='tucson:tucson:evidence.html#'+public.lower()
        assert core_by_key[key]['id']==public
        for alias in aliases:
            assert alias in core_by_key[key]['terms'] and not any(r['id']==alias for r in core)
        extensions.setdefault(key,{})['sourceAliases']=aliases
    return {'cards':list(cards.values()),'extensions':extensions}

from verified_record_links import apply as apply_verified_record_links
rows=apply_verified_record_links(rows,load('_data/dec16_record_links.json'),load('_data/tucson_funding.json')['sources'])
from dec17_records import apply as apply_dec17
rows=apply_dec17(rows,load('_data/dec17_public_records.json'),mk)
# Include the final reviewed memberships without changing source titles,
# free-text queries or the original program and citation fields.
from unified_filter_metadata import normalize_program_filters
normalize_program_filters(rows)
passages=public_sections(rows)
# Keep these published background references accessible from the Research Library,
# but do not return them as standalone Unified Search cards.
library_reference_only={
    ('phoenix','PHX-WEB-026'),
    ('phoenix','PHX-CITY-007'),
}
retired=[r for r in rows if (r['scope'],r['id']) in library_reference_only]
assert len(retired)==len(library_reference_only)
assert not any(r['key'] in passages['extensions'] for r in retired)
rows=[r for r in rows if (r['scope'],r['id']) not in library_reference_only]
print('Public passages:',len(passages['cards']),'Extended records:',len(passages['extensions']))


# Dec. 22 reviewed additions are a separate, additive public projection.
# Existing rows and passage inventory retain their original field values.
december=load('data/december-evidence-records.json')
assert not ({r['key'] for r in rows} & {r['key'] for r in december['records']})
rows.extend(december['records'])
for key,aliases in december['sourceAliases'].items():
    extension=passages['extensions'].setdefault(key,{})
    extension['sourceAliases']=list(dict.fromkeys(extension.get('sourceAliases',[])+aliases))

from adoh_q1 import apply as apply_adoh_q1, render_pages as render_adoh_q1
render_adoh_q1(ROOT)
rows=apply_adoh_q1(rows,ROOT)

# Correct the primary citation for this project only. Shared Q-009 remains unchanged.
cray=[r for r in rows if r['key']=='tucson:project-pub-002']
assert len(cray)==1
cray=cray[0]
assert cray['url']=='https://pro.tucsonaz.gov/permitdetails/TC-COM-0625-01140/'
assert cray['locator']==cray['citations'][0]['label']=='City construction permit TC-COM-0625-01140'
assert cray['citations'][0]['url']==cray['url']
cray['url']=cray['citations'][0]['url']='https://www.tucsonaz.gov/Departments/Housing-and-Community-Development/HCD-News/Copy-of-Notice-of-Intent-to-Request-Release-of-Funds-August-2026-'
cray['locator']=cray['citations'][0]['label']='City of Tucson · Craycroft Towers and Lee Street Duplexes · August 2026 notice'

# Index the published county reports, keeping their existing table and narrative
# as the reader destinations. Do not import correspondence or table amounts.
from dec29_evidence import historical_archive, apply_records
import post212_evidence
import post213_evidence
prior_archive = post212_evidence.predecessor_archive(post213_evidence.predecessor_archive())
county_page = historical_archive(prior_archive)
def add_county_report(scope, sid, anchor, url, **fields):
    section, = county_page.xpath('//*[@id=$id]', id=anchor)
    assert url in section.xpath('.//a/@href'), sid
    card = mk(scope, sid, 'Sources', url=url,
              live=SITE+'december-evidence.html#'+anchor, **fields)
    assert not any(r['id'] == sid or r['live'] == card['live'] for r in rows), sid
    card.update(citations=[{'url':url, 'label':card['locator']}], facetValues=[],
                filterSourceTypes=['Plans & performance reports'], filterPrograms=[], filterPairs=[])
    rows.append(card)

pima = load('data/next-evidence-context.json')['pima']
add_county_report(
    'tucson', pima['sourceID'], 'pima-acfr-fy2026', pima['url']+'#page=117',
    title='Pima County FY2026 budget and actual expenditures',
    place='Pima County', period='FY2026', years=[2026], stage='Departmental financial report',
    desc='Compare the original budget, final budget and actual expenditures for Community and Workforce Development across three funds.',
    limit='The figures cover the whole department on a budgetary basis. They cannot establish housing-only spending, remaining funds, provider payments or outcomes.',
    locator='Exhibit B-1, PDF pp. 117–119, printed pp. 96–98. Notes 2 and 4, PDF pp. 120–121.',
    terms='Annual Comprehensive Financial Report ACFR')

add_county_report(
    'phoenix', 'PHX-SRC-MC-CAPER-PY2025', 'maricopa-caper-py2025',
    'https://www.maricopa.gov/DocumentCenter/View/125578/Maricopa-County-2025-26-Consolidated-Annual-Performance-Evaluation-Report#page=13',
    title='Maricopa County final PY2025 CAPER and shelter draws',
    place='Maricopa County', period='PY2025 · July 2025–June 2026', years=[2025, 2026],
    stage='County performance report',
    desc='Find Section 3 labor hours and the CDBG draws for A New Leaf and UMOM in the County’s July 2025–June 2026 performance report.',
    limit='Both draws are included in reported CDBG expenditures. Provider payments and HUD acceptance remain unverified.',
    locator='CR-15 Table 3, p. 13. Section 3 Table 18, p. 37. PR-26 lines 15 and 27, pp. 85–86.',
    terms='Consolidated Annual Performance and Evaluation Report')

# One approved tribal-reported source card; geography and limits stay with the figures.
g = load('data/next-evidence-context.json')['gilaRiver']
add_county_report(
    'phoenix', g['id'], 'gila-river-ihbg-2026-03', g['source_url'],
    title=g['title'], place=g['geography'], period='FY2026 · October 1, 2025–September 30, 2026',
    years=[2026], stage='Tribal performance report', desc=g['wording'],
    limit='The report does not establish a county split, new move-ins or housing retention.',
    locator=g['locator'], terms=g['recipient']+' · '+g['grant']+' · project '+g['project']+' · IHBG')

# Restore the archived One Pima edition only on the three reviewed Search records.
# Keep the former County addresses as historical links and the revision distinct.
for change in load('_data/one-pima-b1-citations.json'):
    matches=[r for r in rows if r['key']==change['key']]
    assert len(matches)==1, change['key']
    record=matches[0]
    assert all(record.get(k)==v for k,v in change['before'].items()), change['key']
    record.update(change['after'])

# Extend four existing descriptions only. Keep their original evidence routes.
reviewed_sources=load('_data/reviewed-source-cards.json')
reviewed_evidence_page=html.parse(str(ROOT/'evidence.html'))
for change in reviewed_sources['descriptions']:
    target, = [row for row in rows if row['key']==change['key']]
    assert target['desc']==change['before'] and change['after'].startswith(change['before']+' ')
    target['desc']=change['after']
    for citation in change.get('citationsAdd',[]):
        assert citation['url'] in reviewed_evidence_page.xpath('//*[@id=$id]//a/@href',id=target['id'].lower())
        if citation['url'] not in {c['url'] for c in target['citations']}:
            target['citations'].append(citation)

# Preserve existing project and source identities, routes and historical citations.
for change in reviewed_sources['recordExtensions']:
    target, = [row for row in rows if row['key']==change['key']]
    assert target['desc']==change['before']
    assert change['after'].startswith((change['before']+' ', change['before']+'\n\n'))
    target['desc']=change['after']
    for citation in change['citationsAdd']:
        assert citation['url'].startswith('https://') and citation['url'] not in {c['url'] for c in target['citations']}
        target['citations'].append(citation)
    if change['locatorAdd']:
        target['locator']=' · '.join(filter(None,[target['locator'],change['locatorAdd']]))

# Single source identities. Financial figures stay in the reviewed narrative.
for item in reviewed_sources['additions']:
    sid=item['id']
    assert not any(r['id']==sid or sid in r.get('recordAliases',[]) for r in rows)
    section, = county_page.xpath('//*[@id=$id]',id=sid)
    assert section.xpath('./h2/text()')==[item['title']]
    assert section.xpath('./p[not(@class)]/text()')==[item['desc']]
    assert section.xpath('.//a/@href')==[c['url'] for c in item['citations']]
    row=mk(item['scope'],sid,'Sources',title=item['title'],place=item['place'],
           period=item['period'],years=item['years'],stage=item['stage'],
           url=item['citations'][0]['url'],locator=item['locator'],
           live=SITE+'december-evidence.html#'+sid)
    # Preserve punctuation and dated qualifications, including historical
    # references to corrected draft schedules in final audit findings.
    row.update(desc=item['desc'],citations=item['citations'],facetValues=[],
               filterSourceTypes=item['sourceTypes'],filterPrograms=[],filterPairs=[])
    if item['scope']=='shared':
        row['region']=item['place']
    rows.append(row)

# Apply the exact approved December 29 record versions after the historical source checks.
rows=post212_evidence.original_notices(rows)
import post215_evidence
# Recover the exact #212 input before replaying the reviewed historical steps.
rows=post215_evidence.plan_urls(apply_records(rows, prior_archive), reverse=True)
rows=post212_evidence.apply_records(rows)
rows=post213_evidence.apply_records(rows)
from reader_wording import change_rows
rows=post215_evidence.apply_records(change_rows(rows))
january_search.notice_links(passages['cards'], ['milagro','amazonFlats'], before=True)
passages['cards']=change_rows(passages['cards'])

# Only public fields above are serialized; raw/private workbook data are never copied.
def serialize(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').replace('\u2028','\\u2028').replace('\u2029','\\u2029')
providers=project_providers(load('_data/providers.json'), rows+passages['cards'])
fragment=(ROOT/'assets/unified-search-fragment.txt').read_text()
# Batch membership comes from archive provenance, never from record dates.
from december_guide import batch_keys
batches = batch_keys((ROOT/'december-evidence.html').read_text(), rows)
fragment += '<script id="date-added-keys" type="application/json">' + serialize(batches) + '</script>\n'
# Mirror three approved descriptions only when the exact same relationship
# still uses the historical full text. The assignment source stays unchanged.
mirror = {}
by_key = {row['key']: row for row in rows}
prose = {e['key']:e for e in load('_data/reader-wording.json')['recordFields'] if e['field']=='desc'}
for relationship in (
    'ORG-AZ-SAAF|tucson:TUC-S5-SAAF-HOPWA-PY2018-19|service_provider',
    'ORG-AZ-GILA-RIVER|phoenix:PHX-S5-GRIC-IHBG-OPERATIONS-FY26|tribal_reporter',
    'ORG-AZ-ABC|phoenix:PHX-S5-ABC-SEFA-OUTLAYS-2025|audited_recipient',
):
    org, key, role = relationship.split('|')
    assert providers['accountability']['byRelationship'][relationship]['note'] == prose[key]['before']
    assert by_key[key]['desc'] == prose[key]['after']
    note = by_key[key]['desc']
    if org == 'ORG-AZ-SAAF':
        earlier = 'counts include assistance such as fees/deposits.'
        assert note.count(earlier) == 1
        note = note.replace(earlier, 'the 2019–20 count includes assistance such as fees and deposits.')
        followup = 'Neither reports six or twelve months after move-in.'
        assert note.count(followup) == 1
        note = note.replace(followup, 'Neither reports six- or twelve-month follow-up after move-in.')
    mirror[relationship] = note
fragment += '<script id="relationship-text" type="application/json">' + serialize(mirror) + '</script>\n'
import search_display
display = search_display.records(rows + passages['cards'])
directory = search_display.directory(providers, load('_data/provider-overviews.json')['profiles'], mirror)
# Finish the pinned historical checks before applying current reader copy.
rows=january_search.sync(rows,providers)
january_search.question_labels(passages, rows)
january_search.notice_links(passages['cards'], ['milagro','amazonFlats'])
for identity, fields in directory['relationships'].items():
    if ':'+january_search.CASITAS+'|' in identity:
        fields['limit']=providers['followups']['casitas']['profile']
(ROOT/'assets/unified-search-data.js').write_text('/* Generated by scripts/build-unified-search.py */\nwindow.HAP_UNIFIED_RECORDS='+serialize(rows)+';\nwindow.HAP_UNIFIED_META='+json.dumps({'researchSnapshots':category_data.get('researchSnapshots',{})},ensure_ascii=False,separators=(',',':'))+';\nwindow.HAP_PUBLIC_PASSAGES='+serialize(passages)+';\nwindow.HAP_EVIDENCE_CITATIONS='+serialize(january_search.supplemental_sources(post215_evidence.approved()['supplemental']))+';\n')
(ROOT/'assets/provider-registry.js').write_text('/* Generated from _data/providers.json */\nwindow.HAP_PROVIDER_REGISTRY='+serialize(providers)+';\n')
counts=Counter((r['scope'],r['type']) for r in rows)
print('Rows:',len(rows));print('\n'.join(f'{s} {t}: {n}' for (s,t),n in sorted(counts.items())));print('Excluded:',omitted)
for name, content in [('record-display', display), ('directory-display', directory)]:
    fragment += f'<script id="{name}" type="application/json">' + serialize(content) + '</script>\n'
# The Phoenix compatibility page forwards supported fragments to this single UI.
path=ROOT/'search.html'
page=path.read_text()
start='<!-- UNIFIED SEARCH START -->'
end='<!-- UNIFIED SEARCH END -->'
assert page.count(start)==page.count(end)==1, 'Missing or duplicate Search template markers'
before,tail=page.split(start,1)
_,after=tail.split(end,1)
block=start+'\n<link rel="stylesheet" href="assets/unified-search.css">\n'+fragment+'\n<link rel="stylesheet" href="assets/search-options.css"><script src="assets/search-options.js"></script><script src="assets/unified-search-data.js"></script><link rel="stylesheet" href="assets/providers.css"><script src="assets/provider-registry.js"></script><script src="assets/provider-overviews.js"></script><script src="assets/providers.js"></script><script src="assets/unified-search.js"></script>\n'+end
path.write_text(before+block+after)
