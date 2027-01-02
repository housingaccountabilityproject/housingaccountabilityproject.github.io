#!/usr/bin/env python3
"""Static regression checks for reader tools. Run after build-reader-data.py."""
from pathlib import Path
from urllib.parse import urlsplit,unquote
from lxml import html,etree
from datetime import datetime
import json,re,subprocess
ROOT=Path(__file__).resolve().parents[1]
from approved_library_filters import is_approved_library_filter, verify_library_filters
verify_library_filters(ROOT)
from site_inspection_preservation import ATOM_FEED_ID, verify_atom_feed
files=[*ROOT.glob('*.html'),*ROOT.glob('reports/*.html')]
pages={('tucson/index.html' if p.name=='index.html' else p.relative_to(ROOT).as_posix()):html.parse(str(ROOT/'tucson/index.html' if p.name=='index.html' else p)) for p in files if not p.name.startswith('google')}
for rel,doc in pages.items():
 actual_rel=rel
 ids=doc.xpath('//@id');assert len(ids)==len(set(ids)),('duplicate ID',rel)
 assert len(doc.xpath('//h1'))==len(doc.xpath('//main'))==1,('landmarks',rel)
 if rel == '404.html':
  assert doc.xpath('//h1/text()') == ['Page not found']
  assert doc.xpath('//meta[@name="robots"]/@content') == ['noindex']
  assert not doc.xpath('//script|//meta[translate(@http-equiv,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz")="refresh"]|//base')
  links = ['/housing-help.html', '/phoenix/housing-help.html', '/library.html', '/search.html']
  assert doc.xpath('//nav[@aria-label="Housing help and research"]//a/@href') == links
  assert all(urlsplit(url).path.startswith('/') and not urlsplit(url).netloc
             and not urlsplit(url).scheme for url in doc.xpath('//@src | //@href'))
  assert not etree.parse(str(ROOT/'sitemap.xml')).xpath(
      '//*[local-name()="loc" and text()="https://housingaccountabilityproject.org/404.html"]')
 elif not doc.xpath('//meta[translate(@http-equiv,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz")="refresh"]'):
  assert len(doc.xpath('//header//nav[@id="hap-primary"][@aria-label="Main menu"]'))==1,('main menu',rel)
  assert doc.xpath('//link[@rel="alternate"][@type="application/atom+xml"]'),('feed discovery',rel)
  assert len(doc.xpath('//script[@data-goatcounter]'))==1,('analytics count',rel)
 for href in doc.xpath('//a/@href|//script/@src|//link[@rel="stylesheet"]/@href|//img/@src'):
  u=urlsplit(href)
  if u.scheme or u.netloc:continue
  dest=(ROOT/u.path.lstrip('/')) if u.path.startswith('/') else (ROOT/actual_rel).parent/u.path
  dest=dest.resolve() if u.path else (ROOT/actual_rel)
  if dest.is_dir():dest=dest/'index.html'
  assert dest.exists(),('missing local link',rel,href)
  if u.fragment and dest.suffix=='.html' and not is_approved_library_filter(rel, href):assert html.parse(str(dest)).xpath('//*[@id=$id]',id=unquote(u.fragment)),('missing anchor',rel,href)
# A deferred helper cannot satisfy a synchronous consumer, even when listed first.
for source_file in ROOT.rglob('*.html'):
 if 'node_modules' in source_file.parts:continue
 scripts=html.parse(str(source_file)).xpath('//script[@src]')
 for position,consumer in enumerate(scripts):
  if urlsplit(consumer.get('src')).path.split('/')[-1] not in {'category-search.js','site-search.js','unified-search.js','phoenix-records.js','search-print.js'}:continue
  helpers=[(i,node) for i,node in enumerate(scripts) if urlsplit(node.get('src')).path.endswith('/search-options.js')]
  assert len(helpers)==1,('missing search-choice helper',source_file)
  helper_position,helper=helpers[0]
  assert helper_position<position and 'async' not in helper.attrib,('search helper order',source_file)
  assert 'defer' not in helper.attrib or 'defer' in consumer.attrib,('deferred helper / synchronous consumer',source_file)
idx=(ROOT/'assets/search-index.js').read_text().split('window.HAP_SEARCH_INDEX=',1)[1].rstrip(';\n')
index=json.loads(idx)
# Editorial views place existing records; indexing their repeated teasers would
# duplicate research results. They still receive all landmark/link checks above.
editorial={p for p,d in pages.items() if d.xpath('//body[@data-editorial-navigation="true"]')}
update_archives={p for p in pages if re.fullmatch(r'research-updates-archive(?:-(?:[2-9]|[1-9][0-9]+))?\.html',p)}
feature_articles = {item['path'] for item in json.loads((ROOT/'data/feature-articles.json').read_text())['features'].values()}
assert editorial == {'tucson.html','phoenix.html','archive-tucson.html','archive-phoenix.html','library.html','hud-coc-funding-court-tracker.html','point-in-time.html','december-evidence.html','reports/2026-year-end.html'} | update_archives | feature_articles
# The cross-regional court tracker has its own publication and is not a
# Tucson-only search record. Its live links still receive the same checks.
assert 'search-all.html' not in pages, 'Retired Classic Search route restored'
expected=set(pages)-{'404.html','search.html','hud-coc-funding-court-tracker.html'}-editorial
assert set(x['page'] for x in index['coverage'])==expected
for r in index['records']:
 path,_,anchor=r['url'].partition('#');assert path in expected
 if anchor:
  targets=pages[path].xpath('//*[@id=$id]',id=anchor);assert targets,r['url']
  target=targets[0]
  for e in [target,*target.iterancestors()]:
   assert e.tag not in {'label','input','select','button','form','nav','template'},('UI search target',r['url'])
   assert e.get('role') not in {'status','navigation','search'},('UI search target',r['url'])
   assert 'hidden' not in e.attrib and e.get('aria-hidden')!='true',('hidden search target',r['url'])
   assert not set(e.get('class','').split()) & {'toolbar','subnav','counter','empty','empty-state'},('UI search target',r['url'])
  assert anchor not in {'catalog-empty','catalog-count','empty','count'},('UI search target',r['url'])
for identity_page in ['about.html','contact.html']:
 assert any(x['url'].partition('#')[0]==identity_page for x in index['records']), identity_page
assert any('Q-020' in x['text'] for x in index['records'])
assert any('SRC-094' in x['text'] for x in index['records'])
assert any('1,284,589.71' in x['text'] for x in index['records'])
register=json.loads((ROOT/'data/source-register.json').read_text());rows=pages['evidence.html'].xpath('//tr[contains(concat(" ", normalize-space(@class), " "), " source-row ")]')
assert len(rows)==69==len(register['sources'])
assert len(register['tracker_to_source'])==15
for n,src in register['tracker_to_source'].items():
 assert pages['research-updates.html'].xpath('//*[@id=$id]//a[@href=$url]',id='tracker-source-'+n,url='evidence.html#'+src.lower()),(n,src)
ns={'a':'http://www.w3.org/2005/Atom'};feed=etree.parse(str(ROOT/'feed.xml'));entries=feed.xpath('//a:entry',namespaces=ns)
pending=pages['research-updates.html'].xpath('//*[@id="craycroft-council-vote-2026-11-09" and @data-publication-pending="true"]')
phoenix_page=html.parse(str(ROOT/'phoenix/index.html'))
release_articles={
 'research-updates.html#src-100-citation-correction':pages['research-updates.html'],
 'phoenix/index.html#project-counts-and-shelter-funding':phoenix_page,
}
release_count=0
entry_ids=feed.xpath('//a:entry/a:id/text()',namespaces=ns)
for path, page in release_articles.items():
 anchor=path.split('#')[1]
 release=page.xpath('//*[@id=$aid]',aid=anchor)[0]
 listed='https://housingaccountabilityproject.github.io/'+path in entry_ids
 if release.get('data-publication-pending')=='true':
  assert not listed and not release.xpath('.//time[@data-publication="true"]')
 else:
  assert listed and len(release.xpath('.//time[@data-publication="true"]'))==1
  release_count+=1
verify_atom_feed(ROOT)
assert len(entries)==(10 if pending else 11)+release_count+1
new_url='https://housingaccountabilityproject.github.io/research-updates.html#craycroft-council-vote-2026-11-09'
assert (new_url in feed.xpath('//a:entry/a:id/text()',namespaces=ns)) == (not bool(pending))
new_article=pages['research-updates.html'].xpath('//*[@id="craycroft-council-vote-2026-11-09"]')[0]
assert '6–0' in new_article.text_content() and 'Item J' in new_article.text_content()
assert new_article.xpath('.//a[@href="evidence.html#src-125"]')
for e in entries:
 get=lambda k:e.findtext('{'+ns['a']+'}'+k)
 if get('id') == ATOM_FEED_ID:
  # Exact editorial entry, optional publication instant and direct .org source
  # are checked independently above; historical timestamp checks stay intact.
  continue
 assert datetime.fromisoformat(get('published'))<=datetime.fromisoformat(get('updated'))
 url=urlsplit(get('id'))
 page=phoenix_page if url.path=='/phoenix/index.html' else pages[url.path.lstrip('/')]
 aid=url.fragment
 article=page.xpath('//*[@id=$id]',id=aid)[0]
 times=article.xpath('.//time/@datetime');assert get('published') in times and get('updated') in times
 explicit=article.xpath('.//time[@data-publication="true"]/@datetime')
 if explicit:assert get('published')==explicit[0],('explicit publication date',aid)
 assert aid not in ['verified-funding-2026-11-05','audit-2026-11-03','cdbg-review-2026-11-05']
 content=html.fromstring(get('content'))
 assert all(urlsplit(x).scheme in ('http','https','mailto') for x in content.xpath('.//a/@href'))
# Generator fixture tests exercise UI removal without touching public artifacts.
subprocess.run(['python','scripts/test-search-data.py'],cwd=ROOT,check=True)
subprocess.run(['python','scripts/check-source-crosswalk.py'],cwd=ROOT,check=True)
# Generated output must be deterministic.
old={p:(ROOT/p).read_bytes() for p in ['feed.xml','assets/search-index.js','data/search-coverage.json','assets/search-source-urls.js']}
subprocess.run(['python','scripts/build-reader-data.py'],cwd=ROOT,check=True)
subprocess.run(['python','scripts/build-search-source-urls.py'],cwd=ROOT,check=True)
assert all((ROOT/p).read_bytes()==b for p,b in old.items())
subprocess.run(['python','-B','scripts/test-provider-overviews.py'],cwd=ROOT,check=True)
print(f'PASS: {len(pages)} pages; local links, unique IDs, landmarks, analytics/discovery; {len(index["records"])} search sections; 69 sources; 15 mappings; {len(entries)-1} timestamp-verified historical feed entries plus one exact editorial entry; deterministic generation.')
