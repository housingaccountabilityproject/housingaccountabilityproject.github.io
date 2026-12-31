"""Validate public relationships against exact Search rows before projection."""
from datetime import date
import hashlib
import json
import re
import unicodedata

# Each role defines an admissible record class and evidence test. Add new roles
# deliberately. Name matching alone is never sufficient to assign one.
ROLES = {'renewal_recipient', 'esg_named', 'site_operator', 'approving_agency',
         'plan_proponent','reservation','center_operator','developer','selected_partner','county_draw',
         'annual_credit_reporter','quarterly_spending_reporter'}

# Exact identity, aliases, roles, evidence pointers, event IDs and Search hashes.
REVIEWED_GROUPS = {
    'ORG-AZ-SOLARI': 'e36d654784772874b3cfcb457a2ab8c3bd7374429c2f43d2f845a52f132e4994',
    'ORG-AZ-CPLC': '77e1b2bd8113313dd6576200ab8ee95a2f949053e0cd1b69ed10f7e761c8fae1',
    'ORG-AZ-FRONTERA-CENTER': 'e3b4ac61d28d5764ee3432d365187c7144d6cc46edc35f992e83880c643eba1b',
    'ORG-AZ-PRIMAVERA': '85bb5fb730b6e1e7f1a71d00f73c4fb50b87908a48e4f92cc8192d5969e20a57',
    'ORG-AZ-ADOH': 'ff47e28fcaf9944863c6754cf492ef218fb51695bc64be26c00c4fbd0e9c9420',
}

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

REVIEWED_ASSIGNMENTS = ('allocation_jurisdiction', 'audited_administrator', 'audited_jurisdiction', 'audited_recipient', 'audited_reporter', 'budget_reporter', 'cdbg_activity', 'ceiling_party', 'contractor', 'contributing_city', 'cost_reporter', 'council_authorizer', 'county_expense', 'evaluation_jurisdiction', 'expenditure_reporter', 'expense_reporter', 'home_participant', 'home_reporter', 'listed_developer', 'named_hud_agency', 'named_organization', 'pilot_payer', 'pilot_services', 'program_operator', 'project_jurisdiction', 'project_partner', 'project_reporter', 'purchasing_county', 'reporting_city', 'reporting_county', 'reporting_division', 'reporting_jurisdiction', 'service_provider', 'service_reporter', 'shelter_operator', 'state_pass_through', 'tribal_reporter', 'voucher_agency')

def validate(registry,rows):
    if len(rows)==2648:
        from post215_registry import validate_registry
        return validate_registry(registry,rows)
    if len(rows)==2598:
        from post213_evidence import validate_registry
        from reader_wording import original_rows
        return validate_registry(registry,original_rows(rows))
    if len(rows)==2571:
        from post212_evidence import validate_registry
        return validate_registry(registry,rows)
    if registry.get('reviewedThrough')=='2026-12-29':
        from dec29_evidence import validate_registry
        return validate_registry(registry,rows,validate)
    shape(registry,'version reviewedThrough providers links roleSources')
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
    reserved=set()
    for pid,digest in REVIEWED_GROUPS.items():
        group=sorted((e for e in registry['links'][:183] if e['provider']==pid),key=lambda e:e['record'])
        require(pin([providers.get(pid),group])==digest,'reviewed organization or relationships changed '+pid)
        reserved.update(e['record'] for e in group)
    require(sum(e['record'] in reserved for e in registry['links'][:234])==len(reserved),'repeated reviewed event')
    # The same Rodeo record now also identifies Habitat. The ADOH role remains a
    # single quarterly state report. No additional award or provider cash event.
    overlap = [(e['provider'],e['record'],e['role']) for e in registry['links'][234:]
               if e['record'] in reserved]
    require(overlap==[('ORG-AZ-HABITAT-TUC','tucson:TUC-D23-HTFQ1-920-24','named_organization')],
            'unreviewed repeat or missing Rodeo role')
    awards=set()
    for edge in registry['links']:
        mapped='assignment' in edge
        shape(edge,'provider record role status evidence period event reviewedHash'+(' assignment' if mapped else ''))
        pid,key,role=edge['provider'],edge['record'],edge['role']
        require(pid in providers and key in records,'missing canonical identity')
        require(role in (REVIEWED_ASSIGNMENTS if mapped else ROLES) and edge['status']=='verified','unreviewed role')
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
            require(re.fullmatch(r'roleSources:[0-9]+' if mapped else r'(citations|extraSources):[0-9]+',ptr),'bad evidence pointer')
            kind,i=ptr.split(':')
            refs=registry['roleSources'].get(key,[]) if mapped else r.get(kind,[])
            require(int(i)<len(refs),'missing citation')
            ref=refs[int(i)]
            require(ref.get('url','').startswith('https://') and (ref.get('label') or ref.get('locator')),'missing locator')
        official=providers[pid]['name']
        name=normalized(official)
        short=official.removesuffix(', Inc.')
        if role!='site_operator':
            require(edge['period']=='record','unexpected period override')
        if mapped:
            require(edge['evidence']==['roleSources:'+str(i) for i in range(len(registry['roleSources'][key]))],'exact role sources')
        elif role not in ('site_operator','center_operator','approving_agency'):
            expected=['citations:'+str(i) for i in range(len(r['citations']))]
            if role=='renewal_recipient':expected.insert(0,'extraSources:0')
            require(edge['evidence']==expected,'required record evidence')
        if role in ('selected_partner','plan_proponent'):
            require(edge['event']==r['id'],'wrong event')
        if mapped:
            spec=edge['assignment']
            shape(spec,'roleLabel note region period categories')
            require(spec['period'] and spec['region'] and spec['roleLabel'],'empty role or scope')
            require(spec['categories'] and set(spec['categories'])<=set('funding projects payments outcomes'.split()),'unreviewed category')
            refs=registry['roleSources'].get(key)
            require(refs and all(s['url'].startswith('https://') and s['label'] for s in refs),'missing role source')
        elif role=='renewal_recipient':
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
        elif role in ('annual_credit_reporter','quarterly_spending_reporter'):
            require(pid=='ORG-AZ-ADOH' and r['type']=='Funding' and key in reserved,'reviewed state report only')
            if role=='annual_credit_reporter':
                require(r['program']=='LIHTC' and r['period'].startswith('FY2026')
                        and r['stage']=='Annual federal tax-credit reservation; not cash','annual credit')
            else:
                require(r['program']=='State Housing Trust Fund' and r['period'].startswith('SFY2027 Q1')
                        and r['stage'].startswith('Quarterly reported HTF expenditure')
                        and r['desc'].startswith('Contract '+r['id'].split('HTFQ1-')[-1]+':'),'quarterly spending')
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
    require(len({(e['provider'],e['record']) for e in registry['links']})==len(seen),'duplicate organization and record')
    require(set(registry['roleSources'])=={e['record'] for e in registry['links'] if 'assignment' in e},'source coverage')
    # Freeze the selected provider roles and the complete current record pins.
    require(pin(registry)=='23382f3a69eb1402f9802e2c142cafe5ba6a1186a06cda2ac158dfae8d28f756','unreviewed provider change')
    # Reconstruct the exact #210 prefix for all historical checks. Only these
    # four record versions changed across the seven pre-existing relationships.
    transitions = {
        'shared:AZ-A24-PHA-20261227': (
            '35a4cd2eeb8c143372ef8042a2ca51e5e1f0ece7b9ceb1999f721c433aba7d1f',
            '83d7f915f92421712de637b0439e558a9ae3656b7a72c68bd8bfa042db0971bd'),
        'tucson:TUC-A24-PC13-2025': (
            'f0aa494fd856a6a2e344f27c007bafcab2d431487959ae13e49179d74eb95b68',
            '82e7922f481b0d490d4beb503c9bfe5fdcaa03d795503b2f4af0e48a2ab9d7ee'),
        'tucson:TUC-A24-ICS-FY26': (
            '2f7e4618272c95223d942ac1d2116c355212da08fadeb31473fc9cc2639235a5',
            '34004b807bdd8bcb49a35f0806a8b05c4792166583f2b680d4bd924c10c31dcb'),
        'tucson:rincon-manor-phase-i': (
            '66579199a8c042ccb8603fcac2aa4e74c67c6289a6ec3ecfd4ea586c5cbfea1e',
            '7ea76cfba79a34737049d6095da0f87f0e77b0cfe3201651b5423bd126612aa6'),
    }
    candidate = registry
    registry = dict(candidate, providers=candidate['providers'][:52],
                    links=[dict(e) for e in candidate['links'][:234]])
    registry['roleSources'] = {e['record']:candidate['roleSources'][e['record']]
                               for e in registry['links'] if 'assignment' in e}
    for e in registry['links']:
        if e['record'] in transitions:
            earlier,current = transitions[e['record']]
            require(e['reviewedHash']==current,'changed successor record pin')
            e['reviewedHash'] = earlier
    # Freeze the complete reviewed relationship set, including cross-record roles and locators.
    frozen = dict(registry, providers=registry['providers'][:38], links=registry['links'][:113])
    frozen['roleSources'] = {e['record']:registry['roleSources'][e['record']] for e in frozen['links'] if 'assignment' in e}
    require(pin(frozen)=='0a22d9e629059d6b77111fd3c7ca68b617913f8d4e88958a1bb9a60b1a6ae731','prior registry change')
    predecessor = dict(registry, providers=registry['providers'][:45], links=registry['links'][:149])
    predecessor['roleSources'] = {e['record']:registry['roleSources'][e['record']] for e in predecessor['links'] if 'assignment' in e}
    require(pin(predecessor)=='acd283c906b0ce44e9ae297746b5de7765310bd8e83283e70015e30c8edc33a3','stage B registry change')
    prior = dict(registry, providers=registry['providers'][:50], links=registry['links'][:183])
    prior['roleSources'] = {e['record']:registry['roleSources'][e['record']] for e in prior['links'] if 'assignment' in e}
    require(pin(prior)=='d153aa1ca2a5435a615a993ddafd7fcce451e4cdfaaf151ce8fc373903832678','prior NGPC registry change')
    parent = dict(registry, providers=registry['providers'][:50], links=registry['links'][:201])
    parent['roleSources'] = {e['record']:registry['roleSources'][e['record']] for e in parent['links'] if 'assignment' in e}
    require(pin(parent)=='18a44e248322fb020b09f6a9ae8ac58b918870df4aa73ba028ea45755d89dcde','prior P2 registry change')
    reviewed = dict(registry, links=registry['links'][:219])
    reviewed['roleSources'] = {e['record']:registry['roleSources'][e['record']] for e in reviewed['links'] if 'assignment' in e}
    require(pin(reviewed)=='50bf562181f842b095c66ade5f7f10f007cf5352fd715ba5a7697f8877591d7f','prior P6 seven-link registry change')
    primary = dict(registry, links=registry['links'][:229])
    primary['roleSources'] = {e['record']:registry['roleSources'][e['record']] for e in primary['links'] if 'assignment' in e}
    require(pin(primary)=='083ef522ac7e95d491497b6f0fe958378c2c6381c3ebf11f67032234b769f86d','prior P6 primary registry change')
    vendor = dict(registry, links=registry['links'][:232])
    vendor['roleSources'] = {e['record']:registry['roleSources'][e['record']] for e in vendor['links'] if 'assignment' in e}
    require(pin(vendor)=='1c4ef26e379c4d6d4b2a951df0edaaadf42f9872a2603586cc46f2e25bf51f02','prior vendor option registry change')
    require(pin(registry)=='9293d6e96b13918dd422320d0e1dcc5bed77710ee6bdcd1e95bcecb1d6825b19','unreviewed registry change')
    return candidate

def relationship_id(edge):
    # Stable under filtering, record reordering, renaming a provider or updating a citation.
    return '|'.join(edge[k] for k in ('provider','record','role'))

def project(registry,rows):
    """Join selected supporting links already on the published pages at build time."""
    from pathlib import Path
    from urllib.parse import urlsplit
    from lxml import html
    from reader_wording import original_rows, apply_registry
    if len(rows)==2648:
        from post215_registry import project_registry
        return project_registry(registry,rows)
    wording = False
    if len(rows)==2598:
        original=original_rows(rows)
        wording=original is not rows
        rows=original
    validate(registry,rows)
    recs={r['key']:r for r in rows}
    supplements={}
    for edge in registry['links']:
        key=edge['record']
        # Scholar House has its own mapped source pointers, not a project-page scrape.
        if (edge['provider'],key,edge['role']) == ('ORG-AZ-ARM','phoenix:PHX-S6-ARM-SCHOLAR','developer'):
            continue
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
    result=dict(registry,publishedSources=supplements,
                accountability=accountability(registry,recs,Path(__file__).resolve().parents[1]))
    return apply_registry(result) if wording else result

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
        view={}
        pid=edge['provider']
        if 'assignment' in edge:
            spec=edge['assignment']
            categories=spec['categories']
            context='role_context' if 'payments' in categories else None
            view=dict(label=r['title'],mapped=True,roleLabel=spec['roleLabel'],note=spec['note'],
                      region=spec['region'],period=spec['period'])
        elif pid=='ORG-AZ-SOLARI':
            categories=['funding']
            view=dict(label=r['desc'],roleLabel='HUD CoC renewal recipient for HMIS',
                      note='HMIS coordination only. The FY2024 wording belongs to the title. HUD awarded this renewal in FY2025. Housing operation is unverified.')
        elif pid=='ORG-AZ-CPLC':
            categories=['funding']
            view=dict(label=r['title'],roleLabel='Reported ESG subrecipient or contractor',
                      note='Phoenix reports a subgrant or contract award. The form does not distinguish the two roles.')
        elif pid in ('ORG-AZ-FRONTERA-CENTER','ORG-AZ-PRIMAVERA'):
            title='Magnotto House' if pid=='ORG-AZ-FRONTERA-CENTER' else 'Men’s Shelter, Casa Paloma, Family Pathways and Star Village'
            require(title.replace(', ',' / ').replace(' and ',' / ') in r['limit'],'reservation heading')
            view=dict(label=title,roleLabel='Named state reservation party',
                      note='One reservation for the listed party. Execution and payment remain unverified.')
        elif role=='annual_credit_reporter':
            categories=['funding','projects']
            view=dict(label=r['desc'].split(';')[0],roleLabel='State reporter of annual federal credits',
                      note='ADOH reports the annual reservation. The report does not establish an agency receipt, developer payment or occupancy.')
        elif role=='quarterly_spending_reporter':
            categories=['projects']
            context='state_report'
            contract=r['id'].split('HTFQ1-')[-1]
            caution={'917-26':' Tucson appears in the name. Phoenix is the listed city. Service area is unconfirmed.',
                     '925-24':' COPE appears in the title. The name alone does not identify the recipient.'}.get(contract,'')
            view=dict(label=r['title'].split(' — HTF Q1 SFY2027')[0],roleLabel='State reporter of quarterly HTF spending',
                      note='Contract '+contract+'. ADOH reports the expenditure. The record does not establish who paid or received cash.'+caution)
        require(categories or context or questions,'no reviewed category decision')
        result[relationship_id(edge)]=dict(categories=categories,spendingContext=context,questions=questions,**view)
    if len(records)==2598:
        from post213_evidence import question_projection
        return question_projection(result,records)
    if len(records)==2571:
        from post212_evidence import question_projection
        return question_projection(result,records)
    return dict(byRelationship=result,questionIndex={qkey:dict(id=tracker['label'],status=tracker['status'],
                needed=tracker['needed'],tracker='https://housingaccountabilityproject.org/phoenix/questions.html#'+tracker_id)})
