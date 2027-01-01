#!/usr/bin/env python3
"""Verify every approved field and protected field against immutable #214."""
from collections import Counter
from pathlib import Path
import copy
import json
import subprocess
import tempfile
import reader_wording as w
from _january_transition import verify_search, verify_registry
from post215_evidence import restore_records
from post215_registry import restore_registry, restore_projection

ROOT=Path(__file__).resolve().parents[1]
t=w.approved()
def baseline(path):
    return subprocess.check_output(['git','show',t['base']+':'+path],cwd=ROOT).decode()
def js(text,name):
    return json.JSONDecoder().raw_decode(text.split('window.'+name+'=')[1])[0]
def words(value):
    return len((' '.join(value)if isinstance(value,list)else value).split())
def rejects(call):
    try: call()
    except (AssertionError,ValueError,KeyError): return
    raise AssertionError('Accepted unrelated wording mutation')
old_text=baseline('assets/unified-search-data.js')
new_text=verify_search((ROOT/'assets/unified-search-data.js').read_bytes()).decode()
old=js(old_text,'HAP_UNIFIED_RECORDS')+js(old_text,'HAP_PUBLIC_PASSAGES')['cards']
new=js(new_text,'HAP_UNIFIED_RECORDS')+js(new_text,'HAP_PUBLIC_PASSAGES')['cards']
new=restore_records(new)
assert w.pin(old)==t['pins']['rowsBefore'] and w.pin(new)==t['pins']['rowsAfter']
assert w.change_rows(old)==new and w.change_rows(new,reverse=True)==old
assert [r['key']for r in old]==[r['key']for r in new]
assert len(new)==len({r['key']for r in new})==2598
approved={(e['key'],e['field']):(e['before'],e['after'])for e in t['recordFields']}
actual={};protected=0;total=0
for a,b in zip(old,new):
    assert set(a)==set(b)
    for field in a:
        total+=1
        if field not in {'desc','limit','evidenceNotes'}:
            assert a[field]==b[field];protected+=1
        if a[field]!=b[field]: actual[a['key'],field]=(a[field],b[field])
assert actual==approved and len(actual)==2346
assert total==70589 and protected==63136
assert len({key for key,field in actual})==2229
assert sum(words(a)-words(b)for a,b in actual.values())==26150
a=js(old_text,'HAP_PUBLIC_PASSAGES');b=js(new_text,'HAP_PUBLIC_PASSAGES')
assert dict(a,cards=[])==dict(b,cards=[]) and len(a['extensions'])==53
assert js(old_text,'HAP_UNIFIED_META')==js(new_text,'HAP_UNIFIED_META')
reg=json.loads((ROOT/'_data/providers.json').read_text())
reg=restore_registry(reg)
assert reg==json.loads(baseline('_data/providers.json'))
assert len(reg['providers'])==62 and len(reg['links'])==431
assert len({(v['provider'],v['record'])for v in reg['links']})==431
assert len({v['record']for v in reg['links']})==318
assert reg['reviewedThrough']=='2026-12-30'
old_registry=js(baseline('assets/provider-registry.js'),'HAP_PROVIDER_REGISTRY')
new_registry=js(verify_registry((ROOT/'assets/provider-registry.js').read_bytes()).decode(),'HAP_PROVIDER_REGISTRY')
new_registry=restore_projection(new_registry)
assert w.apply_registry(old_registry)==new_registry
views=old_registry['accountability']['byRelationship']
assert sum('note'not in v for v in views.values())==43
for key,a in views.items():
    b=new_registry['accountability']['byRelationship'][key]
    assert {k:v for k,v in a.items()if k!='note'}=={k:v for k,v in b.items()if k!='note'}
    if 'note'not in a: assert a==b
overview=json.loads((ROOT/'_data/provider-overviews.json').read_text())
assert w.original_overviews(overview)==json.loads(baseline('_data/provider-overviews.json'))
public=js((ROOT/'assets/provider-overviews.js').read_text(),'HAP_PROVIDER_OVERVIEWS')
assert public=={k:overview[k]for k in ('version','reviewedThrough','profiles')}
assert w.pin(public)==t['pins']['overviewsAfter']
assert len(t['provider_overview_changes'])==8
assert sum(len(e['fields'])for e in t['provider_overview_changes'])==9
assert len(t['relationship_note_changes'])==147
assert sum(words(c['before'])-words(c['after'])for e in t['provider_overview_changes']for c in e['fields'].values())==24
assert sum(words(e['before'])-words(e['after'])for e in t['relationship_note_changes'])==403
# Retain full-field rejection before historical guards reconstruct original data.
for field in ('desc','limit','title','url','locator','key'):
    mutant=copy.deepcopy(new);mutant[0][field]+=' unapproved'
    rejects(lambda:w.original_rows(mutant))
mutant=copy.deepcopy(new);mutant[0]['citations'].append({'label':'unapproved','url':'https://example.com/'})
rejects(lambda:w.original_rows(mutant))
mutant=copy.deepcopy(new);mutant.reverse();rejects(lambda:w.original_rows(mutant))
mutant=copy.deepcopy(old_registry);mutant['links'][0]['role']='unapproved'
rejects(lambda:w.apply_registry(mutant))
mutant=copy.deepcopy(overview);mutant['profiles'][0]['verifiedDate']='2026-12-30'
rejects(lambda:w.original_overviews(mutant))
mutant=copy.deepcopy(overview);mutant['rules'].append('unapproved')
rejects(lambda:w.original_overviews(mutant))
with tempfile.TemporaryDirectory()as tmp:
    root=Path(tmp);(root/'_data').mkdir()
    (root/'_data/reader-wording.json').write_bytes((ROOT/'_data/reader-wording.json').read_bytes()+b' ')
    original=w.ROOT;w.ROOT=root
    try: rejects(w.approved)
    finally: w.ROOT=original
print(json.dumps(dict(status='PASS',proposals=2502,wordsSaved=26577,fields=70589,protected=63136,extensions=53,search=2660,profiles=62,pairs=431,linkedRecords=318,heldSharedNotes=43,negativeControls=12)))
