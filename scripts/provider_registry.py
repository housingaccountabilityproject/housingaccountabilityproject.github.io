"""Validate public relationships against exact Search rows before projection."""
from datetime import date
import hashlib
import json
import re
import unicodedata

# Each role defines an admissible record class and evidence test. Add new roles
# deliberately. Name matching alone is never sufficient to assign one.
ROLES = {'renewal_recipient', 'esg_named', 'site_operator', 'approving_agency',
         'plan_proponent','reservation','center_operator','developer','selected_partner','county_draw'}

def normalized(s):
    return ' '.join(re.findall(r'\w+', unicodedata.normalize('NFKC',s).casefold()))

def require(test,message):
    if not test:
        raise ValueError('Provider registry: '+message)

def shape(obj,fields):
    require(isinstance(obj,dict) and set(obj)==set(fields.split()),'wrong fields: '+str(list(obj)))

def pin(row):
    return hashlib.sha256(json.dumps(row, sort_keys=True, ensure_ascii=False,
                                     separators=(',',':')).encode()).hexdigest()

def validate(registry,rows):
    shape(registry,'version reviewedThrough providers links')
    require(registry['version']==1,'schema version')
    date.fromisoformat(registry['reviewedThrough'])
    records={r['key']:r for r in rows}
    require(len(records)==len(rows),'duplicate Search key')
    providers,aliases,seen,events={},{},set(),{}
    for p in registry['providers']:
        shape(p,'id name aliases')
        pid=p['id']
        require(re.fullmatch(r'ORG-[A-Z0-9-]+',pid) and pid not in providers and pid not in records,'provider ID')
        require(isinstance(p['aliases'],list) and p['name'].strip(),'name/alias')
        providers[pid]=p
        for name in [p['name'],pid,*p['aliases']]:
            term=normalized(name)
            require(len(term)>=3 and term not in aliases,'ambiguous alias '+term)
            aliases[term]=pid
    awards=set()
    for edge in registry['links']:
        shape(edge,'provider record role status evidence period event reviewedHash')
        pid,key,role=edge['provider'],edge['record'],edge['role']
        require(pid in providers and key in records,'missing canonical identity')
        require(role in ROLES and edge['status']=='verified','unreviewed role')
        require((pid,key,role) not in seen,'duplicate edge')
        seen.add((pid,key,role))
        # One decision/award may cite several sources. Never count source
        # appearances as additional events for this provider and role.
        unit=(pid,role,edge['event'])
        require(edge['event'] and events.setdefault(unit,key)==key,'overlapping event')
        r=records[key]
        require(pin(r)==edge['reviewedHash'],'reviewed record changed '+key)
        require(r['scope'] in ('phoenix','tucson','shared') and r['period'],'missing region or period')
        require(edge['period'] and (edge['period']=='record' or edge['period'] in r['desc']),'unsupported period')
        require(edge['evidence'] and len(set(edge['evidence']))==len(edge['evidence']),'evidence references')
        for ptr in edge['evidence']:
            require(re.fullmatch(r'(citations|extraSources):[0-9]+',ptr),'bad evidence pointer')
            kind,i=ptr.split(':')
            require(int(i)<len(r.get(kind,[])),'missing citation')
            ref=r[kind][int(i)]
            require(ref.get('url','').startswith('https://') and (ref.get('label') or ref.get('locator')),'missing locator')
        official=providers[pid]['name']
        name=normalized(official)
        short=official.removesuffix(', Inc.')
        if role!='site_operator':
            require(edge['period']=='record','unexpected period override')
        if role not in ('site_operator','center_operator','approving_agency'):
            expected=['citations:'+str(i) for i in range(len(r['citations']))]
            if role=='renewal_recipient':expected.insert(0,'extraSources:0')
            require(edge['evidence']==expected,'required record evidence')
        if role in ('selected_partner','plan_proponent'):
            require(edge['event']==r['id'],'wrong event')
        if role=='renewal_recipient':
            require(r['stage']=='HUD renewal award' and r['program']=='Continuum of Care'
                    and r['type']=='Funding' and edge['period']=='record','award basis')
            award_key='AZ-502:FY2025:'+r['desc']
            require(edge['event']==award_key and award_key not in awards
                    and r['period'].startswith('HUD FY2025') and r['scope']=='phoenix','duplicate or mismatched award')
            awards.add(award_key)
            recipient=official
            if official=='UMOM New Day Centers, Inc.':
                recipient='United Methodist Outreach Ministries'
                require(recipient in providers[pid]['aliases'] and records['phoenix:PHX-FUND-0222']['desc']
                        ==recipient+' (New Day Center / UMOM)','HUD recipient wording')
            require(any(ptr.startswith('extraSources:') and
                        (', '+recipient+', '+r['desc']+',') in r['extraSources'][int(ptr.split(':')[1])]['locator']
                        for ptr in edge['evidence']),'missing named award evidence')
            require('citations:0' in edge['evidence'] and r['desc'] in r['locator'],'missing award schedule')
        elif role=='esg_named':
            require(r['type']=='Funding' and r['program']=='ESG' and 'subgrant or contract' in r['stage']
                    and (normalized(r['desc'])==name or
                         (official=='UMOM New Day Centers, Inc.' and
                          r['desc']=='United Methodist Outreach Ministries (New Day Center / UMOM)'))
                    and 'citations:0' in edge['evidence']
                    and edge['period']=='record','ESG attribution')
        elif role=='plan_proponent':
            require(r['type']=='Updates' and r['place']==providers[pid]['name']
                    and r['desc'].startswith(r['place']+' proposes changes')
                    and r['stage']=='Proposed plan revision' and r['program']=='Mainstream Section 8','plan proposal')
        elif role=='reservation':
            require(r['program']=='State Housing Trust Fund' and r['type']=='Funding'
                    and r['stage']=='Reservation, not executed grant or payment'
                    and r['place'] in [providers[pid]['name'],*providers[pid]['aliases']]
                    and r['locator'].endswith('row '+r['place'])
                    and edge['event']=='SHTF:'+r['period']+':'+r['desc'].split(';')[0],'reservation recipient or event')
        elif role=='center_operator':
            require(r['id']=='resource-wvhac' and r['type']=='Updates'
                    and r['desc'].startswith(short+' runs the West Valley Housing Assistance Center')
                    and edge['evidence']==['citations:0'] and r['citations'][0]['label']=='Current operator'
                    and edge['event']=='WVHAC:assistance-center','assistance center only')
        elif role=='developer':
            require(r['type']=='Projects' and (short+' developed the apartments' in r['terms']
                    or short+' lists the development as a townhome community' in r['terms'])
                    and r['id']==edge['event'],'developer only')
        elif role=='selected_partner':
            require(r['type']=='Updates' and 'selecting '+short+' as its partner' in r['desc']
                    and r['id']=='PHX-WEB-031' and 'still being finalized' in r['desc'],'selection only')
        elif role=='county_draw':
            activity={'A New Leaf':'3763','UMOM New Day Centers':'3764'}.get(short)
            require(activity and r['type']=='Sources' and r['id']=='PHX-SRC-MC-CAPER-PY2025'
                    and 'CDBG draws for A New Leaf and UMOM' in r['desc']
                    and edge['event']=='B25UC040501:'+activity,'county draw activity')
        elif role=='approving_agency':
            require(r['type']=='Updates' and providers[pid]['name'] in r['desc'] and 'approved' in r['desc']
                    and any(ptr.startswith('citations:') and 'approval' in r['citations'][int(ptr.split(':')[1])]['label']
                            for ptr in edge['evidence']), 'approval evidence')
        elif role=='site_operator':
            require(r['type']=='Updates' and any(normalized(a)+' ' in normalized(r['desc'])+' '
                    for a in providers[pid]['aliases'] if len(normalized(a))>5)
                    and edge['period']!='record' and any(ptr.startswith('citations:') and
                    'City approval and agreement materials' in r['citations'][int(ptr.split(':')[1])]['label']
                    for ptr in edge['evidence']),'operator citation')
    require(len({relationship_id(e) for e in registry['links']})==len(seen),'relationship ID collision')
    require(providers and {pid for pid,_,_ in seen}==set(providers),'unlinked provider')
    return registry

def relationship_id(edge):
    # Stable under filtering, record reordering, renaming a provider or updating a citation.
    return '|'.join(edge[k] for k in ('provider','record','role'))

def project(registry,rows):
    """Join selected supporting links already on the published pages at build time."""
    from pathlib import Path
    from urllib.parse import urlsplit
    from lxml import html
    validate(registry,rows)
    recs={r['key']:r for r in rows}
    supplements={}
    for edge in registry['links']:
        key=edge['record']
        if edge['role'] not in ('developer','county_draw') or key in supplements:
            continue
        address=urlsplit(recs[key]['live'])
        require(address.path in ('/phoenix/projects.html','/december-evidence.html'),'public page')
        path=Path(__file__).resolve().parents[1]/address.path[1:]
        page=html.fromstring(path.read_text(encoding='utf-8'))
        matches=page.xpath('//*[@id=$target]',target=address.fragment)
        require(len(matches)==1,'published anchor')
        section=matches[0]
        text=' '.join(section.text_content().split())
        if edge['role']=='county_draw':
            require('A New Leaf (activity 3763)' in text and 'UMOM (3764)' in text and 'B25UC040501' in text,'activity assignment')
            labels=['PR-26 line27, PDF p.86']
        elif 'UMOM New Day Centers developed' in text:
            labels=['Maricopa County · grand opening']
        else:
            labels=['Native American Connections · project in development',
                    'Native American Connections · December 5, 2024',
                    'Native American Connections · November 2024']
        supplements[key]=[]
        for label in labels:
            refs=[a for a in section.xpath('.//a[@href]') if a.text_content().startswith(label)]
            require(len(refs)==1 and refs[0].get('href').startswith('https://'),'public source locator')
            supplements[key].append(dict(label=refs[0].text_content(),url=refs[0].get('href')))
    return dict(registry,publishedSources=supplements,
                accountability=accountability(registry,recs,Path(__file__).resolve().parents[1]))

def accountability(registry, records, root):
    """Project only reviewed relationships. No private ledger is a build input."""
    from lxml import html
    from urllib.parse import urlsplit
    qkey='phoenix:phoenix:question-overview-03'
    pairs={'phoenix:project-la-esperanza-terrace':'ORG-AZ-UMOM',
           'phoenix:project-cross-winds-three-star-pointe':'ORG-AZ-NAC'}
    q=records[qkey]
    require(q['type']=='Questions' and q['id']=='question-overview-03'
            and pin(q)=='7e3d01cfb2256dc0e8563dcfbeaff7fbc8fa56206f1ad890c4e9f893c29740a0'
            and q['stage']=='Open question · not a finding of misuse','question identity or status changed')
    tracker=json.loads((root/'_data/phoenix_question_cards.json').read_text(encoding='utf-8'))[q['id']]
    require(tracker['label']=='PHX-Q-GEN-03' and tracker['status']=='Project payments not verified',
            'tracker identity or status changed')
    def section(file,fragment):
        page=html.parse(str(root/file),html.HTMLParser(encoding='utf-8'))
        matches=page.xpath('//*[@id=$f]',f=fragment)
        require(len(matches)==1,'missing public section '+fragment)
        return matches[0]
    public=section('phoenix/records.html',q['id'])
    tracker_id='need-'+q['id']
    tracker_section=section('phoenix/questions.html',tracker_id)
    require(all(tracker[k] in ' '.join(tracker_section.text_content().split())
                for k in ('label','status','needed')),'question tracker changed')
    result={}
    for edge in registry['links']:
        role,key=edge['role'],edge['record']
        r=records[key]
        categories=[]
        if role in ('renewal_recipient','esg_named','reservation','site_operator'):
            categories.append('funding')
        if role in ('renewal_recipient','esg_named','reservation','site_operator','developer',
                    'selected_partner','center_operator','plan_proponent'):
            categories.append('projects')
        context=None
        questions=[]
        if role=='county_draw':
            context='county_draw'
        if key in pairs:
            require(edge['provider']==pairs[key] and role=='developer','project role changed')
            project=section('phoenix/projects.html',r['id'])
            require(urlsplit(r['live']).fragment==r['id'] and
                    'records.html#'+q['id'] in project.xpath('.//a/@href') and
                    'projects.html#'+r['id'] in public.xpath('.//a/@href'),'question backlink missing')
            require('cumulative recipient-reported expenditures through March 31, 2026'
                    in ' '.join(project.text_content().split()),'reported spending period changed')
            context='project_expenditure'
            questions.append(qkey)
        require(categories or context or questions,'no reviewed category decision')
        result[relationship_id(edge)]=dict(categories=categories,spendingContext=context,questions=questions)
    return dict(byRelationship=result,questionIndex={qkey:dict(id=tracker['label'],status=tracker['status'],
                needed=tracker['needed'],tracker='https://housingaccountabilityproject.org/phoenix/questions.html#'+tracker_id)})
