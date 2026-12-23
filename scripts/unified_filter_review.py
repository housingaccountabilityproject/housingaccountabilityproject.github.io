"""Compare each candidate row with the pinned #173 index, independent of HEAD."""
import hashlib
import json
from pathlib import Path
import subprocess

BASE = '3715e2b53a3bc86556edd8cea9936d2daa428cfa'
INDEX = 'assets/unified-search-data.js'
REVIEWED = {
    'phoenix:phoenix:PHX-WEB-007', 'phoenix:phoenix:PHX-WEB-020', 'tucson:SRC-328',
    'tucson:tucson:arizona-shelter-reservations-2026-11-19',
    'tucson:tucson:pima-state-reservations-2026-11-19',
}
LEAD = 'Lead Hazard Reduction'
TAX = 'Low-Income Housing Tax Credit (LIHTC)'
ALIAS = {'Lead hazard reduction': LEAD, 'LIHTC': TAX}
COUNTY = {f'PHX-SRC-{n:03d}' for n in range(30, 35)}
REVIEW_DATE = ('Tucson PY2024 CAPER covers July 1, 2024–June 30, 2025. '
               'The source was reviewed November 2, 2026. '
               'The entry has no stated publication or update date.')


def digest(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def pinned_index(root):
    raw = subprocess.check_output(['git','show',f'{BASE}:{INDEX}'], cwd=root)
    rows = json.loads(raw.decode().split('=', 1)[1].split(';\n', 1)[0])
    assert digest(rows) == '542c1510462755243b4a5ee19651dfc2dbc28cb2021f0f26165c07806c10706d'
    return rows


def verify_projection(before, after):
    if len(after)!=2177:
        from december_review_projection import legacy_projection
        after=legacy_projection(after)
    assert len(before) == 2133 and len(after) == 2177
    old = {row['key']: row for row in before}
    new = {row['key']: row for row in after}
    assert len(old) == len(before) and len(new) == len(after)
    removed = 'phoenix:tucson:arizona-shelter-reservations-2026-11-19'
    assert old.keys() - new.keys() == {removed}
    assert new[removed.replace('phoenix:', 'tucson:')]['aliasKeys'] == [removed]
    assert [k for k in old if k in new] == [k for k in new if k in old]
    # Freeze every field on the reviewed Dec. 16–17 additions and updates,
    # including the tax-credit menu labels on the exact reviewed rows.
    additions = [row for k, row in new.items() if k not in old]
    assert len(additions) == 45
    assert digest(additions) == '039f0c7ddfc0c1acae2e0141419bb6d670f94c4fb6de57f0e3c2a5d2b830d39e'
    assert digest([new[k] for k in old if k in REVIEWED]) == 'c494f4f3b3a545c40a09c2cb25d643347f70e946d4ed3560f8b27010f3c8642f'
    # This independent oracle uses registered source IDs + their primary
    # URLs. Production classification uses the five official URL identities.
    urls = {r['url']: r['id'] for r in before if r['scope']=='phoenix' and r['id'] in COUNTY}
    assert len(urls) == 5
    audits = []
    for k, row in old.items():
        if k in REVIEWED or k == removed:
            continue
        target = dict(row)
        if k in ('tucson:tucson:research-updates.html#pub-001','tucson:tucson:research-updates.html#pub-003'):
            target['period'] = REVIEW_DATE
        target['filterPrograms'] = [ALIAS.get(p, p) for p in row['filterPrograms']]
        target['filterPairs'] = [[t, ALIAS.get(p, p)] for t,p in row['filterPairs']]
        url = row['url'].split('#')[0]
        if url in urls:
            assert row['scope'] == 'phoenix' and (urls[url] == row['id'] or urls[url] in row['related'])
            assert all(c['url'].split('#')[0] == url for c in row['citations'] + row.get('extraSources', []))
            assert not row['filterSourceTypes'] and not row['filterPairs']
            target['filterSourceTypes'] = ['Audits']
            target['filterPairs'] = [['Audits', p] for p in sorted(target['filterPrograms'])]
            audits.append(k)
        assert new[k] == target, (k, [f for f in new[k].keys() | target.keys() if new[k].get(f) != target.get(f)])
    assert len(audits) == 74 and sum(new[k]['type']=='Funding' for k in audits) == 69
    assert old['phoenix:phoenix:source-PHX-CITY-027'] == new['phoenix:phoenix:source-PHX-CITY-027']

    def members(rows, label, kind=None):
        return {(r['scope'], r['id']) for r in rows if
                ([kind, label] in r['filterPairs'] if kind else label in r['filterPrograms'])}

    for short, full in ALIAS.items():
        left, right = members(before, short), members(before, full)
        assert (len(left), len(right)) == ((15,5) if full==LEAD else (3,7))
        assert left.isdisjoint(right)
        assert not members(after, short)
        assert members(after, full) & {(r['scope'],r['id']) for r in before if r['key'] not in REVIEWED} == left | right
        assert len(members(after, full)) == (20 if full==LEAD else 25)
    assert members(after, LEAD, 'Audits') == members(after, LEAD)
    assert all('14.900' in r['locator'] for r in after if r['type']=='Funding' and LEAD in r['filterPrograms'])
    assert sum(r['type']=='Funding' and LEAD in r['filterPrograms'] for r in after) == 13
    for kind, count in [('Audits',2), ('Award tables & datasets',16), ('Board & council records',2), ('Plans & performance reports',5)]:
        assert len(members(after, TAX, kind)) == count
    assert members(before, 'HOPWA') == members(after, 'HOPWA')
    print('PASS exact main-to-candidate projection, 74 audit cards, 20 Lead, 10 prior + 15 new LIHTC and HOPWA control')


if __name__ == '__main__':
    import sys
    rows = json.loads(Path(sys.argv[1]).read_text().split('=', 1)[1].split(';\n', 1)[0])
    verify_projection(pinned_index(Path(__file__).resolve().parents[1]), rows)
