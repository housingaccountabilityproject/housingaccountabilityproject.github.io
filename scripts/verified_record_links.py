"""Apply explicit canonical aliases and source roles for the Dec. 16 saved records."""
def apply(rows, links, tucson_sources):
    shared = links['sharedSources']
    result = []
    shelter_update = None
    for r in rows:
        # The existing statewide shelter note had two regional placements. Keep
        # one shared result and retain the other Search bookmark as an alias.
        if r['id']=='arizona-shelter-reservations-2026-11-19':
            if shelter_update is not None:
                assert r['live']==shelter_update['live']
                shelter_update.setdefault('aliasKeys',[]).append(r['key'])
                continue
            shelter_update=r
            r.update(scope='shared',region='Arizona — both regions',filterSourceTypes=['Award tables & datasets'],filterPrograms=['State Housing Trust Fund'],filterPairs=[['Award tables & datasets','State Housing Trust Fund']])
        if r['type'] == 'Sources' and r['id'] in shared:
            primary = shared[r['id']]
            if r['id'] != primary:
                continue
            r.update(scope='shared', region='Arizona — both regions', place='Arizona statewide; regional rows labeled separately', key='shared:'+primary)
            aliases = [sid for sid, target in shared.items() if target == primary]
            r['terms'] += ' ' + ' '.join(aliases)
            r['related'] = list(dict.fromkeys(r['related']+aliases))
            r['live'] = 'https://housingaccountabilityproject.org/funding-explorer.html#source-'+primary.lower()
            r['years'] = [2026,2027] if primary.endswith('SHTF2627') else [2026]
            r['period'] = ('FY2026 and FY2027 reservation rounds, kept separate' if primary.endswith('SHTF2627') else 'FY2026 annual federal tax-credit reservations' if 'LIHTC' in primary else 'Q3 SFY2026: January 1–March 31, 2026')
            kind = 'Plans & performance reports' if primary.endswith('HTFQ3') else 'Award tables & datasets'
            program = 'LIHTC' if 'LIHTC' in primary else 'State Housing Trust Fund'
            r.update(filterSourceTypes=[kind], filterPrograms=[program], filterPairs=[[kind, program]])
        elif r['type'] == 'Sources' and r['id'] in tucson_sources and r['id'].startswith('SRC-D16-'):
            r['live'] = 'https://housingaccountabilityproject.org/funding-explorer.html#source-'+r['id'].lower()
            r.update(filterSourceTypes=['Plans & performance reports'], filterPrograms=['CDBG'], filterPairs=[['Plans & performance reports','CDBG']])
            r['years'] = [2019,2020] if r['id'].endswith('CAPER2019') else [2020]
            r['period'] = 'PY2019: July 1, 2019–June 30, 2020' if r['id'].endswith('CAPER2019') else 'City FY2020: July 1, 2019–June 30, 2020'
        if r['type'] == 'Sources' and r['id'] == 'SRC-328':
            r.update(years=[2020],period='City FY2020: July 1, 2019–June 30, 2020')
            r['related'] = list(dict.fromkeys(r['related']+['TUC-D16-CDBG19-CITY']))
            r['filterPrograms'] = sorted(set(r['filterPrograms']+['CDBG']))
            r['filterPairs'] = sorted(set(tuple(p) for p in r['filterPairs']) | {('Audits','CDBG')})
            r['citations'].append({'url':r['url']+'#page=8','label':'PDF p. 8, CFDA 14.218, City FY2020 expenditure total; separate from existing p. 9 HCV citations'})
        if r['id'] in links['records']:
            item = links['records'][r['id']]
            r['terms'] += ' ' + ' '.join(item['aliases'])
            r['recordAliases'] = item['aliases']
            r['related'] = list(dict.fromkeys(r['related']+[a for a in item['aliases'] if a != r['id']]))
            r.update(filterSourceTypes=[item['sourceType']], filterPrograms=[item['program']], filterPairs=[[item['sourceType'],item['program']]])
        if r['id'] in links['aliases']:
            item = links['aliases'][r['id']]
            r['terms'] += ' ' + ' '.join(item['ids'])
            r['recordAliases'] = [alias for alias in item['ids'] if not alias.startswith(('SRC-','PHX-SRC-'))]
            r['related'] = list(dict.fromkeys(r['related']+item['ids']))
            r['filterSourceTypes'] = list(dict.fromkeys(r['filterSourceTypes']+[item['sourceType']]))
            r['filterPrograms'] = list(dict.fromkeys(r['filterPrograms']+[item['program']]))
            r['filterPairs'] = list(dict.fromkeys(tuple(p) for p in r['filterPairs']+[[item['sourceType'],item['program']]]))
        if r['type']=='Sources' and r['id'] in links['fundingSourceStages']:
            item=links['fundingSourceStages'][r['id']]
            r.update(filterSourceTypes=[item['sourceType']],filterPrograms=[item['program']],filterPairs=[[item['sourceType'],item['program']]],limit=item['limit'])
        result.append(r)
    return result
