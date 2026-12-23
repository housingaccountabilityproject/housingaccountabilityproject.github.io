#!/usr/bin/env python3
"""Independent PDF vector checks: actual bars/swatches, source values and links."""
import json,sys,fitz
from pathlib import Path
pdf=fitz.open(sys.argv[1]);data=json.loads(Path(sys.argv[2]).read_text())
colors={'sheltered':(35/255,125/255,117/255),'unsheltered':(173/255,83/255,31/255),'sos':(117/255,97/255,143/255)}
bars={k:[] for k in colors};swatches={k:[] for k in colors}
for pageindex,page in enumerate(pdf):
 for d in page.get_drawings():
  c=d.get('fill') or d.get('color')
  if not c:continue
  for key,color in colors.items():
   if len(c)!=3 or max(abs(a-b) for a,b in zip(c,color))>.005:continue
   r=d['rect'];item=(pageindex,tuple(round(v,2) for v in r))
   if abs(r.height-17.25)<.1 and r.width>1 and item not in bars[key]:bars[key].append(item)
   if abs(r.width-9.75)<.1 and abs(r.height-9.75)<.1 and item not in swatches[key]:swatches[key].append(item)
expected={k:sum(row.get(k) is not None and row[k]>0 for region in data['regions'] for row in region['rows']) for k in colors}
for k in colors:
 assert len(bars[k])==expected[k],f'{k}: {len(bars[k])} visible PDF bars, expected {expected[k]}'
 assert len(swatches[k])==(1 if k=='sos' else 2),f'{k}: missing PDF legend swatch'
text=' '.join(p.get_text() for p in pdf)
for region in data['regions']:
 for row in region['rows']:
  for k in ['total','sheltered','unsheltered','sos']:
   if row.get(k) is not None:assert format(row[k],',') in text,(region['scope'],row['year'],k)
for label in ['Preliminary','Pending','Safe Outdoor Space','Methods and limits']:assert label in text,label
urls={a.get('uri') for p in pdf for a in p.get_links()}
for region in data['regions']:
 for url in [region['source'],region['methodURL'],region['archiveURL']]+[c['url'] for c in region.get('supplementalSources',[])]:assert url in urls,url
print(json.dumps({'pdf':Path(sys.argv[1]).name,'pages':len(pdf),'bars':{k:len(v) for k,v in bars.items()},'swatches':{k:len(v) for k,v in swatches.items()},'chart_pages':sorted({i+1 for vals in bars.values() for i,r in vals}),'labels_values_citations':'pass'}))
