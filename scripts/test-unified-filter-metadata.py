#!/usr/bin/env python3
"""Prevent namespace collisions and document/program cross-contamination."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from unified_filter_metadata import apply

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
print('PASS document-specific program links, URL collision guard and Girasol hold')
# Every added program association must have an explicit funding/source ID and
# matching official URL in the same region. No original record field may change.
import hashlib,json
root=Path(__file__).resolve().parents[1]
rows=json.loads((root/'assets/unified-search-data.js').read_text().split('=',1)[1].split(';\n',1)[0])
original=[{k:v for k,v in row.items() if k not in {'filterPairs','filterSourceTypes','filterPrograms'}} for row in rows]
gir=next(r for r in original if r['scope']=='phoenix' and r['id']=='PHX-WEB-020')
board='https://phoenixida.com/wp-content/uploads/2026/10/10152026-Board-of-Directors-Meeting-Results_POSTED.pdf#page=2'
assert gir['citations'][-1]=={'url':board,'label':'Phoenix IDA · October 15, 2026 Board results · PDF p. 2, item 6'}
gir['citations']=gir['citations'][:-1]
assert hashlib.sha256(json.dumps(original,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()=='d434d31b380eec434ae7ddf348d32d734b568266946293b3919c6c9ce505b9f3'
funding=[r for r in rows if r['type']=='Funding']
from unified_filter_metadata import doc_url
reviewed=json.loads((root/'data/unified-source-program-review.json').read_text())
registry={r['id']:r for r in json.loads((root/'data/phoenix-records.json').read_text())['sources']}
public_records={r['id']:r for r in json.loads((root/'data/phoenix-records.json').read_text())['records']}
tucson_review=json.loads((root/'data/unified-tucson-source-program-review.json').read_text())
from lxml import html
funding_doc=html.parse(str(root/'funding-explorer.html'))
for row in rows:
 if row['type']!='Sources': continue
 urls={doc_url(c.get('url')) for c in row.get('citations',[])}-{''}
 for program in row['filterPrograms']:
  from_funding=any(f['scope']==row['scope'] and row['id'] in f['related'] and program in f['program'].split(' · ') and urls & ({doc_url(c.get('url')) for c in f.get('citations',[])+f.get('extraSources',[])}-{''}) for f in funding)
  entry=reviewed.get(row['id']) if row['scope']=='phoenix' else None
  from_registry=bool(entry and entry['program']==program and entry['url']==registry[row['id']]['url'] and entry['record']==registry[row['id']]['metadata']['date_basis_url'] and row['id'] in public_records[entry['linked_record_id']]['source_ids'] and doc_url(entry['url']) in urls)
  from_tucson=False
  for item in tucson_review.get(row['id'],[]) if row['scope']=='tucson' else []:
   card=funding_doc.xpath('//article[@id=$id]',id=item['record'].lower())
   if item['program']==program and len(card)==1 and card[0].get('data-group','').lower()==program.lower() and row['id'] in ' '.join(card[0].itertext()): from_tucson=True
  assert from_funding or from_registry or from_tucson,(row['id'],program)
print('PASS 1,867 original records preserved except the verified Girasol citation; all source-program links supported')
assert next(r for r in rows if r['scope']=='tucson' and r['id']=='SRC-074')['filterPrograms']==[]
assert next(r for r in rows if r['scope']=='phoenix' and r['id']=='PHX-CITY-027')['filterPrograms']==['Public Housing Capital Fund']
assert len(reviewed)==18
assert len(tucson_review)==7
assert set(next(r for r in rows if r['scope']=='tucson' and r['id']=='SRC-023')['filterPrograms'])=={'CDBG','HOME','ESG'}
print('PASS SRC-074 remains unlinked pending path identity; Phoenix audit has only its explicitly cited program')
bell=next(r for r in rows if r['scope']=='phoenix' and r['id']=='question-bell-06')
assert 'Certificates & inspections' in bell['filterSourceTypes']
assert not bell['filterPrograms'] and not bell['filterPairs']
print('PASS existing Bell certificate references support type only, without inferred program')
