"""Validate the approved #215 successor, replaying all earlier role and wording guards."""
from copy import deepcopy
import json
from pathlib import Path

from provider_registry import pin, relationship_id, REVIEWED_ASSIGNMENTS
from reader_wording import approved as wording

ROOT = Path(__file__).resolve().parents[1]
CANONICAL = '5523baa68bcd3f39eb6edd28802f91b74ff9397f47ffc002ba72c5209e844bf5'
PROJECTION = '6ea7e4040e00aae7d2fbd313ca3b5a350a295e79830d288ba3f99c7ed2320ca3'
MILAGRO = 'ORG-AZ-EPHD|tucson:project-pub-003|project_reporter'
MESA = 'ORG-AZ-MESA|phoenix:PHX-AM-MESA-OTS-2025|reporting_city'
MESA_BEFORE = 'Mesa reports 489 unique clients and 86% positive exits for Off the Streets. The exit denominator and destination definitions are missing.'
MESA_AFTER = 'Mesa reports 489 unique Off the Streets clients and 86% positive exits. Rate denominator and positive destinations remain undefined.'
# These #215 source pins precede the independent, exactly guarded wording pass.
PRIOR_PINS = {'tucson:project-pub-003': '009a81651ac5af8398b8cf817d5c85d6031a17849853caa64192c1c6ae818cf7',
 'tucson:sugar-hill-on-stone': '6da27a6450e43f3a9fde7a4134328ffafcb8f76654e9a06cc5eeece5e6fe8fb5',
 'phoenix:project-centerline-on-glendale': 'e98ecd10a719d558b3ac45b859cf41e0a1ad46d89091c607d6f648801972182e',
 'phoenix:phoenix:PHX-WEB-032': '3c34af0f6fda3524ee394b17ccead04fa2da24c2e844cc2d10794d5573d7c0e2',
 'tucson:the-safford': '9d3e09699a8ae8dd0390adabf43fc025cb86d8b6323e36888c60d4a45f286eb3',
 'tucson:belvedere-terrace': '947d2d3fd6b23cc142f647ecba42592b31ccf72df155a4e3f83b470a9ad3974f',
 'tucson:rio-mercado': '84334992d8399689134fd849ebed4a713cd1e306a601e64f829c0a1ef452da04',
 'tucson:lariat-village': '3d7ce20ad74013063ce5dc1c67112532157de20491b726bae0665f8c9ef463dd',
 'tucson:west-point-apartments-ii': '420c4618de06f235c59c35765f6b3bef4b86bd8caa96610181904cba4362327f',
 'tucson:desert-dove-apartments': 'd80aec124fbf5bed330f5c49dabd5622885fae1512da2b6899114ee0c6c72d6e',
 'phoenix:PHX-AM-MESA-OTS-2025': 'cf912391052e39a61ae4e85880f9c09f981a42718d55dc94280497d6f75f6e18',
 'tucson:TUC-SRC-CHRPA-COUNTY-AGREEMENTS-FY24-27': '9a520823bf6b518d773aa1359c112c48c6265254405856cb57fbc9d60ec06a02',
 'tucson:project-pub-005': '7095002a8a58d44f6ea40d95ca978cd62a3eb460a76ecec4eaaf57007ab5783f',
 'tucson:TUC-PROP-OPCS-CY23-24-AUDITED-HUD': '5b0c4a70c4883cbe57e4a13d20937f73cb6b114af790f6822361344e67645bd4',
 'tucson:TUC-PROP-TMM-FY25-HOME-LOANS': '2daf06fcde6ba6fa2c345eb59d6c8eee1d7fa640961af7a1b89d5a800e7deea1',
 'phoenix:PHX-PROP-NAC-OSBORN-CPF-2023': '6c6389493accb61edff7a3d6244a044e291c8939b2deec62c7d4cfbb9364fe7f',
 'tucson:tucson:evidence.html#src-081': '43cb8b22e4b45e5f27fbf08c5bdc07808ea6359d36a5b7f26d227ea5c7de22b7',
 'tucson:TUC-S6-SILVERWOOD-2025': '3750f237e3fd79df1a57afc3874d75679d9aa990a8ec7b1e5a658464c2cdbf0d',
 'phoenix:PHX-S6-ARM-SCHOLAR': 'd0c2e918ad934e5ec4e4fd64550fcc67b4154e542d6582c0fda5e2d9b3d8b190'}
NEW_ROLES = {'ORG-AZ-TUCSON|tucson:TUC-S10-FRY-PBRA-2025|named_organization': ['projects',
                                                                   'outcomes'],
 'ORG-AZ-TUCSON|tucson:TUC-PROP-CIC-ERA-2020-22|council_authorizer': ['projects'],
 'ORG-AZ-MESA|phoenix:PHX-P35-MESA-SUNAIRE-2026|reporting_city': ['projects'],
 'ORG-AZ-GILBERT|phoenix:PHX-P35-GILBERT-AZCEND-NAS-FY25|reporting_jurisdiction': ['projects',
                                                                                   'outcomes'],
 'ORG-AZ-AZCEND|phoenix:PHX-P35-GILBERT-AZCEND-NAS-FY25|service_provider': ['projects',
                                                                            'outcomes'],
 'ORG-AZ-TEMPE|phoenix:PHX-P35-TEMPE-HOPE-RESOLUTIONS|reporting_city': ['projects',
                                                                        'outcomes'],
 'ORG-AZ-TEMPE|phoenix:PHX-P35-TEMPE-SHELTER-TRANSITIONS|reporting_city': ['projects',
                                                                           'outcomes'],
 'ORG-AZ-DES|shared:AZ-P36-DES-DV-SFY25|named_organization': ['funding'],
 'ORG-AZ-COPE|tucson:TUC-S12-COPE-SEQUOIA-FY25|audited_reporter': ['payments'],
 'ORG-AZ-COMPASS|tucson:TUC-S12-COMPASS-COUNTY-FY25|audited_recipient': ['payments'],
 'ORG-AZ-OPCS|tucson:TUC-S12-OPCS-RENT-CY25|expense_reporter': ['payments'],
 'ORG-AZ-OPCS|tucson:TUC-S12-OPCS-VA-CY25|audited_recipient': ['payments'],
 'ORG-AZ-LEAF|phoenix:PHX-S12-LEAF-MAR-RRH-20261201|service_provider': ['outcomes'],
 'ORG-AZ-CASS|phoenix:PHX-S12-CASS-COC-RRH-20261201|service_provider': ['outcomes'],
 'ORG-AZ-UMOM|phoenix:PHX-S12-UMOM-RRH-20261201|service_provider': ['outcomes'],
 'ORG-AZ-UMOM|phoenix:PHX-S12-UMOM-IMPACT-FY26|service_reporter': ['outcomes']}


def restore_registry(registry):
    """Verify all fields and ordering before reversing just the approved transition."""
    from post213_evidence import approved
    assert pin(registry) == CANONICAL, 'Unreviewed provider input'
    old = deepcopy(registry)
    old['links'] = old['links'][:431]
    prior_keys = {e['record'] for e in old['links'] if 'assignment' in e}
    old['roleSources'] = {k: v for k, v in old['roleSources'].items() if k in prior_keys}
    for edge in old['links']:
        key = edge['record']
        if key in PRIOR_PINS:
            edge['reviewedHash'] = PRIOR_PINS[key]
        if relationship_id(edge) == MILAGRO:
            assert edge['assignment']['categories'] == ['projects', 'outcomes']
            edge['assignment']['categories'] = ['projects']
            edge['evidence'] = ['roleSources:0']
            old['roleSources'][key] = old['roleSources'][key][:1]
        if relationship_id(edge) == MESA:
            assert edge['assignment']['note'] == MESA_AFTER
            edge['assignment']['note'] = MESA_BEFORE
    assert pin(old) == approved()['registryAfterSHA256'], 'Unrelated source, role or assignment drift'
    return old


def restore_projection(public):
    assert pin(public) == PROJECTION, 'Unreviewed provider output'
    canonical = {k: v for k, v in public.items() if k not in ('accountability', 'publishedSources')}
    old = restore_registry(canonical)
    old['publishedSources'] = deepcopy(public['publishedSources'])
    original = deepcopy(public['accountability'])
    views = original['byRelationship']
    for rid, categories in NEW_ROLES.items():
        assert views.pop(rid)['categories'] == categories
    assert views[MILAGRO]['categories'] == ['projects', 'outcomes']
    views[MILAGRO]['categories'] = ['projects']
    assert views[MESA]['note'] == MESA_AFTER
    views[MESA]['note'] = MESA_BEFORE
    old['accountability'] = original
    assert pin(old) == wording()['pins']['registryAfter'], 'Prior wording or question status changed'
    return old


def _validated_inputs(registry, rows):
    from post215_evidence import restore_records
    old = restore_registry(registry)
    prior_rows = restore_records(rows)
    records = {r['key']: r for r in rows}
    assert len(records) == len(rows) == 2648
    profiles = {p['id'] for p in registry['providers']}
    assert len(profiles) == len(registry['providers']) == 62 and registry['reviewedThrough'] == '2026-12-30'
    links, sources = registry['links'], registry['roleSources']
    pairs = {(e['provider'], e['record']) for e in links}
    assert len(pairs) == len(links) == 447 and len({k for _, k in pairs}) == 333
    assert len({(e['provider'], e['role'], e['event']) for e in links}) == 447
    assert ('ORG-AZ-DES', 'shared:AZ-P36-DES-AGING-HOUSING-SFY24-26') not in pairs
    assert [relationship_id(e) for e in links[431:]] == list(NEW_ROLES)
    changes = json.loads((ROOT / '_data/post215-evidence.json').read_bytes())['changes']
    by_key = {c['key']: c for c in changes}
    used = set()
    for n, edge in enumerate(links):
        key, rid = edge['record'], relationship_id(edge)
        row = records[key]
        assert edge['provider'] in profiles and edge['status'] == 'verified'
        if key in by_key:
            assert row == by_key[key]['after'] and edge['reviewedHash'] == pin(row)
        if n >= 431:
            spec = edge['assignment']
            assert edge['event'] == row['id'] and edge['period'] == 'record'
            assert edge['role'] in REVIEWED_ASSIGNMENTS
            assert spec['categories'] == NEW_ROLES[rid]
            assert spec['categories'] and set(spec['categories']) <= {'funding', 'projects', 'payments', 'outcomes'}
            assert spec['region'] == row['region'] and all(spec[f] for f in ('note', 'period', 'roleLabel'))
        assert len(edge['evidence']) == len(set(edge['evidence'])) > 0
        for pointer in edge['evidence']:
            kind, number = pointer.split(':')
            assert number.isdecimal()
            index = int(number)
            if 'assignment' in edge:
                assert kind == 'roleSources'
                ref = sources[key][index]
                used.add((key, index))
                if n >= 431 or (rid == MILAGRO and index > 0):
                    change = by_key[key]
                    url = 'https://housingaccountabilityproject.org/december-evidence.html#' + change['fragment']
                    cited = [dict(url=s.get('url') or url, label=s['label']) for s in change['sources']]
                    assert ref in row['citations'] or ref in cited, 'Role source not attached to this record'
            else:
                assert kind in ('citations', 'extraSources')
                ref = row[kind][index]
            assert ref['url'].startswith('https://') and (ref.get('label') or ref.get('locator'))
    assert used == {(k, n) for k, refs in sources.items() for n in range(len(refs))}
    return old, prior_rows


def validate_registry(registry, rows):
    from provider_registry import validate
    old, prior_rows = _validated_inputs(registry, rows)
    assert validate(old, prior_rows) == old
    return registry


def project_registry(registry, rows):
    from provider_registry import project
    old, prior_rows = _validated_inputs(registry, rows)
    prior = project(old, prior_rows)
    assert pin(prior) == wording()['pins']['registryAfter']
    result = dict(registry, publishedSources=prior['publishedSources'], accountability=deepcopy(prior['accountability']))
    views = result['accountability']['byRelationship']
    records = {r['key']: r for r in rows}
    for edge in registry['links']:
        rid = relationship_id(edge)
        if rid == MILAGRO:
            views[rid]['categories'] = edge['assignment']['categories']
        elif rid == MESA:
            views[rid]['note'] = edge['assignment']['note']
        elif rid in NEW_ROLES:
            spec = edge['assignment']
            assert rid not in views
            views[rid] = dict(categories=spec['categories'], spendingContext='role_context' if 'payments' in spec['categories'] else None,
                              questions=[], label=records[edge['record']]['title'], mapped=True, roleLabel=spec['roleLabel'],
                              note=spec['note'], region=spec['region'], period=spec['period'])
    assert len(views) == len(registry['links']) == 447
    assert sum(len(v['questions']) for v in views.values()) == 20
    assert restore_projection(result) == prior
    return result
