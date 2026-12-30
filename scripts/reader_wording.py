"""Exact approved #214 prose transition, independent of evidence and role data."""
import copy
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INPUT_SHA256 = 'e06427a714958940212a998dc2474ad108ca179e05d92541348690a2cc3b4c24'


def pin(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False,
                                     separators=(',', ':')).encode()).hexdigest()


def approved():
    raw = (ROOT / '_data/reader-wording.json').read_bytes()
    assert hashlib.sha256(raw).hexdigest() == INPUT_SHA256, 'Unreviewed wording input'
    return json.loads(raw)


def row_scope(rows):
    assert len(rows) in (2470, 128, 2598), 'Unexpected wording record set'
    return {2470: 'core', 128: 'cards', 2598: 'rows'}[len(rows)]


def change_rows(rows, reverse=False):
    t = approved()
    scope = row_scope(rows)
    before, after = ('after', 'before') if reverse else ('before', 'after')
    assert pin(rows) == t['pins'][scope + before.title()], 'Unreviewed Search wording or metadata'
    result = copy.deepcopy(rows)
    by_key = {r['key']: r for r in result}
    assert len(by_key) == len(result)
    for e in t['recordFields']:
        if e['key'] not in by_key:
            continue
        row = by_key[e['key']]
        assert e['field'] in {'desc', 'limit', 'evidenceNotes'}
        assert row[e['field']] == e[before]
        row[e['field']] = e[after]
    assert pin(result) == t['pins'][scope + after.title()], 'Wording transition differs from review'
    return result


def original_rows(rows):
    """Validate either exact generation stage before replaying historical guards."""
    t = approved()
    if pin(rows) == t['pins'][row_scope(rows) + 'Before']:
        return rows
    return change_rows(rows, reverse=True)


def apply_registry(registry):
    t = approved()
    assert pin(registry) == t['pins']['registryBefore'], 'Provider projection changed before wording'
    result = copy.deepcopy(registry)
    for e in t['relationship_note_changes']:
        view = result['accountability']['byRelationship'][e['relationship']]
        assert e['field'] == 'note' and view['note'] == e['before']
        view['note'] = e['after']
    assert pin(result) == t['pins']['registryAfter'], 'Provider projection differs from reviewed wording'
    return result


def original_overviews(review):
    t = approved()
    assert pin(review) == t['pins']['overviewInputAfter'], 'Unreviewed provider overview change'
    result = copy.deepcopy(review)
    profiles = {p['id']: p for p in result['profiles']}
    for e in t['provider_overview_changes']:
        for field, change in e['fields'].items():
            assert field in {'purpose', 'notes', 'serviceArea'}
            assert profiles[e['id']][field] == change['after']
            profiles[e['id']][field] = change['before']
    assert pin(result) == t['pins']['overviewInputBefore'], 'Original provider details changed'
    return result
