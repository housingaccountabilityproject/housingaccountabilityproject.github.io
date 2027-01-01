"""Render only the approved Dec17 public additions from their shared data file."""
from pathlib import Path
import json,re,html
R=Path(__file__).resolve().parents[1];records=json.loads((R/'_data/dec17_public_records.json').read_text())['records'];e=html.escape
def block(path,key,body,before='</main>'):
 s=(R/path).read_text();start='<!-- '+key+' START -->';end='<!-- '+key+' END -->';b=start+body+end
 if start in s:s=re.sub(re.escape(start)+'.*?'+re.escape(end),lambda _:b,s,flags=re.S)
 else:assert before in s;s=s.replace(before,b+before,1)
 (R/path).write_text(s)
def cites(r):return ''.join('<li><a href="'+e(c['url'],quote=True)+'">'+e(c['id']+' — '+c['title'])+'</a><small>'+e(c['locator'])+'</small></li>' for c in r['citations'])
q=next(r for r in records if r['id']=='FQ-035');a=q['after']
body='<section class="wrap" aria-label="December17 policy evidence"><article class="claim" id="'+e(q['id'])+'"><span class="label">'+e(q['id'])+' · Open research question · December 17, 2026</span><h2>'+e(a['title'])+'</h2><p>'+e(a['question'])+'</p><p>'+e(a['finding'])+'</p><p class="caveat">'+e(a['status'])+'. '+e(a['funding_stage'])+'</p><p class="claim-meta">'+e(q['recipient']+' · '+q['period'])+'</p><details><summary>Exact sources</summary><ul>'+cites(q)+'</ul></details></article></section>'
# The current register owns this bookmark and retains the December entry.
if '<!-- JANUARY REGISTER -->' not in (R/'questions-records.html').read_text():
 block('questions-records.html','DEC17 QUESTION',body)
heat=next(r for r in records if r['id']=='PHX-FM17-002');a=heat['after']
body='<section class="wrap" aria-label="December17 heat-relief evidence"><article class="claim" id="PHX-FM17-002"><span class="label">Reported aggregate service outputs · December17,2026</span><h3>'+e(a['title'])+'</h3><p class="record-text">'+e(a['finding'])+'</p><p class="record-text">Open question: '+e(a['open_question'])+'</p><p class="caveat">'+e(a['qualification']+' '+a['status'])+'</p><p class="claim-meta">'+e(heat['recipient']+' · '+heat['period'])+'</p><p class="record-id">PHX-FM17-002 · PHX-FM17-Q-HEAT</p><ul>'+cites(heat)+'</ul></article></section>'
block('phoenix/index.html','DEC17 HEAT',body)
g=next(r for r in records if r['id']=='PHX-WEB-020')
# Append inside the existing project evidence card; do not create another project.
s=(R/'phoenix/index.html').read_text();start='<!-- DEC17 GIRASOL START -->';end='<!-- DEC17 GIRASOL END -->'
b=start+'<p class="record-text">'+e(g['after']['append_note'])+'</p><p class="caveat">'+e(g['after']['status'])+'</p><p class="claim-meta">'+e(g['recipient']+' · '+g['period'])+'</p><ul>'+cites(g)+'</ul>'+end
if start in s:s=re.sub(re.escape(start)+'.*?'+re.escape(end),lambda _:b,s,flags=re.S)
else:
 pos=s.index('id="PHX-WEB-020"');close=s.index('</article>',pos);s=s[:close]+b+s[close:]
(R/'phoenix/index.html').write_text(s)
notes=[]
for r in records:
 if r['region']=='Phoenix/Maricopa':
  for c in r['citations']:notes.append('<li id="source-'+e(c['id'])+'"><a href="'+e(c['url'],quote=True)+'">'+e(c['title'])+'</a><small>'+e(c['id']+' · '+c['locator'])+'</small></li>')
block('phoenix/index.html','DEC17 SOURCES','<section class="wrap"><h2>December17 source references</h2><ul>'+''.join(notes)+'</ul></section>')
print('Rendered Dec17 question, heat card, existing Girasol note and exact citations')
