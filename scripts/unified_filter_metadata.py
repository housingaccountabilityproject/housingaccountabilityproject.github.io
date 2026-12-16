"""Derive filter metadata from existing public source identities and citations.

Classification concerns documents; program links on a source mean it is cited
by matching records, not that a whole multi-program document concerns that program.
"""
from collections import defaultdict
from urllib.parse import urlsplit, urlunsplit
import re

CATEGORIES=("Audits","Plans & performance reports","Board & council records",
            "Award tables & datasets","Notices","Certificates & inspections","Guidance")

def doc_url(url):
    p=urlsplit(url or '')
    if p.scheme not in ('http','https') or not p.hostname or p.hostname in ('housingaccountabilityproject.org','housingaccountabilityproject.github.io'):
        return ''
    return urlunsplit((p.scheme.lower(),p.netloc.lower(),p.path,p.query,''))

def classify(text):
    text=text.lower().replace('%20',' ').replace('_',' ').replace('-',' ')
    rules=[
      ('Certificates & inspections',r'certificate of occupancy|certificate of completion|inspection history|inspection record|permitdetails|inspectionhistory'),
      ('Audits',r'\bsingle audit\b|\baudit report\b|\baudit of\b|auditor general|\bsingleaudit\b'),
      ('Guidance',r'\bguidance\b|\bguidebook\b|\bhandbook\b|\binstructions\b|\bfrequently asked questions\b|\bfaq\b|compliance supplement|\btraining\b'),
      ('Board & council records',r'\bcouncil agenda\b|\bcouncil report\b|\bboard presentation\b|\blegal action report\b|\bboard agenda\b|\bboard minutes\b|\bmeeting minutes\b|\bmeeting agenda\b|\bcouncil minutes\b|\bcouncil packet\b|\bresolution\s+\d+|\bida action report\b|legistar|viewagenda|\bord(?:inance)?\b'),
      ('Notices',r'\bnotice\b|\bwaitlist schedule\b|\bpublic comment\b|\brequest for proposals\b|\bsolicitation\b|\bnofa\b'),
      ('Plans & performance reports',r'\bcaper\b|consolidated annual performance|annual action plan|human services plan|consolidated plan|annual agency plan|housing agency plan|five year plan|allocation plan|plan amendment|amendment to .*\baap\b|\bplan packet\b|annual report|quarterly report|performance scorecard|bond status report|\bperformance report\b'),
      ('Award tables & datasets',r'\.xls(?:x)?(?:$|[?#])|\.csv(?:$|[?#])|formula allocations|\ballocations\b|\baward table\b|\baward schedule\b|\bdataset\b|\bdata set\b|\bdata portal\b|\baward list\b|\bawards list\b|priority listing|reservation list|continuum of care awards|planning grant summaries|planning grant award summaries|public data|usaspending|arcgis item metadata|data dictionary|layer schema|feature service|volume cap tracker|closed bond transactions|\bacs\b|summary file')
    ]
    return next((name for name,pattern in rules if re.search(pattern,text)),None)

def apply(rows, trusted_source_ids=None):
    trusted_source_ids=trusted_source_ids or set()
    docs=defaultdict(set);source_rows=[]
    for row in rows:
        if row['type']!='Sources' or 'girasol' in (row['id']+' '+row['title']).lower(): continue
        source_rows.append(row)
        for c in row.get('citations',[]):
            url=doc_url(c.get('url')); label=c.get('label','')
            if not url: continue
            # A title on a source card describes its first cited document;
            # other citations require their own explicit labels.
            primary=doc_url(row['url'])==url
            title=row['title'] if primary and (row['scope'],row['id']) in trusted_source_ids else ''
            category=classify(' '.join((title,label,url)))
            if category: docs[(row['scope'],url)].add(category)
    # An existing record's citation locator may itself name the document type
    # (for example, a HUD allocation table). It only classifies that exact URL.
    for row in rows:
        if row['type']!='Funding' or 'girasol' in (row['id']+' '+row['title']).lower(): continue
        for citation in row.get('citations',[])+row.get('extraSources',[]):
            url=doc_url(citation.get('url'))
            category=classify(' '.join((citation.get('label',''),citation.get('locator',''),url))) if url else None
            if category: docs[(row['scope'],url)].add(category)
    # The funding rows carry explicit source IDs and official citation URLs.
    source_programs=defaultdict(set)
    source_doc_programs=defaultdict(set)
    by_id={(x['scope'],x['id']):x for x in source_rows}
    for row in rows:
        own_programs=[x.strip() for x in row.get('program','').split(' · ') if x.strip()] if row['type']=='Funding' else []
        citations={doc_url(c.get('url')) for c in row.get('citations',[])+row.get('extraSources',[])}-{''}
        for sid in row.get('related',[]) if own_programs else []:
            source=by_id.get((row['scope'],sid))
            if not source: continue
            source_urls={doc_url(c.get('url')) for c in source.get('citations',[])}-{''}
            for url in citations & source_urls:
                source_programs[(row['scope'],sid)].update(own_programs)
                source_doc_programs[(row['scope'],sid,url)].update(own_programs)
    for row in rows:
        if 'girasol' in (row['id']+' '+row['title']).lower():
            row['filterPairs']=[];row['filterSourceTypes']=[];row['filterPrograms']=[];continue
        urls={doc_url(c.get('url')) for c in row.get('citations',[])+row.get('extraSources',[])}-{''}
        kinds=set()
        for url in urls: kinds.update(docs.get((row['scope'],url),()))
        if row['type']=='Sources':
            programs=source_programs[(row['scope'],row['id'])]
        elif row['type']=='Funding':
            programs={x.strip() for x in row.get('program','').split(' · ') if x.strip()}
        else: programs=set()
        pairs=set()
        for url in urls:
            supported=(source_doc_programs[(row['scope'],row['id'],url)] if row['type']=='Sources' else programs)
            for kind in docs.get((row['scope'],url),()):
                for program in supported: pairs.add((kind,program))
        row['filterPairs']=[list(x) for x in sorted(pairs)]
        row['filterSourceTypes']=[x for x in CATEGORIES if x in kinds]
        row['filterPrograms']=sorted(programs,key=str.casefold)
