#!/usr/bin/env python3
"""Prevent namespace collisions and document/program cross-contamination."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from unified_filter_metadata import apply
from unified_filter_review import ALIAS, pinned_index, verify_projection

def source(id,url,extra=None):
 return {'scope':'tucson','id':id,'title':'City single audit','type':'Sources','url':url,'citations':[{'url':url,'label':'Single audit'}]+(extra or []),'related':[],'program':''}
def fund(id,source_id,url,program):
 return {'scope':'tucson','id':id,'title':'Funding','type':'Funding','url':url,'citations':[{'url':url,'label':'Source'}],'related':[source_id],'program':program}
a='https://example.gov/audit.pdf';b='https://example.gov/notice.pdf';c='https://example.gov/other.pdf'
s=source('SRC-1',a,[{'url':b,'label':'Public notice'}]);f=fund('FUND-1','SRC-1',b,'Program B');wrong=fund('FUND-2','SRC-1',c,'Unlinked program');
apply([s,f,wrong],{('tucson','SRC-1')});assert 'Program B' in s['filterPrograms'];assert 'Unlinked program' not in s['filterPrograms'];assert ['Notices','Program B'] in s['filterPairs'];assert ['Audits','Program B'] not in s['filterPairs']
same_name=source('SRC-2','https://one.example.gov/path/shared.pdf');other=fund('FUND-3','SRC-2','https://two.example.gov/path/shared.pdf','Wrong program')
apply([same_name,other],{('tucson','SRC-2')});assert not same_name['filterPrograms']
g=source('PHX-WEB-020',a);g['scope']='phoenix';g['title']='Girasol redevelopment';apply([g]);assert not g['filterSourceTypes'] and not g['filterPrograms'] and not g['filterPairs']
# Neither SEFA alone nor a matching filename at another host is identity.
for link,expected in [
 ('https://www.azauditor.gov/sites/default/files/2026-03/MaricopaCountyJune30_2025SingleAudit.pdf',['Audits']),
 ('https://example.gov/sites/default/files/2026-03/MaricopaCountyJune30_2025SingleAudit.pdf',[]),
 ('https://www.azauditor.gov/sites/default/files/2026-03/Other.pdf',[])]:
 doc=source('PHX-SRC-034',link)
 doc.update(scope='phoenix',title='Funding source PHX-SRC-034',citations=[{'url':link,'label':'SEFA'}])
 related=fund('FUND-1','PHX-SRC-034',link+'#page=20','Program A')
 related['scope']='phoenix'
 apply([doc,related],{('phoenix','PHX-SRC-034')})
 assert doc['filterSourceTypes']==related['filterSourceTypes']==expected
print('PASS document-specific program links, URL collision guard, SEFA negative controls and Girasol hold')
# Every added program association must have an explicit funding/source ID and
# matching official URL in the same region. No original record field may change.
import hashlib,json
root=Path(__file__).resolve().parents[1]
from _january_transition import verify_search, read
actual = (root/'assets/unified-search-data.js').read_bytes()
candidate = read(verify_search(actual), 'UNIFIED_RECORDS')
january = read(actual, 'UNIFIED_RECORDS')
for old, current in zip(candidate, january[:-3], strict=True):
 assert all(current.get(field) == old.get(field) for field in
            ('key','id','scope','type','filterPairs','filterPrograms','filterSourceTypes','facetValues'))
for new in january[-3:]:
 assert new['type']=='Questions' and not any(new[field] for field in
                                             ('filterPairs','filterPrograms','filterSourceTypes'))
from reader_wording import change_rows
from post215_evidence import restore_records as restore_dec30
candidate=change_rows(restore_dec30(candidate),reverse=True)
# Run the immutable historical checks on the pinned projection only after
# proving each candidate row equal to it plus the exact reviewed changes.
rows=pinned_index(root)
verify_projection(rows,candidate)
nine=json.loads((root/'data/unified-nine-findings-review.json').read_text())
nine_ids={r['id'] for r in nine}
assert len(nine_ids)==9
# Only the two reviewed Centerline records have successor evidence. Verify
# the full successor and apply the historic row checks to their pinned originals.
from post212_evidence import restore_records
from post213_evidence import restore_records as restore_post213
predecessor=restore_records(restore_post213(candidate))
for finding in nine:
 current,=[r for r in candidate if r['scope']=='phoenix' and r['id']==finding['id']]
 if finding['id'] in {'PHX-WEB-047','PHX-WEB-048'}:
  assert current['desc'].startswith(finding['desc']) and current['desc']!=finding['desc']
  assert current['citations'][:len(finding['citations'])]==finding['citations']
  assert {**current,'desc':finding['desc'],'citations':finding['citations']}==finding
  assert [r for r in predecessor if r['key']==current['key']]==[finding]
 else:
  assert current==finding
# Verify the new rows and linked source placements independently of previous snapshots.
expansion=set()
for scope in ('tucson','phoenix'):
 register=json.loads((root/'_data'/(scope+'_funding.json')).read_text())
 for entry in (register.get('records') or register['rows']):
  if entry.get('reviewBatch')!='funding-20261215': continue
  expansion.add((scope,entry['id']))
  expansion.add((scope,entry.get('source') or entry['citations'][0]['source']))
added_rows=[r for r in candidate if (r['scope'],r['id']) in expansion]
assert len(expansion)==len(added_rows)==259
assert sum(r['type']=='Funding' for r in added_rows)==180
assert hashlib.sha256(json.dumps(added_rows,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()=='62888c2b2f42d9d1a3284464caa82c76cba5d85a354bf0e673bb80a58a447e7a'
original=[{k:v for k,v in row.items() if k not in {'filterPairs','filterSourceTypes','filterPrograms'}} for row in rows if (row['scope'],row['id']) not in expansion and not (row['scope']=='phoenix' and row['id'] in nine_ids)]
gir=next(r for r in original if r['scope']=='phoenix' and r['id']=='PHX-WEB-020')
board='https://phoenixida.com/wp-content/uploads/2026/10/10152026-Board-of-Directors-Meeting-Results_POSTED.pdf#page=2'
assert gir['citations'][-1]=={'url':board,'label':'Phoenix IDA · October 15, 2026 Board results · PDF p. 2, item 6'}
gir['citations']=gir['citations'][:-1]
falcon=next(r for r in original if r['scope']=='phoenix' and r['id']=='PHX-WEB-040' and r['type']=='Funding')
suffix=' The project’s actual HOME funding year remains unestablished. The separate LIHTC award is not project spending.'
assert falcon['desc'].endswith(suffix)
falcon['desc']=falcon['desc'][:-len(suffix)]
price=next(r for r in original if r['scope']=='tucson' and r['id']=='county-price-funding-2026' and r['type']=='Funding')
annotations=json.loads((root/'data/funding-browser-periods.json').read_text())['records']
# Pin the six approved URL/locator pairs to their specific records before
# comparing the remaining fields with the original preservation checksum.
added={}
for rid,count in [('PHX-WEB-039',2),('PHX-WEB-040',2),('PHX-WEB-043',1),('PHX-WEB-049',1)]:
 record=next(r for r in original if r['scope']=='phoenix' and r['type']=='Funding' and r['id']==rid)
 evidence=next(a for a in annotations if a['scope']=='phoenix' and a['id']==rid)['programPeriod']['evidence']
 added[rid]=record['citations'][-count:]
 assert added[rid]==[{'url':e['url'],'label':e['locator']} for e in evidence]
 record['citations']=record['citations'][:-count]
assert hashlib.sha256(json.dumps(added,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()=='a01dcae74a5f9e6056425003e85ebf3a87d4c5a9df012703c0c64ccc83238d33'
annotation=next(r for r in annotations if r['scope']=='tucson' and r['id']=='county-price-funding-2026')
parts=annotation['programPeriod']['periods'][1:4]
prefix=annotation['readerExplanation']+' '+' '.join([f"{p['label']}: July 1, 2026–June 30, 2029" for p in parts[:2]]+[parts[2]['label']])+' '
assert price['desc'].startswith(prefix)
price['desc']=price['desc'][len(prefix):]
for scope,rid in [('tucson','craycroft-financing-2026'),('tucson','county-price-funding-2026'),('phoenix','MC-HOME-WEB-001')]:
 record=next(r for r in original if r['scope']==scope and r['id']==rid and r['type']=='Funding')
 checked=next(r for r in annotations if r['scope']==scope and r['id']==rid)['review']['checked_on']
 assert checked=='2026-11-13'
 suffix=' Funding-period evidence checked: '+checked+'.'
 assert record['desc'].endswith(suffix)
 record['desc']=record['desc'][:-len(suffix)]
for sid in ('PHX-R4-001','PHX-R4-002'):
 source=next(r for r in original if r['scope']=='phoenix' and r['id']==sid and r['type']=='Sources')
 assert source['related'][-1]=='PHX-WEB-028'
 source['related']=source['related'][:-1]
# The seven Tucson records gained citations, and the two Bell corrections
# also update the shared coverage note and its activity-query description.
# Pin every non-filter field, including the reviewed changes, without omissions.
# The two Phoenix Census background cards now live in the Research Library links.
assert len(original)==1865
assert hashlib.sha256(json.dumps(original,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()=='55f647b3dbb8b7064ae920e129263ba0449724eb3736ce7d1cd53888b18b1239'
rows=candidate
funding=[r for r in rows if r['type']=='Funding']
# Independently verify each source-type/program pairing on the funding card.
plans='Plans & performance reports'
tables='Award tables & datasets'
expected={
 'FUND-PUB-001':([plans],['CDBG']),
 'FUND-PUB-003':([plans],['HOME']),
 'FUND-PUB-006':([plans],['ESG']),
 'FUND-PUB-007':(['Audits','Board & council records'],['Housing Choice Vouchers']),
 'coc-request-2026':([tables],['Continuum of Care']),
 'county-funding-fy27-q1':([plans],['CDBG','Pima County Affordable Housing Fund']),
 'federal-allocations-2026':([tables,plans],['CDBG','ESG','HOME','HOPWA']),
}
for rid,(types,programs) in expected.items():
 card,=[row for row in funding if row['scope']=='tucson' and row['id']==rid]
 assert card['filterPrograms']==programs and card['filterSourceTypes']==types,rid
 assert card['filterPairs']==sorted([t,p] for t in types for p in programs),rid
 assert card['live'].endswith('/funding-explorer.html#'+rid.lower()),rid
print('PASS 16 exact Tucson pairings, seven retained Explorer destinations')
from unified_filter_metadata import doc_url
reviewed=json.loads((root/'data/unified-source-program-review.json').read_text())
registry={r['id']:r for r in json.loads((root/'data/phoenix-records.json').read_text())['sources']}
public_records={r['id']:r for r in json.loads((root/'data/phoenix-records.json').read_text())['records']}
tucson_review=json.loads((root/'data/unified-tucson-source-program-review.json').read_text())
assert tucson_review['SRC-074']==[{'record':'FUND-PUB-034','program':'CDBG'},{'record':'FUND-PUB-103','program':'HOME'},{'record':'FUND-PUB-076','program':'ESG'},{'record':'FUND-PUB-131','program':'HOPWA'}]
from lxml import html
funding_doc=html.parse(str(root/'funding-explorer.html'))
links=json.loads((root/'_data/dec16_record_links.json').read_text())
by_id={(x['scope'],x['id']):x for x in rows}
def reviewed_link(row, program, urls):
 # The five new source cards name their corresponding action or finding.
 sid=row['id']
 if sid in {'PHX-SRC-FM17-HEAT-FINAL','PHX-SRC-FM17-HEAT-DEC15','PHX-SRC-FM17-AFA1215','SRC-FM17-PHA59','PHX-SRC-FM17-HSC'}:
  return any(sid in peer['related'] and program in peer['filterPrograms']
             and any(doc_url(c['url']) in urls for c in peer['citations'])
             for peer in rows if peer['scope']==row['scope'] and peer['id'] in row['related'])
 if sid in {'PHX-WEB-007','PHX-WEB-020'}:
  ref='PHX-SRC-D16-LIHTC2026' if sid=='PHX-WEB-007' else 'PHX-SRC-FM17-AFA1215'
  key=('shared',links['sharedSources'][ref]) if sid=='PHX-WEB-007' else ('phoenix',ref)
  return ref in row['related'] and program in by_id[key]['filterPrograms'] and doc_url(by_id[key]['url']) in urls
 if row['scope']=='shared':
  return any(any(links['sharedSources'].get(x)==sid for x in f['related']) and program in f['filterPrograms']
             and any(doc_url(c['url']) in urls for c in f['citations']) for f in funding)
 if sid=='PHX-ON-PROJECT-067':
  wild=by_id['phoenix','PHX-D16-LIHTC-WILDROSE']
  return program=='HOME' and links['fundingSourceStages'][sid]['program']==program and any(
   c['id']==sid and doc_url(c['url']) in urls and 'S-52104' in c['locator'] for c in wild['extraSources'])
 return False

for row in rows:
 if row['type']!='Sources': continue
 urls={doc_url(c.get('url')) for c in row.get('citations',[])}-{''}
 for program in row['filterPrograms']:
  from_funding=any(f['scope']==row['scope'] and row['id'] in f['related'] and program in [ALIAS.get(p,p) for p in f['program'].split(' · ')] and urls & ({doc_url(c.get('url')) for c in f.get('citations',[])+f.get('extraSources',[])}-{''}) for f in funding)
  entry=reviewed.get(row['id']) if row['scope']=='phoenix' else None
  from_registry=bool(entry and entry['program']==program and entry['url']==registry[row['id']]['url'] and entry['record']==registry[row['id']]['metadata']['date_basis_url'] and row['id'] in public_records[entry['linked_record_id']]['source_ids'] and doc_url(entry['url']) in urls)
  from_tucson=False
  for item in tucson_review.get(row['id'],[]) if row['scope']=='tucson' else []:
   card=funding_doc.xpath('//article[@id=$id]',id=item['record'].lower())
   if len(card)==1:
    matches=card[0].get('data-group','').lower()==program.lower()
    if row['id']=='SRC-074':
     matches=' '.join(card[0].xpath('.//h3')[0].itertext()).strip()==program+' · HUD formula allocation'
     assert any(a.get('href')=='https://www.hud.gov/sites/default/files/CPD/documents/FY2026-Formula-Allocations-All-Grantees.xlsx' for a in card[0].xpath('.//a[@href]'))
    if item['program']==program and matches and row['id'] in ' '.join(card[0].itertext()): from_tucson=True
  assert from_funding or from_registry or from_tucson or reviewed_link(row,program,urls),(row['id'],program)
print('PASS 1,865 records match the reviewed field checksum and all source-program links are supported')
assert next(r for r in rows if r['scope']=='tucson' and r['id']=='SRC-074')['filterPrograms']==['CDBG','ESG','HOME','HOPWA']
assert next(r for r in rows if r['scope']=='phoenix' and r['id']=='PHX-CITY-027')['filterPrograms']==['Public Housing Capital Fund']
assert len(reviewed)==18
assert len(tucson_review)==8
assert set(next(r for r in rows if r['scope']=='tucson' and r['id']=='SRC-023')['filterPrograms'])=={'CDBG','HOME','ESG'}
print('PASS SRC-074 has exactly four verified programs; Phoenix audit has only its explicitly cited program')
bell=next(r for r in rows if r['scope']=='phoenix' and r['id']=='question-bell-06')
assert 'Certificates & inspections' in bell['filterSourceTypes']
assert not bell['filterPrograms'] and not bell['filterPairs']
print('PASS existing Bell certificate references support type only, without inferred program')
