#!/usr/bin/env python3
"""Public-only regression checks for namespaces, inventory and resolved arithmetic."""
from pathlib import Path
from lxml import html
import csv, json, re, subprocess
ROOT=Path(__file__).resolve().parents[1]
registry=json.loads((ROOT/'data/source-register.json').read_text())
crosswalk=json.loads((ROOT/'data/source-id-crosswalk.json').read_text())
sources=registry['sources']; rows=crosswalk['rows']
assert len(rows)==len(sources)==69
assert {r['website_source_id'] for r in rows}=={s['public_id'] for s in sources}
assert len({r['website_source_id'] for r in rows})==69
assert len(list(csv.DictReader((ROOT/'data/source-id-crosswalk.csv').open())))==69
for source,row in zip(sources,rows):
 assert source['public_id']==row['website_source_id']
 assert source['urls']==row['website_urls']
 assert source['page_url']==row['website_page']
 assert source['workbook_source_ids']==row['workbook_source_ids']
 assert source['namespace']=='website'
 assert row['basis']
 assert row['workbook_source_ids']==[d['source_id'] for d in row['workbook_documents']]
 for d in row['workbook_documents']:
  assert d['url'].startswith('https://') and re.fullmatch(r'SRC-\d+',d['source_id'])
 if not row['workbook_source_ids']:assert row['mapping_status']=='no registered equivalent verified'
 if row['same_number_collision']:assert row['website_source_id'] not in row['workbook_source_ids']
assert sum(r['same_number_collision'] for r in rows)==54
new_source=next(s for s in sources if s['public_id']=='SRC-125')
assert new_source['workbook_source_ids']==['SRC-175']
new_mapping=next(r for r in rows if r['website_source_id']=='SRC-125')
assert new_mapping['workbook_documents'][0]['url']==new_source['urls'][0]
assert new_mapping['mapping_status']=='registered locator match'
assert 'Item J' in new_source['limitations'] and '6–0' in new_source['limitations']
assert 'closing, spending or completed housing' in new_source['limitations']
evidence=html.parse(str(ROOT/'evidence.html'))
assert len(evidence.xpath('//*[@id="source-id-crosswalk"]//tbody/tr'))==69
assert 'Internal IDs retain the master-workbook naming' not in evidence.getroot().text_content()
for period in ['FY2024','FY2025']:
 assert evidence.xpath('//select[@id="period"]/option[@value=$period]',period=period)
 assert evidence.xpath('//tr[@data-period=$period]',period=period)
assert 'Resolved: resource arithmetic reproduced' in evidence.xpath('//*[@id="q-001"]')[0].text_content()
questions=html.parse(str(ROOT/'questions-records.html'))
assert 'Resolved scope:' in questions.xpath('//*[@id="q-001"]')[0].text_content()
assert questions.xpath('//*[@id="q-001"]//a[@href="#q-007"]')
assert questions.xpath('//*[@id="q-001"]//a[@href="#q-006"]')
# Historical dashboard totals are verified at the original protected release.
from site_inspection_preservation import HUD_DEC4_MERGE
center=html.fromstring(subprocess.check_output(['git','show',HUD_DEC4_MERGE+':research-center.html'],cwd=ROOT))
assert center.xpath('//div[@class="metric"]/strong/text()')==['12','20','69']
preview=json.loads((ROOT/'data/public-research-preview.json').read_text())
assert preview['counts']['public_source_entries']==69
assert '69 source rows' in preview['counts_scope']
home=html.parse(str(ROOT/'tucson/index.html'))
assert home.xpath('//footer/p[text()="Public Research Website"]')
index=json.loads((ROOT/'assets/search-index.js').read_text().split('window.HAP_SEARCH_INDEX=',1)[1].rstrip(';\n'))
for anchor in ['pub-001','pub-003','pub-004','research-review-2026-11-04','verified-funding-2026-11-05']:
 matches=[r for r in index['records'] if r['url']=='research-updates.html#'+anchor]
 assert matches and all(r['historical'] for r in matches),anchor
assert any(r['historical'] and 'At that release, source rows totaled 49' in r['text'] for r in index['records'])
assert any(not r['historical'] and r['url']=='evidence.html#source-id-crosswalk' for r in index['records'])
for path in [ROOT/'data/source-id-crosswalk.csv',ROOT/'data/source-id-crosswalk.json']:
 text=path.read_text().lower()
 assert not any(x in text for x in ['mail.google.com','gmail.com','file://','/workspace/','/tmp/','drive.google.com'])
print('PASS: all 69 crosswalk rows, 54 ID collisions, current counts, historical labels, FY2024/FY2025 filters, resolved Q-001 boundaries and public-data allowlist.')
# The File 21039 release adds two separate documents. Verify their destinations
# independently of the generated crosswalk, including what the reader can search.
curated=json.loads((ROOT/'data/category-search.json').read_text())['records']
tucson=[r for r in curated if r['scope']=='tucson' and r['category']=='sources']
csvrows=list(csv.DictReader((ROOT/'data/source-id-crosswalk.csv').open()))
pima_sources=[
 ('SRC-126','SRC-262','https://pima.legistar.com/LegislationDetail.aspx?GUID=95BCD351-1FDC-4FDF-ACBF-F24B96214E15&ID=8327138','up to $26 million','Resolution 2026-71'),
 ('SRC-127','SRC-263','https://stifelinstitutional.com/wp-content/uploads/static-data/forward-calendar/F061EA5A-0059-4C10-B16E-BCEEE2B53A45.pdf','$25 million','subject to change'),
]
for public,workbook,url,amount,qualification in pima_sources:
 anchor=public.lower()
 path='evidence.html#'+anchor
 assert [r['public_id'] for r in sources if url in r['urls'] or workbook in r['workbook_source_ids']]==[public]
 entry=next(s for s in sources if s['public_id']==public)
 assert entry['urls']==[url] and entry['workbook_source_ids']==[workbook] and entry['page_url']==path
 assert entry['document_date']['url']==url and entry['document_date']['locator']
 assert amount in entry['source_context'] and qualification in str(entry)
 mapping=next(r for r in rows if r['website_source_id']==public)
 assert mapping['workbook_documents']==[{'source_id':workbook,'title':entry['title'],'url':url}]
 assert mapping['same_number_collision'] and mapping['website_page']==path
 csvrow=next(r for r in csvrows if r['Website source ID']==public)
 assert [csvrow[k] for k in ['Website evidence page','Public source URL(s)','Workbook source ID(s)']]==[path,url,workbook]
 node,=evidence.xpath('//tr[@id=$anchor]',anchor=anchor)
 assert node.xpath('./th/text()')==[public] and workbook in node.text_content()
 assert node.xpath('./td[last()]//a/@href')==[url] and amount in node.text_content()
 mapping_node,=evidence.xpath('//*[@id="source-id-crosswalk"]//tr[th/a/@href=$path]',path=path)
 assert mapping_node.xpath('./td/a/@href')==[url] and workbook in mapping_node.text_content()
 for query in [public,workbook]:
  assert [r['id'] for r in tucson if query.lower() in r['searchText'].lower()]==[public]
 card=next(r for r in tucson if r['id']==public)
 assert card['aliases']==[workbook] and card['originals']==[{'title':entry['title'],'url':url}]
 assert card['url']=='https://housingaccountabilityproject.org/'+path
 assert card['summary']==[entry['source_context']] and card['caveats']==[entry['limitations']]
