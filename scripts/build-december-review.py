#!/usr/bin/env python3
"""Render reviewed evidence and PIT charts/tables from their canonical JSON."""
from pathlib import Path
import json,html,re,hashlib
from lxml import html as lh
import site_menu
import library_guide
import january_regions
R=Path(__file__).resolve().parents[1]
def esc(s):return html.escape(str(s or ''),quote=True)
def number(v):return '—' if v is None else format(v,',')
def load(p):return json.loads((R/p).read_text())
css='''*{box-sizing:border-box}body{font:17px/1.6 system-ui,sans-serif;color:#17333a;background:#f5f7f8;margin:0}a{color:#075d53;text-underline-offset:3px}a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid #9b5b00;outline-offset:4px}.skip{position:absolute;top:-100px}.skip:focus{top:0;background:white;z-index:99;padding:12px}header.site-head{background:#173a46;color:white;padding:18px}header.site-head a{color:white}header.site-head nav,nav.jumps{display:flex;gap:18px;flex-wrap:wrap}main,footer{max-width:1050px;margin:auto;padding:22px}h1{font-size:clamp(28px,5vw,45px);line-height:1.14}h2{font-size:27px;line-height:1.2}h3{font-size:21px;line-height:1.3}p,li{overflow-wrap:anywhere}section.region,article.evidence,.intro{background:white;border:1px solid #cadadd;border-radius:12px;margin:22px 0;padding:24px;scroll-margin-top:15px}.intro{background:#e9f2ef}.meta{font-size:14px;color:#405e65}.metrics{display:flex;flex-wrap:wrap;gap:10px}.metric{flex:1 1 150px;border:1px solid #cadadd;padding:12px;border-radius:8px}.metric strong{display:block;font-size:28px}.metric span{font-size:14px}.legend{display:flex;flex-wrap:wrap;gap:16px;font-size:14px;margin:14px 0}.swatch{display:inline-block;width:13px;height:13px;margin-right:5px}.s{background:#237d75}.u{background:#ad531f}.o{background:#75618f}.chartrow{display:grid;grid-template-columns:45px minmax(0,1fr) 60px;gap:8px;align-items:center;margin:9px 0;font-size:14px}.track{background:#edf2f2;min-height:23px;border-radius:3px;overflow:hidden}.stack{display:flex;height:23px}.stack>span{display:block;height:100%}.chartrow strong{text-align:right}.missing{display:block;padding:3px 5px;font-size:12px;line-height:1.4}.future{border-top:2px dashed #9b6d20;padding-top:8px}.future .track{background:#fff4d8}.note{border-left:4px solid #97651a;background:#fff6e3;padding:14px;margin:20px 0}.note h3{font-size:19px}table{border-collapse:collapse;width:100%;font-size:14px;table-layout:fixed}th,td{border-bottom:1px solid #cfdddd;padding:8px 5px;text-align:right;vertical-align:top;overflow-wrap:anywhere}th:first-child{text-align:left;width:13%}caption{text-align:left;font-weight:700;padding:12px 0}td.status{font-size:12px;text-align:left}summary{cursor:pointer;font-weight:700}button{padding:9px 14px;background:#17665c;color:white;border:0;border-radius:5px;font:inherit;cursor:pointer}.evidence h2{font-size:22px}.source{font-size:14px}.pill{display:inline-block;background:#e7f4ef;padding:4px 8px;border-radius:4px;font-size:14px}code{overflow-wrap:anywhere;white-space:normal}.funding-table{table-layout:auto}.funding-table th,.funding-table td{font-size:12px;text-align:left}.funding-table td.amount{text-align:right;white-space:nowrap}@media(max-width:550px){main,footer{padding:10px}section.region,article.evidence,.intro{padding:14px}table{font-size:12px}th,td{padding:6px 2px}.metric{flex-basis:115px}.chartrow{grid-template-columns:36px minmax(0,1fr) 49px;font-size:12px}.missing{font-size:11px}.funding-table{display:block;overflow-x:auto}.funding-table th:first-child{width:auto}}@media print{.stack>span.s{border-top:23px solid #237d75}.stack>span.u{border-top:23px solid #ad531f}.stack>span.o{border-top:23px solid #75618f}.swatch.s{border-top:13px solid #237d75}.swatch.u{border-top:13px solid #ad531f}.swatch.o{border-top:13px solid #75618f}.stack>span,.swatch{-webkit-print-color-adjust:exact;print-color-adjust:exact}@page{size:Letter;margin:.55in}body{font-size:10pt;background:white;color:#132c32}main,footer{padding:0;max-width:none}header.site-head,nav.jumps,.print-control,.skip{display:none}h1{font-size:25pt}h2{font-size:18pt}h3{font-size:13pt}section.region{break-before:page;border:0;padding:0}.metrics,.chart,table,tr,.note,article.evidence h2{break-inside:avoid}article.evidence{border:0;padding:0;margin:22pt 0}.evidence h2{break-after:avoid}details{display:block}details>table{display:table!important}details>summary{display:none!important}a{color:#075d53}p,li{widows:3;orphans:3}.source a::after{content:' (' attr(href) ')';font-size:8pt;overflow-wrap:anywhere}.source{font-size:10pt}table{font-size:9pt}td.status{font-size:8pt}.funding-table{display:table;table-layout:fixed;overflow:visible}.funding-table th,.funding-table td{font-size:8pt;white-space:normal}.funding-table td.amount{white-space:normal}caption{break-after:avoid}}'''
def page(title,body):
 library=lh.parse(str(R/'library.html'))
 path='point-in-time.html' if title=='Point-in-Time homelessness counts' else 'december-evidence.html'
 menu_css_version=hashlib.sha256((R/'assets/site-menu.css').read_bytes()).hexdigest()[:12]
 header=site_menu.header(path, historical=(path=='december-evidence.html'))
 analytics=lh.tostring(library.xpath('//script[@data-goatcounter]')[0],encoding='unicode')
 utility=lh.tostring(library.xpath('//footer//div[@class="hap-utility"]')[0],encoding='unicode')
 output='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' | Housing Accountability Project</title><link rel="canonical" href="https://housingaccountabilityproject.org/'+('point-in-time.html' if title=='Point-in-Time homelessness counts' else 'december-evidence.html')+'"><link rel="alternate" type="application/atom+xml" href="feed.xml" title="HAP research updates"><link rel="stylesheet" href="assets/site-menu.css"><script src="assets/site-menu.js" defer></script><link rel="stylesheet" href="assets/december-reports.css"></head><body class="arizona" data-editorial-navigation="true"><a class="skip" href="#main">Skip to content</a>'+header+'<main id="main" tabindex="-1">'+body+'</main><footer><p>Housing Accountability Project · Public research with original sources and stated limits.</p><a href="library.html">Research Library</a>'+utility+'</footer>'+analytics+'</body></html>\n'
 output=output.replace('src="assets/site-menu.js"','src="'+library_guide.asset('assets/site-menu.js')+'"',1)
 output = output.replace('href="assets/site-menu.css"', 'href="assets/site-menu.css?v='+menu_css_version+'"', 1)
 return site_menu.motto_versions(output.encode(), historical=True).decode() if path == 'december-evidence.html' else output
(R/'assets/december-reports.css').write_text(css+'\n')
pit=load('data/point-in-time-counts.json');body='<div class="intro"><p class="meta">Research Library / Homelessness outcomes</p><h1>Point-in-Time homelessness counts</h1><p>Historical one-night counts, original source reports and documented counting methods for both regions.</p><nav class="jumps" aria-label="Report sections"><a href="#tucson-pima">Tucson &amp; Pima</a><a href="#phoenix-maricopa">Phoenix &amp; Maricopa</a><a href="#methods">Methods and limits</a></nav><p class="meta">Historical sources checked '+esc(pit['observedAtTucson'])+'. 2025–26 comparison and 2027 plans checked '+esc(pit['comparisonChecked'])+'.</p><button class="print-control" type="button" onclick="window.print()">Print / Save full report PDF</button></div>'
for region in pit['regions']:
 latest=next(r for r in region['rows'] if r['year']==2026);phoenix=region['scope']=='phoenix';columns=[('sheltered','Sheltered'),('unsheltered','Unsheltered')]+([('sos','Safe Outdoor Space')] if phoenix else [])
 body+='<section class="region" id="'+region['anchor']+'">'
 if region.get('question'):
  body+='<div class="edition-note" id="pit-new"><h3>Q-039 · Method change, not a new total</h3><a href="questions-records.html#q-039">'+esc(region['question'])+' →</a></div>'
 body+='<p class="meta">'+esc(region['coc'])+'</p><h2>'+esc(region['region'])+'</h2><p>'+esc(region['countNight'])+' · Countywide persons · '+('Preliminary' if not phoenix else 'Published report')+'</p><div class="metrics">'
 for key,label in [('total','Total people'),('unsheltered','Unsheltered')]+([('sos','Safe Outdoor Space')] if phoenix else [])+[('sheltered','Sheltered')]:body+='<div class="metric"><strong>'+number(latest[key])+'</strong><span>'+esc(label)+'</span></div>'
 body+='</div><div class="legend">'+''.join('<span><i class="swatch '+{'sheltered':'s','unsheltered':'u','sos':'o'}[key]+'" aria-hidden="true"></i>'+esc(label)+'</span>' for key,label in columns)+'<span>Scale: 0–'+number(region['scale'])+' people</span></div><div class="chart" role="img" aria-label="'+esc(region['region'])+' historical stacked count chart. Exact values and missing-year explanations follow in the table.">'
 for row in region['rows']:
  body+='<div class="chartrow'+(' future' if row['year']==2027 else '')+'" data-year="'+str(row['year'])+'"><span>'+str(row['year'])+('*' if row['year']==2026 and not phoenix else '')+'</span><div class="track">'
  if row['total'] is None and row.get('sheltered') is None:body+='<span class="missing">'+esc('Pending' if row['year']==2027 else 'Not conducted' if phoenix else 'Not reported')+'</span>'
  else:
   body+='<div class="stack" aria-label="'+esc(str(row['year'])+': '+', '.join(number(row[key])+' '+label for key,label in columns if row.get(key) is not None)+', '+(number(row['total'])+' total' if row['total'] is not None else 'sheltered only; comparable total unavailable'))+'">'
   for key,label in columns:
    if row.get(key) is not None:body+='<span class="'+{'sheltered':'s','unsheltered':'u','sos':'o'}[key]+'" data-value="'+str(row[key])+'" style="width:'+format(row[key]/region['scale']*100,'.4f')+'%"></span>'
   body+='</div>'
   if row['total'] is None:body+='<span class="missing">Sheltered only; total unavailable</span>'
  body+='</div><strong>'+number(row['total'])+'</strong></div>'
 comparison=region['comparison']
 body+='</div><p class="meta">2025 to 2026 · HAP calculations</p><h3>'+esc(comparison['title'])+'</h3>'
 body+=''.join('<p>'+esc(p)+'</p>' for p in comparison['body'])
 body+='<details open><summary>Exact values by year</summary><table data-region="'+region['scope']+'"><caption>'+esc(region['region'])+' · Persons on the count night</caption><thead><tr><th scope="col">Year</th>'+''.join('<th scope="col">'+esc(label)+'</th>' for key,label in columns)+'<th scope="col">Total</th><th scope="col">Status</th></tr></thead><tbody>'
 for row in region['rows']:
  body+='<tr data-year="'+str(row['year'])+'"><th scope="row">'+str(row['year'])+'</th>'+''.join('<td data-field="'+key+'">'+number(row.get(key))+'</td>' for key,label in columns)+ '<td data-field="total">'+number(row['total'])+'</td><td class="status">'+esc(row['status'])+'</td></tr>'
 body+='</tbody></table></details><p class="meta">'+esc(region['qualification'])+'</p><div class="note"><h3>'+('2027: change in counting method' if not phoenix else 'Counting method and pending year')+'</h3><p>'+esc(region['method'])+'</p><p>'+esc(region['methodDetail'])+'</p></div><p class="source"><strong>Original sources:</strong> <a href="'+esc(region['source'])+'">'+esc(region['locator'])+'</a> · <a href="'+esc(region['methodURL'])+'">'+esc(region['methodLabel'])+'</a>'
 if region.get('hub'):
  body+=' · <a href="'+esc(region['hub'])+'">2027 count hub</a> <small>Use the 2027 hub, not the older 2025 instructions.</small>'
 body+=' · <a href="'+esc(region['archiveURL'])+'">'+esc(region['archiveLabel'])+'</a>'
 if phoenix:body+=' · <a href="https://maricopacoc.org/wp-content/uploads/2026/05/2026-Maricopa-CoC-PIT-Report.pdf">Complete original PDF</a>'

 for c in region.get('supplementalSources',[])+region.get('comparisonSources',[]):body+=' · <a href="'+esc(c['url'])+'">'+esc(c['label'])+'</a>'
 body+='</p>'
 if region.get('methodology2021'):body+='<div class="note"><h3>2021: observed count and modeled estimate</h3><p>'+esc(region['methodology2021'])+'</p></div>'
 body+='<p class="meta">Source IDs: '+esc(', '.join(region['sourceIDs']))+'. Annual updates revise this series and its regional card.</p></section>'
body+='<section class="region" id="methods"><h2>Methods and limits</h2><ul><li>These are countywide persons counted or estimated on one night, not the year-round number of people experiencing homelessness.</li><li>Each region has a labeled scale. Bar lengths across regions are not directly comparable.</li><li>Missing values are not zero. Safe Outdoor Space remains separate where reported.</li><li>PIT persons, city-only counts, HIC beds, monthly HMIS households, funding, permanent placements and retention are different measures.</li><li>The data do not establish a causal relationship between funding and homelessness. Both 2027 counts are pending.</li></ul><p><a href="data/point-in-time-counts.json">Canonical data and source register (JSON)</a></p></section>'
(R/'point-in-time.html').write_text(january_regions.report_print(page('Point-in-Time homelessness counts',body)))
data=load('data/december-evidence-records.json');body='<div class="intro"><p class="meta">Research Library / Funding and outcomes</p><h1>Funding decisions, service reports and policy records</h1><p>Evidence checked through '+esc(data['cutoffTucson'])+'. Awards, obligations, budget authority and reported service outcomes retain their own periods and stages.</p><p>No combined funding total is presented across different programs, years or stages. Cumulative obligations already include their monthly increment. Eligibility is separate from an obligation, receipt or expenditure.</p><nav class="jumps"><a href="#tucson">Tucson &amp; Pima</a><a href="#phoenix">Phoenix &amp; Maricopa</a><a href="#shared">Shared original sources</a></nav><p><a href="data/december-funding-export.csv">Export the 53 verified funding decisions (CSV)</a> · <a href="point-in-time.html">Point-in-Time report</a></p><button class="print-control" onclick="window.print()" type="button">Print / Save evidence PDF</button></div>'
for scope,title in [('tucson','Tucson & Pima County'),('phoenix','Phoenix & Maricopa County'),('shared','Shared original sources')]:
 body+='<section id="'+scope+'"><h2>'+esc(title)+'</h2>'
 for r in data['records']:
  if r['scope']!=scope or r.get('pitReport'):continue
  body+='<article class="evidence" id="'+esc(r['id'])+'"><span class="pill">'+esc(r['type']+' · '+r['stage'])+'</span><h2>'+esc(r['title'])+'</h2><p class="meta">'+esc(r['id']+' · '+r['period']+' · '+r['place'])+'</p>'+(('<p><strong>'+esc(r['lead'])+'</strong> · '+esc(r['stage'])+'</p>') if r['lead'] else '')+'<p>'+esc(r['desc'])+'</p><p><strong>Evidence limits:</strong> '+esc(r['limit'])+'</p><p class="source"><a href="'+esc(r['url'])+'">'+esc(r['locator'] or r['title'])+'</a></p><p class="meta">'+esc('Related Source/Funding IDs: '+', '.join(r['related']))+'</p></article>'
 body+='</section>'
for rec in data['records']:
 if not rec.get('pitReport') and len(rec.get('citations',[]))>1:
  additions='<ul class="source">'+''.join('<li><a href="'+esc(c['url'])+'">'+esc(c['label'])+'</a></li>' for c in rec['citations'])+'</ul>'
  marker='<article class="evidence" id="'+rec['id']+'">'
  start=body.index(marker);end=body.index('</article>',start);body=body[:end]+additions+body[end:]
context=load('data/next-evidence-context.json');c=context['caper'];body+='<section class="region" id="maricopa-caper-py2025"><h2>Maricopa final PY2025 CAPER: submission status and included shelter draws</h2><p>'+esc(c['submission'])+'</p><p>'+esc(c['hours'])+'</p><p>'+esc(c['draws'])+'</p><p>'+esc(c['homeMatchComparison'])+'</p><p class="meta">Submission-status evidence: County response to public records request 209, checked December 22, 2026.</p><ul class="source">'
for csource in c['homeMatchSources']:body+='<li><a href="'+esc(csource['url'])+'">'+esc(csource['label'])+'</a></li>'
annual=next(g for g in load('_data/phoenix_funding.json')['gaps'] if g[0]=='Annual performance reports')
for label,url,detail in annual[2]:body+='<li><a href="'+esc(url)+'">'+esc(label)+'</a></li>'
body+='</ul></section>'
v=context['pima'];body+='<section class="region" id="pima-acfr-fy2026"><h2>'+esc(v['title'])+'</h2><p>'+esc(v['intro'])+'</p><table class="funding-table"><caption>Community and Workforce Development, FY2026 (USD)</caption><thead><tr><th scope="col">Fund</th><th scope="col">Original budget</th><th scope="col">Final budget</th><th scope="col">Actual expenditures</th><th scope="col">Source</th></tr></thead><tbody>'
for row in v['rows']:body+='<tr><th scope="row">'+esc(row['fund'])+'</th>'+''.join('<td class="amount">$'+number(row[k])+'</td>' for k in ['original','final','actual'])+'<td><a href="'+esc(v['url'])+'#page='+str(row['page'])+'">PDF p.'+str(row['page'])+' / printed '+str(row['printed'])+'</a></td></tr>'
body+='</tbody></table><p>'+esc(v['limits'])+'</p><p class="source"><a href="'+esc(v['url'])+'#page=120">Budgetary basis, Note2</a> · <a href="'+esc(v['url'])+'#page=121">Variance explanation, Note4</a></p></section>'
g=context['gilaRiver'];body+='<section class="region" id="gila-river-ihbg-2026-03"><h2>'+esc(g['title'])+'</h2><p class="meta">'+esc(g['id']+' · '+g['recipient']+' · Grant '+g['grant']+' · Project '+g['project']+' · '+g['geography'])+'</p><p>'+esc(g['wording'])+'</p><p class="source"><a href="'+esc(g['source_url'])+'">'+esc(g['locator'])+'</a></p></section>'
# Source cards share the existing evidence page, one destination per source.
for item in load('_data/reviewed-source-cards.json')['additions']:
 links=''.join('<li><a href="'+esc(c['url'])+'">'+esc(c['label'])+'</a></li>' for c in item['citations'])
 body+=('<article class="evidence" id="'+esc(item['id'])+'"><span class="pill">'+esc(item['stage'])+'</span>'
        '<h2>'+esc(item['title'])+'</h2><p class="meta">'+esc(' · '.join((item['id'],item['place'],item['period'])))+'</p>'
        '<p>'+esc(item['desc'])+'</p><ul class="source">'+links+'</ul></article>')
from dec29_evidence import render_archive as render_prior
from post212_evidence import render_archive
from post213_evidence import render_archive as render_dec30
from post215_evidence import render_archive as render_housing
from december_guide import present
from january_questions import archive_notes
archive=present(render_housing(render_dec30(render_archive(render_prior(library_guide.december(page('Funding decisions and service reports',body)))))))
# Historical evidence builds are byte-pinned. Add the new menu link only after them.
archive = archive_notes(R, january_regions.december(archive, R))
marker='<span>Across both regions</span>'
assert archive.count(marker)==1
archive = archive.replace(marker, marker+site_menu.year_end_link('december-evidence.html'))
(R/'december-evidence.html').write_bytes(site_menu.motto_versions(archive.encode()))
# Append distinct links; do not rewrite existing articles or source anchors.
for name,anchor in [('library.html',''),('tucson.html','#tucson-pima'),('phoenix.html','#phoenix-maricopa')]:
 p=R/name;s=p.read_text();start='<!-- DEC22 REPORTS START -->';end='<!-- DEC22 REPORTS END -->'
 fragment=start+'<section class="wrap" aria-label="Historical counts and recent evidence"><h2>Historical counts and recent evidence</h2><p><a href="point-in-time.html'+anchor+'">Point-in-Time homelessness counts — historical charts and original reports</a></p><p><a href="december-evidence.html">Funding decisions, service reports and policy records</a></p></section>'+end
 if name=='library.html':fragment=fragment.replace('<p><a href="december-evidence.html">Funding decisions, service reports and policy records</a></p>','')
 if start in s:s=re.sub(re.escape(start)+r'.*?'+re.escape(end),lambda _:fragment,s,flags=re.S)
 else:s=s.replace('</main>',fragment+'</main>')
 p.write_text(s)
for name,anchor in [('funding-explorer.html','tucson')]:
 p=R/name;s=p.read_text();label='<!-- DEC22 FUNDING LINK -->';link=label+'<section class="city-design-ui '+('wrap' if anchor=='tucson' else 'city-wrap')+'"><h2>Additional verified funding decisions</h2><p><a href="'+('../' if anchor=='phoenix' else '')+'december-evidence.html">December Operating Fund obligations, HUD-VASH budget authority, FSS awards and EFSP allocations</a>. These retain separate stages; cumulative and eligibility figures are not added to monthly obligations.</p></section>'
 if label in s:s=re.sub(re.escape(label)+r'.*?</section>',lambda _:link,s,count=1,flags=re.S)
 else:s=s.replace('</main>',link+'</main>')
 p.write_text(s)
print('Rendered canonical PIT charts/tables, evidence and regional entry links')
