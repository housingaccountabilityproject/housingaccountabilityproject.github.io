#!/usr/bin/env python3
"""Exercise the generator in an isolated copy; never rewrite checked-in outputs."""
from pathlib import Path
from tempfile import TemporaryDirectory
from lxml import html
import json, shutil, subprocess, sys
ROOT=Path(__file__).resolve().parents[1]
with TemporaryDirectory(prefix='hap-search-') as tmp:
 root=Path(tmp)
 for p in ROOT.glob('*.html'):shutil.copy2(p,root/p.name)
 shutil.copytree(ROOT/'reports',root/'reports')
 shutil.copytree(ROOT/'tucson',root/'tucson')
 (root/'phoenix').mkdir()
 shutil.copy2(ROOT/'phoenix/index.html',root/'phoenix/index.html')
 shutil.copy2(ROOT/'phoenix/housing-help.html',root/'phoenix/housing-help.html')
 (root/'data').mkdir()
 shutil.copy2(ROOT/'data/publication-history.json',root/'data/publication-history.json')
 shutil.copy2(ROOT/'data/feed-editorial.json',root/'data/feed-editorial.json')
 (root/'scripts').mkdir()
 shutil.copy2(ROOT/'scripts/build-reader-data.py',root/'scripts/build-reader-data.py')
 # Distinct sentinels prevent a UI title inheriting a preceding research heading
 # from passing a mere target-exists check. Nested wrappers and tails matter too.
 fixture='''<section id="search-regression"><h2>Search preservation fixture</h2>
 <p>preserved-before <label>excluded-label</label> preserved-after</p>
 <div class="toolbar"><div><p id="fixture-controls">excluded-toolbar</p></div></div>
 <p id="fixture-status" role="status">excluded-status</p>
 <p id="fixture-empty" class="empty-state">excluded-empty</p>
 <div hidden><p id="fixture-hidden">excluded-hidden</p></div>
 <div aria-hidden="true">excluded-aria-hidden</div>
 <p style="display: none !important">excluded-display-none</p>
 <p style="visibility: hidden;">excluded-visibility-hidden</p>
 <template>excluded-template</template><input value="excluded-input">
 <form><p>excluded-form</p></form><button>excluded-button</button>
 <select><option>excluded-option</option></select><textarea>excluded-textarea</textarea>
 <nav>excluded-navigation</nav><div role="search">excluded-search-role</div>
 <div class="subnav">excluded-subnav</div><div class="page-jump">excluded-page-jump</div><div class="jump">excluded-jump</div><div class="section-links">excluded-section-links</div><p class="counter">excluded-counter</p>
 <div class="city-reading-guide"><h2>excluded-guide-heading</h2><p>excluded-guide-card</p></div>
 <div class="city-stage-guide">excluded-stage-explainer</div>
 <summary class="city-library-summary">excluded-library-control</summary>
 <details><summary>Substantive source disclosure</summary><p>preserved-disclosure</p></details>
 <details><summary>Historical wording</summary><p>preserved-history</p></details>
 <p>preserved-final</p></section>'''
 p=root/'tucson/index.html';p.write_text(p.read_text().replace('</main>',fixture+'</main>'))
 # An on-page clarification stays in search without changing the syndicated entry or its dates.
 p=root/'research-updates.html'
 marker='<article id="county-housing-funding-2026-11-08">'
 clarification='<p data-feed-exclude="true">preserved-site-clarification <time datetime="2099-01-01">test date</time></p>'
 p.write_text(p.read_text().replace(marker,marker+clarification,1))
 subprocess.run([sys.executable,str(root/'scripts/build-reader-data.py')],check=True)
 assert (root/'feed.xml').read_bytes()==(ROOT/'feed.xml').read_bytes(), 'A site-only clarification changed the feed'
 records=json.loads((root/'assets/search-index.js').read_text().split('window.HAP_SEARCH_INDEX=',1)[1].rstrip(';\n'))['records']
 text=' '.join(r['text'] for r in records)
 assert 'excluded-' not in text
 for term in ['preserved-before','preserved-after','preserved-disclosure','preserved-history','preserved-final','preserved-site-clarification','SRC-094','Q-020','1,284,589.71']:
  assert term in text,term
 assert any(r['historical'] and 'preserved-history' in r['text'] for r in records)
 for anchor in ['audit-corrections-2026-11-06','housing-questions-2026-11-06']:
  historical_records=[r for r in records if r['url']=='research-updates.html#'+anchor]
  assert historical_records and all(r['historical'] for r in historical_records),anchor
  assert all(r['title'].startswith('Historical wording: ') for r in historical_records),anchor
 for r in records:
  assert r['url'].partition('#')[2] not in {'catalog-count','catalog-empty','count','empty'}
  assert 'No matching records' not in r['text']
 report_path='reports/tucson-housing-funding-outcomes-2026.html'
 report=html.parse(str(root/report_path))
 report_title=' '.join(' '.join(report.xpath('//h1//text()')).split())
 report_records=[r for r in records if r['url'].split('#')[0]==report_path]
 assert report_records
 assert all(r['page']==report_title+' · First edition, November 4; later corrections retained' for r in report_records)
 assert any(not r['historical'] for r in report_records), 'Do not mark the entire edition superseded'
 for heading in report.xpath('//main//*[self::h2 or self::h3][@id]'):
  matching=[r for r in report_records if r['url']==report_path+'#'+heading.get('id')]
  assert matching,heading.get('id')
  assert any(r['title']==' '.join(heading.text_content().split()) for r in matching),heading.get('id')
 # Every Evidence question title must separate nested wording and metadata.
 evidence=html.parse(str(root/'evidence.html'))
 questions=evidence.xpath('//tr[contains(@class,"question-row")]')
 assert len(questions)==20
 for row in questions:
  expected=' · '.join(' '.join(' '.join(c.itertext()).split()) for c in list(row)[:2])
  matching=[r for r in records if r['url']=='evidence.html#'+row.get('id')]
  assert len(matching)==1 and matching[0]['title']==expected,(row.get('id'),matching)
  assert not __import__('re').search(r'\?\S',matching[0]['title']),matching[0]['title']
 # Real results must describe the substantive destination, not a status beneath it.
 for page,anchor in [('housing-projects.html','project-pub-005'),('funding-explorer.html','fund-pub-007'),('questions-records.html','q-020')]:
  target=html.parse(str(root/page)).xpath('//*[@id=$id]',id=anchor)[0]
  title=' '.join(target.xpath('.//h3')[0].text_content().split())
  result=[r for r in records if r['url']==page+'#'+anchor and not r['historical']]
  assert len(result)==1,(page,anchor)
  assert result[0]['title']==title
  assert result[0]['text']==' '.join(' '.join(target.itertext()).split()),(page,anchor)
 print('PASS: isolated generator UI exclusions, all eight status/empty targets, substantive destinations, text tails, disclosure/history preservation and original research terms.')
