"""Explicit ADOH Q1 public projection. No source fetching or master ingestion."""
import json,re
from html import escape
from pathlib import Path
SITE='https://housingaccountabilityproject.org/'
def data(root):return json.loads((root/'data/adoh-q1-review.json').read_text())
def wording(r):
 amount='$'+format(float(r['Quarter HTF expenditure USD']),',.2f')
 return (f"Contract {r['Contract number']}: {amount} spent from the State Housing Trust Fund during July 1–September 30, 2026 (SFY2027 Q1). "
 f"Award fiscal year {r['Fiscal year obligated']}. Grantee-reported quarterly output: {r['Quarter reported output']} {r['Output type'].lower()}, against a contract goal of {r['Total projected output']}. "
 "These are the report’s separate expenditure and output columns, not a cost per outcome or proof that this quarter’s expenditure produced this quarter’s output.")
LIMIT='State expenditure and grantee-reported quarterly output. No recipient cash payment, unique people across quarters, occupancy, vacancies, placements or sustained retention established. Do not add unlike output categories or treat contract goals as delivered results.'
def upsert(path,name,section):
 text=path.read_text();start='<!-- ADOH Q1 '+name+' START -->';end='<!-- ADOH Q1 '+name+' END -->'
 wrapped=start+'\n'+section+'\n'+end
 if start in text:text=re.sub(re.escape(start)+r'.*?'+re.escape(end),lambda m:wrapped,text,flags=re.S)
 else:
  assert text.count('</main>')==1,path
  text=text.replace('</main>',wrapped+'\n</main>')
 path.write_text(text)
def render_pages(root):
 d=data(root);url=d['sourceURL']
 for scope,path,sid in [('tucson','funding-explorer.html','SRC-D23-HTFQ1'),('phoenix','phoenix/records.html','PHX-SRC-D23-HTFQ1')]:
  s=f'<section class="wrap" id="adoh-q1-2027-{scope}" aria-labelledby="adoh-q1-title-{scope}"><h2 id="adoh-q1-title-{scope}">State Housing Trust Fund: SFY2027 Q1</h2>'
  s+='<p>July 1–September 30, 2026. The year filter includes calendar 2026 and labeled fiscal 2027; the award year printed below is a different field. Each contract keeps its own measure. No regional or statewide total is added here.</p>'
  if scope=='tucson':s+='<p><a href="housing-projects.html#project-pub-005">Tucson House: Q1 evidence is attached to its existing project record.</a></p>'
  else:s+='<p><a href="#PHX-D16-HTF-538-25">Contract 538-25: Q1 evidence is attached to its existing funding record, with Q3 retained separately.</a></p>'
  for r in d['contracts']:
   if r['scope']!=scope:continue
   s+=f'<article class="record" id="{r["id"]}"><h3>{escape(r["Project or grantee"])}</h3><p>{escape(wording(r))}</p><p>{escape(LIMIT)}</p><p><a href="{url}#page={r["PDF page"]}">{sid}: PDF p. {r["PDF page"]}, contract {r["Contract number"]}; p. 34 key</a></p></article>'
  s+=f'<p id="{sid}"><a href="{url}#page=32">{sid}: ADOH Q1 SFY2027 report, PDF pp. 32–34</a>. Report letter dated December 21, 2026. Address fields can identify a project or grantee. Regional observations above use named projects/programs; five ambiguous service geographies remain excluded.</p></section>'
  upsert(root/path,scope,s)
 # Preserve the original project summary and qualifications. Add one funding note.
 p=root/'housing-projects.html';t=p.read_text();base='A comparable project-spending total is not established in this summary.'
 start='<!-- ADOH Q1 TUCSON-HOUSE START -->';end='<!-- ADOH Q1 TUCSON-HOUSE END -->'
 note=start+' '+escape(d['existingNotes']['project-pub-005'])+f' <a href="{url}#page=32">SRC-D23-HTFQ1: PDF p. 32 contract 435-24; p. 34 key</a>'+end
 if start in t:t=re.sub(re.escape(start)+'.*?'+re.escape(end),lambda m:note,t,flags=re.S)
 else:
  assert t.count(base)==1
  t=t.replace(base,base+note)
 p.write_text(t)
 p=root/'library.html';t=p.read_text();start='<!-- ADOH Q1 LIBRARY START -->';end='<!-- ADOH Q1 LIBRARY END -->'
 block=start+f'<p><a href="{url}">ADOH SFY2027 Q1 report</a>: original statewide source. <a href="funding-explorer.html#adoh-q1-2027-tucson">Tucson/Pima observations</a> and <a href="phoenix/records.html#adoh-q1-2027-phoenix">Phoenix/Maricopa observations</a>. Award year, spending quarter and grantee-reported output remain separate.</p>'+end
 if start in t:t=re.sub(re.escape(start)+'.*?'+re.escape(end),lambda m:block,t,flags=re.S)
 else:
  assert t.count('</main>')==1
  t=t.replace('</main>',block+'\n</main>')
 p.write_text(t)
def apply(rows,root):
 d=data(root);by={r['id']:r for r in rows};url=d['sourceURL']
 # Q3 amount, primary source and original period stay unchanged on 538-25.
 for rid,sid in [('project-pub-005','SRC-D23-HTFQ1'),('PHX-D16-HTF-538-25','PHX-SRC-D23-HTFQ1')]:
  r=by[rid];note=d['existingNotes'][rid]
  if note not in r['desc']:r['desc']+=' '+note
  r['years']=sorted(set(r['years']+[2026,2027]));r['related']=list(dict.fromkeys(r['related']+[sid]))
  r['terms']+=' SFY2027 Q1 July September calendar 2026 '+sid
  cite={'url':url+'#page=32','label':sid+' · Q1 SFY2027, PDF p.32 contract '+('435-24' if rid=='project-pub-005' else '538-25')+'; p.34 key'}
  if cite not in r['citations']:r['citations'].append(cite)
  r['periodExplanation']=d['filterPolicy']+' Existing primary observation remains '+r['period']+'. Q1 is a separately labeled observation in the description.'
 for scope,sid in [('tucson','SRC-D23-HTFQ1'),('phoenix','PHX-SRC-D23-HTFQ1')]:
  assert sid not in by
  path='funding-explorer.html' if scope=='tucson' else 'phoenix/records.html'
  rows.append(dict(scope=scope,id=sid,type='Sources',region='Tucson & Pima County' if scope=='tucson' else 'Phoenix & Maricopa County',title='ADOH SFY2027 Q1: HTF expenditure table and key',place='Arizona Department of Housing',period=d['reportingPeriod'],years=[2026,2027],stage='Official quarterly report',lead='',desc='Regional source reference to the same original statewide PDF; IDs are not two distinct documents or additive funding.',limit=LIMIT,url=url+'#page=32',locator='PDF pp.32–33 table; p.34 key',live=SITE+path+'#'+sid,related=[],terms=sid+' HTF Housing Trust Fund Q1 SFY2027',program='State Housing Trust Fund',key=scope+':'+sid,citations=[dict(url=url+'#page=32',label='ADOH report PDF pp.32–34')],filterPrograms=['State Housing Trust Fund'],filterSourceTypes=['Plans & performance reports'],filterPairs=[['Plans & performance reports','State Housing Trust Fund']],facetValues=[]))
 for r in d['contracts']:
  assert r['id'] not in by
  scope=r['scope'];sid=r['Source ID'];path='funding-explorer.html' if scope=='tucson' else 'phoenix/records.html'
  rows.append(dict(scope=scope,id=r['id'],type='Funding',region='Tucson & Pima County' if scope=='tucson' else 'Phoenix & Maricopa County',title=r['Project or grantee']+' — HTF Q1 SFY2027',place=r['Preliminary geography disposition'],period=d['reportingPeriod'],years=[2026,2027],stage='Quarterly reported HTF expenditure + grantee-reported output',lead='$'+format(float(r['Quarter HTF expenditure USD']),',.2f'),desc=wording(r),limit=LIMIT,url=r['Source'],locator='PDF p.'+r['PDF page']+' contract '+r['Contract number']+'; p.34 key',live=SITE+path+'#'+r['id'],related=[sid],terms=r['id']+' '+r['Contract number']+' SFY2027 Q1 calendar 2026',program='State Housing Trust Fund',key=scope+':'+r['id'],citations=[dict(url=r['Source'],label=sid+' PDF p.'+r['PDF page']+'; p.34 key')],filterPrograms=['State Housing Trust Fund'],filterSourceTypes=['Plans & performance reports'],filterPairs=[['Plans & performance reports','State Housing Trust Fund']],facetValues=[],unknownPeriod=False,periodExplanation=d['filterPolicy']))
 assert len(rows)==2264 and len({r['key'] for r in rows})==2264
 return rows
