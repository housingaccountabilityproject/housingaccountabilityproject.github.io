#!/usr/bin/env python3
"""Build public search index and Atom feed from HTML. Requires lxml (see requirements-dev.txt)."""
from pathlib import Path
from urllib.parse import urljoin
from collections import OrderedDict
from copy import deepcopy
from datetime import datetime
from lxml import html, etree
import json,re
ROOT=Path(__file__).resolve().parents[1]
SITE='https://housingaccountabilityproject.github.io/'
PUBLICATION_HISTORY=json.loads((ROOT/'data/publication-history.json').read_text())['entries']
CATEGORIES={'findings.html':'Findings','research-updates.html':'Updates','questions-records.html':'Questions','evidence.html':'Evidence','funding-explorer.html':'Funding','housing-projects.html':'Projects','reports/tucson-housing-funding-outcomes-2026.html':'Report'}
EDITION_LABELS={'reports/tucson-housing-funding-outcomes-2026.html':'First edition, November 4; later corrections retained'}
HISTORICAL={'audit-corrections-2026-11-06','housing-questions-2026-11-06','verified-funding-2026-11-05','cdbg-review-2026-11-05','audit-2026-11-03','research-review-2026-11-04','pub-001','pub-003','pub-004','housing-outcomes-2026-11-05-1500','housing-plans-2026-11-05-0839'}
def clean(s):return ' '.join(s.split())
def write(path,content):
 f=ROOT/path;f.parent.mkdir(parents=True,exist_ok=True);f.write_text(content,encoding='utf-8')
# Exclude interface text, not collapsed research disclosures. Closed <details>
# remain searchable: historical wording and source limitations live inside them.
UI_TAGS={'script','style','nav','form','button','select','input','textarea','label','noscript','template'}
UI_ROLES={'status','navigation','search','button','combobox','listbox','textbox'}
UI_CLASSES={'city-design-ui','city-reading-guide','city-stage-guide','city-library-summary','city-learning','city-concepts','city-scope','toolbar','subnav','counter','empty','empty-state','filter-controls','search-controls','page-jump','jump','section-links'}
def is_search_ui(e):
 if not isinstance(e.tag,str):return True
 style=e.get('style','').lower()
 return (e.tag in UI_TAGS or e.get('role','').lower() in UI_ROLES
         or 'hidden' in e.attrib or e.get('aria-hidden','').lower()=='true'
         or bool(set(e.get('class','').split()) & UI_CLASSES)
         or bool(re.search(r'(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:!important\s*)?(?:;|$)',style)))
records=[];coverage=[]
# Canonical Tucson overview URLs. The client still accepts legacy index.html result URLs.
TUCSON_PAGES=['about.html', 'contact.html', 'evidence.html', 'findings.html', 'funding-explorer.html', 'glossary.html', 'housing-help.html', 'housing-projects.html', 'tucson/index.html', 'privacy.html', 'questions-records.html', 'reports/tucson-housing-funding-outcomes-2026.html', 'research-updates.html', 'research.html']
for rel in TUCSON_PAGES:
 p=ROOT/('tucson/index.html' if rel=='index.html' else rel)
 if p.name.startswith('google') or p.name=='search.html':continue
 doc=html.parse(str(p)); main=doc.xpath('//main')[0]; title=clean(' '.join(doc.xpath('//h1//text()')))
 # Dated referral guidance is maintained inline, without creating duplicate
 # search cards or changing the existing Housing Help passage inventory.
 if rel == 'housing-help.html':
  for node in main.xpath('.//*[@id="dated-help-updates" or @id="identity-help-tucson"]'):
   node.drop_tree()
 # The guest opinion is a related link, not a new research/search record.
 if rel == 'research-updates.html':
  # Related questions are indexed at their own anchors, not under the
  # previous journal heading. Preserve the original feed and article.
  for node in main.xpath('.//aside[@data-followup-for]'):
   node.drop_tree()
  # In the older search index only, mirror the approved summary from the
  # permanent archive. Preserve the dated article, its FAQ and all links.
  rural_id='pima-rural-csbg-faq-2026-12-02'
  lead,=main.xpath('.//article[@id=$id]/p[not(@class)][1]',id=rural_id)
  archive=html.parse(str(ROOT/'archive-tucson.html'))
  summary,=archive.xpath('//*[@data-update-summary=$id]//div[@class="update-disclosure"]/p[1]',id=rural_id)
  assert len(lead)==len(summary)==0
  assert lead.text=='Pima County’s rural Community Services Block Grant solicitation accepts proposals from eligible organizations through December 21, 2026, at 11:59 p.m. Arizona time. The County lists a separate noon deadline that day for questions.'
  assert summary.text=='Submissions from eligible organizations for Pima County’s rural Community Services Block Grant were due December 21, 2026, at 11:59 p.m. Tucson time. Inquiries were due at noon that day. No reopening has been verified.'
  lead.text=summary.text
  article=main.xpath('//*[@id="desert-cove-approvals-2026-11-19"]')[0]
  for node in list(article)[-4:]:
   if node.tag != 'p': raise AssertionError('Unexpected Desert Cove related-opinion placement')
   node.drop_tree()
 if rel == 'about.html':
  card=main.xpath('//aside[contains(concat(" ",normalize-space(@class)," ")," card ")][.//h3[normalize-space()="William Connell"]]')[0]
  node=card[-1]
  if node.tag != 'p' or 'Published writing' not in node.text_content(): raise AssertionError('Unexpected founder writing placement')
  node.drop_tree()
 # Index rendered public content only, never repository notes or personal records.
 for unwanted in list(main.iterdescendants()):
  if is_search_ui(unwanted) and unwanted.getparent() is not None:unwanted.drop_tree()
 current=title;heading_anchor='';buckets=OrderedDict();count=0
 def add_text(parent,value):
  global count
  if not value or not clean(value):return
  chain=[parent,*parent.iterancestors()]
  container=next((a for a in chain if a.get('id') and a.get('id')!='main'),None)
  # Preserve the earlier destination on the regional section index.
  # Alias wrappers point within a single question and must not split it.
  question=next((a for a in chain if a.get('data-reader-id')),None)
  if question is not None:container=question
  anchor=container.get('id') if container is not None else heading_anchor
  if anchor=='report':anchor=heading_anchor or anchor
  own_heading=container.xpath('.//*[self::h1 or self::h2 or self::h3 or self::h4][1]') if container is not None else []
  label=clean(own_heading[0].text_content()) if own_heading else current
  if container is not None and container.tag in ('h1','h2','h3','h4'):label=clean(container.text_content())
  if container is not None and container.tag=='p' and 'report-title' in container.get('class',''):label=clean(container.text_content())
  if container is not None and container.get('id','').startswith('tracker-source-'):
   links=container.xpath('./a');label=clean(links[0].text_content()) if links else label
  if container is not None and container.tag=='tr':label=' · '.join(clean(' '.join(c.itertext())) for c in list(container)[:2])
  if container is not None and container.get('id')=='report':label=current
  historical=any(a.get('id') in HISTORICAL or a.get('data-search-history')=='true' or (a.tag=='details' and any(word in clean(' '.join(a.xpath('./summary//text()'))).lower() for word in ['superseded','historical'])) for a in chain)
  if (rel == 'research-updates.html' and anchor == 'housing-plans-2026-11-05-0839'
      and any(a.tag == 'p' and a.get('data-feed-exclude') == 'true' for a in chain)):
   historical=False
   label='Tucson Community Preference listening session · December 2, 2026'
  key=(anchor or '',historical)
  if key not in buckets:buckets[key]={'title':('Historical wording: ' if historical else '')+label,'parts':[],'historical':historical}
  buckets[key]['parts'].append(clean(value));count+=1
 def walk(e):
  global current,heading_anchor
  if not isinstance(e.tag,str):return
  if e.tag in ('h1','h2','h3','h4'):
   current=clean(e.text_content()) or title
   if e.get('id'):heading_anchor=e.get('id')
  add_text(e,e.text)
  for child in e:
   walk(child);add_text(e,child.tail)
 walk(main)
 # Keep original section titles and historical flags; edition context belongs
 # in page metadata, not a blanket superseded label on the report.
 page_label=title+(' · '+EDITION_LABELS[rel] if rel in EDITION_LABELS else '')
 # Header/hero h1 is represented by the page title on every result.
 for (anchor,historical),b in buckets.items():
  text=' '.join(b['parts'])
  if not text:continue
  records.append({'url':rel+('#'+anchor if anchor else ''),'page':page_label,'title':b['title'],'category':CATEGORIES.get(rel,'Other'),'text':text,'historical':b['historical']})
 coverage.append({'page':rel,'records':len(buckets),'text_nodes':count})
# Deliberately no generated-at time: reproducible content, not a new evidence review date.
payload={'version':1,'coverage':coverage,'records':records}
serialized=json.dumps(payload,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').replace('\u2028','\\u2028').replace('\u2029','\\u2029')
write('assets/search-index.js','/* Generated by scripts/build-reader-data.py. Do not edit. */\nwindow.HAP_SEARCH_INDEX='+serialized+';\n')
write('data/search-coverage.json',json.dumps(coverage,indent=2)+'\n')
# Only entries whose original timestamps are explicitly recorded. No inferred midnight times.
feed_pages={
 'research-updates.html': ['craycroft-council-vote-2026-11-09','county-housing-funding-2026-11-08','payments-projects-outcomes-2026-11-07','upcoming-housing-measures-2026-11-07','records-clarified-2026-11-07','county-housing-fy27-q1-2026-11-06','audit-corrections-2026-11-06','privacy-correction-2026-11-06','cdbg-review-2026-11-06','housing-questions-2026-11-06','housing-plans-2026-11-05-0839','src-100-citation-correction'],
 'phoenix/index.html': ['project-counts-and-shelter-funding'],
}
# Only these reviewed permanent entry IDs receive a new reader destination.
HISTORICAL_ALTERNATE_LINKS = {
 'https://housingaccountabilityproject.github.io/research-updates.html#src-100-citation-correction': ('https://housingaccountabilityproject.github.io/research-updates.html#src-100-citation-correction', 'https://housingaccountabilityproject.org/research-updates.html#src-100-citation-correction'),
 'https://housingaccountabilityproject.github.io/phoenix/index.html#project-counts-and-shelter-funding': ('https://housingaccountabilityproject.github.io/phoenix/index.html#project-counts-and-shelter-funding', 'https://housingaccountabilityproject.org/phoenix/index.html#project-counts-and-shelter-funding'),
 'https://housingaccountabilityproject.github.io/research-updates.html#craycroft-council-vote-2026-11-09': ('https://housingaccountabilityproject.github.io/research-updates.html#craycroft-council-vote-2026-11-09', 'https://housingaccountabilityproject.org/research-updates.html#craycroft-council-vote-2026-11-09'),
 'https://housingaccountabilityproject.github.io/research-updates.html#county-housing-funding-2026-11-08': ('https://housingaccountabilityproject.github.io/research-updates.html#county-housing-funding-2026-11-08', 'https://housingaccountabilityproject.org/research-updates.html#county-housing-funding-2026-11-08'),
 'https://housingaccountabilityproject.github.io/research-updates.html#upcoming-housing-measures-2026-11-07': ('https://housingaccountabilityproject.github.io/research-updates.html#upcoming-housing-measures-2026-11-07', 'https://housingaccountabilityproject.org/research-updates.html#upcoming-housing-measures-2026-11-07'),
 'https://housingaccountabilityproject.github.io/research-updates.html#payments-projects-outcomes-2026-11-07': ('https://housingaccountabilityproject.github.io/research-updates.html#payments-projects-outcomes-2026-11-07', 'https://housingaccountabilityproject.org/research-updates.html#payments-projects-outcomes-2026-11-07'),
 'https://housingaccountabilityproject.github.io/research-updates.html#records-clarified-2026-11-07': ('https://housingaccountabilityproject.github.io/research-updates.html#records-clarified-2026-11-07', 'https://housingaccountabilityproject.org/research-updates.html#records-clarified-2026-11-07'),
 'https://housingaccountabilityproject.github.io/research-updates.html#housing-questions-2026-11-06': ('https://housingaccountabilityproject.github.io/research-updates.html#housing-questions-2026-11-06', 'https://housingaccountabilityproject.org/research-updates.html#housing-questions-2026-11-06'),
 'https://housingaccountabilityproject.github.io/research-updates.html#housing-plans-2026-11-05-0839': ('https://housingaccountabilityproject.github.io/research-updates.html#housing-plans-2026-11-05-0839', 'https://housingaccountabilityproject.org/research-updates.html#housing-plans-2026-11-05-0839'),
 'https://housingaccountabilityproject.github.io/research-updates.html#county-housing-fy27-q1-2026-11-06': ('https://housingaccountabilityproject.github.io/research-updates.html#county-housing-fy27-q1-2026-11-06', 'https://housingaccountabilityproject.org/research-updates.html#county-housing-fy27-q1-2026-11-06'),
 'https://housingaccountabilityproject.github.io/research-updates.html#audit-corrections-2026-11-06': ('https://housingaccountabilityproject.github.io/research-updates.html#audit-corrections-2026-11-06', 'https://housingaccountabilityproject.org/research-updates.html#audit-corrections-2026-11-06'),
 'https://housingaccountabilityproject.github.io/research-updates.html#privacy-correction-2026-11-06': ('https://housingaccountabilityproject.github.io/research-updates.html#privacy-correction-2026-11-06', 'https://housingaccountabilityproject.org/research-updates.html#privacy-correction-2026-11-06'),
 'https://housingaccountabilityproject.github.io/research-updates.html#cdbg-review-2026-11-06': ('https://housingaccountabilityproject.github.io/research-updates.html#cdbg-review-2026-11-06', 'https://housingaccountabilityproject.org/research-updates.html#cdbg-review-2026-11-06'),
}
ns='http://www.w3.org/2005/Atom'
feed=etree.Element('{'+ns+'}feed',nsmap={None:ns})
def sub(el,name,text=None,**attrs):
 n=etree.SubElement(el,'{'+ns+'}'+name,**attrs);n.text=text;return n
sub(feed,'id',SITE+'feed.xml');sub(feed,'title','Housing Accountability Project: research updates');sub(feed,'subtitle','Substantive updates and corrections. Read source dates and limitations.');sub(feed,'link',href=SITE+'feed.xml',rel='self');sub(feed,'link',href=SITE+'research-updates.html',rel='alternate');sub(sub(feed,'author'),'name','Housing Accountability Project')
entries=[]
for page, ids in feed_pages.items():
 source=html.parse(str(ROOT/page))
 for aid in ids:
  a=source.xpath('//*[@id=$aid]',aid=aid)[0]
  if a.get('data-publication-pending')=='true':continue
  copy=deepcopy(a)
  # On-page clarifications added after syndication stay with the live record.
  for clarification in copy.xpath('.//*[@data-feed-exclude="true"]'):
   clarification.drop_tree()
  times=copy.xpath('.//time/@datetime')
  if not times or any('T' not in x for x in times):raise ValueError('Missing exact timestamp: '+aid)
  history=PUBLICATION_HISTORY[SITE+page+'#'+aid];published=history['published'];updated=history['updated']
  assert published in times and updated in times, ('Publication history must match explicit page evidence', aid)
  for link in copy.xpath('.//a[@href]'):
   link.set('href',urljoin(SITE+page,link.get('href')))
  title=clean(copy.xpath('.//h2')[0].text_content())
  url=SITE+page+'#'+aid
  old_alternate, reader_alternate = HISTORICAL_ALTERNATE_LINKS[url]
  assert url == old_alternate, ('Unexpected historical alternate URL', url)
  entries.append((updated,url,title,published,etree.tostring(copy,encoding='unicode',method='html'),reader_alternate))
# Editorial syndication is explicit and independent of legacy publication-history
# URL keys. A calendar publication date is not an invented publication instant.
editorial=json.loads((ROOT/'data/feed-editorial.json').read_text())
assert set(editorial) == {'version','entries'} and editorial['version'] == 1
assert len(editorial['entries']) == 1, 'This release syndicates exactly one selected entry'
for item in editorial['entries']:
 assert set(item) == {'history_key','id','reader_url','source_page','source_anchor','source_links','original_public_date','updated','title','region','summary'}
 assert item['history_key'] == 'phoenix-hcv-payment-standards-2027'
 assert item['source_page'] == 'phoenix/housing-help.html' and item['source_anchor'] == item['history_key']
 assert item['reader_url'] == 'https://housingaccountabilityproject.org/'+item['source_page']+'#'+item['source_anchor']
 assert item['id'] == item['reader_url'] and item['id'] not in {entry[1] for entry in entries}
 assert datetime.strptime(item['original_public_date'],'%Y-%m-%d').date().isoformat() == item['original_public_date']
 assert datetime.fromisoformat(item['updated']).utcoffset() is not None, 'Editorial update needs an explicit time zone'
 source=html.parse(str(ROOT/item['source_page']))
 matches=source.xpath('//*[@id=$aid]',aid=item['source_anchor'])
 assert len(matches) == 1, 'Editorial reader bookmark must resolve exactly once'
 source_links=matches[0].xpath('.//a/@href')
 assert source_links == item['source_links'], 'Selected official citations changed'
 content=html.Element('article')
 meta=etree.SubElement(content,'p',{'class':'meta'})
 meta.text=item['region']+' · Original HAP public date: '+item['original_public_date']+'.'
 etree.SubElement(content,'p').text=item['summary']
 paragraph=etree.SubElement(content,'p')
 etree.SubElement(paragraph,'a',href=item['reader_url']).text='Read the HAP update'
 for source_link in matches[0].xpath('.//a[@href]'):
  paragraph=etree.SubElement(content,'p')
  copied_link=deepcopy(source_link);copied_link.tail=None
  paragraph.append(copied_link)
 entries.append((item['updated'],item['id'],item['title'],None,etree.tostring(content,encoding='unicode',method='html'),item['reader_url']))
sub(feed,'updated',max(e[0] for e in entries))
for updated,entry_id,title,published,content,url in sorted(entries,reverse=True):
 entry=sub(feed,'entry')
 sub(entry,'id',entry_id);sub(entry,'title',title);sub(entry,'link',href=url,rel='alternate')
 if published is not None:sub(entry,'published',published)
 sub(entry,'updated',updated);sub(entry,'content',content,type='html')
write('feed.xml',etree.tostring(feed,encoding='utf-8',xml_declaration=True,pretty_print=True).decode())
print(f'Built {len(records)} search sections across {len(coverage)} pages; {len(entries)} dated feed entries.')
