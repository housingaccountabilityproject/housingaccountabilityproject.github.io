"""Validate public relationships against exact Search rows before projection."""
from datetime import date
import hashlib
import json
import re
import unicodedata

# Each role defines an admissible record class and evidence test. Add new roles
# deliberately. Name matching alone is never sufficient to assign one.
ROLES = {'renewal_recipient', 'esg_named', 'site_operator', 'approving_agency'}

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
        name=normalized(providers[pid]['name'])
        if role=='renewal_recipient':
            require(r['stage']=='HUD renewal award' and r['program']=='Continuum of Care'
                    and r['type']=='Funding' and edge['period']=='record','award basis')
            recipient=providers[pid]['name']
            require(any(ptr.startswith('extraSources:') and
                        (', '+recipient+', '+r['desc']+',') in r['extraSources'][int(ptr.split(':')[1])]['locator']
                        for ptr in edge['evidence']),'missing named award evidence')
            require('citations:0' in edge['evidence'] and r['desc'] in r['locator'],'missing award schedule')
        elif role=='esg_named':
            require(r['type']=='Funding' and r['program']=='ESG' and 'subgrant or contract' in r['stage']
                    and normalized(r['desc'])==name and 'citations:0' in edge['evidence']
                    and edge['period']=='record','ESG attribution')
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
    require(providers and {pid for pid,_,_ in seen}==set(providers),'unlinked provider')
    return registry
