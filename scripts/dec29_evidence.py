"""Exact approved P15–P21 transition with the #211 validators retained."""
from pathlib import Path
import copy
import hashlib
import html as escape_html
import json
import re
from lxml import html
ROOT=Path(__file__).resolve().parents[1]
INPUT_SHA256='791290ca7a59234cfbf640998c80f33146b3085aeba92f8723ec2498bc9a497a'
def pin(value):
 return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
def approved():
 data=(ROOT/'_data/dec29-reviewed-evidence.json').read_bytes()
 assert hashlib.sha256(data).hexdigest()==INPUT_SHA256,'unreviewed December 29 evidence input'
 return json.loads(data)
def apply_records(rows, archive=None):
 t=approved();result={r['key']:r for r in rows};assert len(result)==len(rows)==2360
 for c in t['changes']:
  key=c['key'];assert result.get(key)==c['before'],('December 29 predecessor changed',key)
  if c['before']is not None:
   assert c['after']['id']==c['before']['id'] and c['after']['live']==c['before']['live']
  else:
   assert c['after']['type']=='Sources' and not c['after']['filterPrograms'] and not c['after']['filterSourceTypes']
  result[key]=copy.deepcopy(c['after'])
 assert len(result)==2405 and len(t['changes'])==63
 verify_archive(archive)
 return list(result.values())
def restore_records(rows):
 t=approved();core=len(rows)==2405
 assert pin(rows)==t['afterCoreSHA256'if core else 'afterRecordsSHA256'],'unrelated or reviewed Search record changed'
 result={r['key']:r for r in rows}
 for c in t['changes']:
  assert result[c['key']]==c['after'],('changed reviewed record',c['key'])
  if c['before']is None:del result[c['key']]
  else:result[c['key']]=c['before']
 assert pin(list(result.values()))==t['beforeCoreSHA256'if core else 'beforeRecordsSHA256'],'Search predecessor changed'
 return list(result.values())
def verify_archive(data=None):
 t=approved()
 if data is None:data=(ROOT/'december-evidence.html').read_bytes()
 assert hashlib.sha256(data).hexdigest()==t['archiveSHA256'],'changed December evidence archive'
 doc=html.fromstring(data);ids=doc.xpath('//*[@id]/@id');assert len(ids)==len(set(ids))
 for c in t['changes']:
  r=c['after'];el,=doc.xpath('//*[@id=$id]',id=r['id'])
  assert ' '.join(r['desc'].split())in ' '.join(' '.join(el.itertext()).split())
  assert {p['url']for p in r['citations']if p['label']!='December 29 evidence supplement • exact cited sources and qualifications'}<=set(el.xpath('.//a/@href'))
 return doc

def historical_archive(data=None):
 """Check final bytes first, then run old source assertions on their exact predecessor articles."""
 t=approved();doc=verify_archive(data)
 for sid,prior in t['previousArchiveArticles'].items():
  el,=doc.xpath('//*[@id=$id]',id=sid);el.getparent().replace(el,html.fromstring(prior))
 return doc

def render_archive(prior):
 """Project approved paragraphs from the normal archive generator without changing old anchors."""
 t=approved();assert hashlib.sha256(prior.encode()).hexdigest()==t['archiveBeforeSHA256'],'archive predecessor changed'
 esc=lambda s:escape_html.escape(str(s or ''),quote=True);parts=[];text=prior
 for c in t['changes']:
  r=c['after'];node=('<article class="evidence" id="'+esc(r['id'])+'"><h2>'+esc(r['title'])+'</h2>'+''.join('<p>'+esc(p)+'</p>'for p in r['desc'].split('\n\n'))+'<p>'+esc(r.get('limit'))+'</p><ul>'+''.join('<li><a href="'+esc(s['url'])+'">'+esc(s['label'])+'</a></li>'for s in r['citations']if s['label']!='December 29 evidence supplement • exact cited sources and qualifications')+'</ul></article>')
  match=re.search(r'<article\b[^>]*id="'+re.escape(r['id'])+r'"[^>]*>.*?</article>',text,re.S)
  if match:text=text[:match.start()]+node+text[match.end():]
  else:parts.append(node)
 text=text.replace('</main>','<section id="dec29-evidence"><h2>Evidence added December 29, 2026</h2>'+''.join(parts)+'</section></main>')
 assert hashlib.sha256(text.encode()).hexdigest()==t['archiveSHA256'],'archive regeneration differs from reviewed content'
 return text

def validate_registry(registry,rows,legacy_validate):
 t=approved()
 assert pin(registry)==t['registryAfterSHA256'],'unreviewed December 29 registry'
 assert registry['providers']==t['registryBefore']['providers'] and len(registry['providers'])==60
 assert len(registry['links'])==325 and len({(e['provider'],e['record'])for e in registry['links']})==325
 assert len({e['record']for e in registry['links']})==240
 baseline=restore_records(rows)
 # Run the entire #211 validation, including all historic registry fingerprints.
 assert pin(t['registryBefore'])==t['registryBeforeSHA256']=='23382f3a69eb1402f9802e2c142cafe5ba6a1186a06cda2ac158dfae8d28f756'
 legacy_validate(t['registryBefore'],baseline)
 current={r['key']:r for r in rows};assert len(current)==len(rows)==2533
 for i,edge in enumerate(registry['links']):
  assert edge['reviewedHash']==pin(current[edge['record']]),('reviewed record hash',edge['record'])
  if i<272:
   before=t['registryBefore']['links'][i]
   assert {k:v for k,v in edge.items()if k!='reviewedHash'}=={k:v for k,v in before.items()if k!='reviewedHash'}
   for ref in edge['evidence']:
    field,n=ref.split(':')
    if field=='roleSources':assert registry[field][edge['record']][int(n)]==t['registryBefore'][field][edge['record']][int(n)]
  else:
   choice=t['addedEdges'][i-272]
   assert (edge['provider'],edge['record'],edge['role'])==(choice['provider'],choice['record'],choice['role'])
   assert edge['assignment']['roleLabel']==choice['readerRole'] and edge['assignment']['categories']==choice['categories']
   assert edge['evidence']==choice['evidence'] and choice['categories'] and set(choice['categories'])<=set(['funding','projects','payments','outcomes'])
   assert [registry['roleSources'][edge['record']][int(ref.split(':')[1])]for ref in edge['evidence']]==choice['sources']
   assert all(s['url'].startswith('https://') and s['label']for s in choice['sources'])
 return registry
