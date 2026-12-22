"""Project the reviewed public Dec17 fields into the one Unified Search index."""
def apply(rows,data,mk):
 for r in data['records']:
  rid=r['id'];a=r['after'];scope='tucson' if r['region']=='Tucson/Pima' else 'phoenix';citations=[{'url':c['url'],'label':c['id']+' · '+c['locator']} for c in r['citations']]
  kind='Board & council records' if rid in ['FQ-035','PHX-FM17-HSC-CEILING'] else 'Plans & performance reports' if rid=='PHX-FM17-002' else 'Award tables & datasets'
  program='Housing Choice Vouchers' if scope=='tucson' else 'Key Campus operations' if 'HSC' in rid else 'Heat relief' if rid=='PHX-FM17-002' else 'Conduit financing'
  found=next((x for x in rows if x['id']==rid and x['scope']==scope),None)
  if rid=='FQ-035' or rid=='PHX-FM17-002':
   assert found is None
   found=mk(scope,rid,'Questions' if scope=='tucson' else 'Updates',a['title'],r['recipient'],r['period'],[2026],a['status'],'',a['finding']+' '+a.get('question',a.get('open_question','')),a.get('qualification','')+' '+a['funding_stage'],citations[0]['url'],citations[0]['label'],'https://housingaccountabilityproject.org/'+r['canonical'],r['source_ids'],' '.join(r['aliases']),program)
   found.update(citations=citations,historicalLinks=[],evidenceNotes=[],facetValues=[]);rows.append(found)
  elif rid=='PHX-WEB-020':
   assert found is not None
   found['desc']+=' '+r['recipient']+' · '+r['period']+'. '+a['append_note'];found['limit']+=' '+a['status'];found['citations']+=citations;found['related']=list(dict.fromkeys(found['related']+r['source_ids']))
  else:
   assert found is not None and found['lead']=='$5,375,000'
   found['period']=r['period'];found['desc']=a['finding']+' '+a['included_in_ceiling_note'];found['limit']=a['qualification']+' '+a['status'];found['citations']=citations
  aliases=r['aliases']+r['source_ids']
  found['terms']+=' '+' '.join(aliases);found['recordAliases']=r['aliases'];found['related']=list(dict.fromkeys(found['related']+r['aliases']))
  if rid=='PHX-WEB-020':
   found['filterSourceTypes']=list(dict.fromkeys(found['filterSourceTypes']+[kind]));found['filterPrograms']=list(dict.fromkeys(found['filterPrograms']+[program]));found['filterPairs']=[list(p) for p in dict.fromkeys(tuple(p) for p in found['filterPairs']+[[kind,program]])]
  if rid!='PHX-WEB-020':found.update(filterSourceTypes=[kind],filterPrograms=[program],filterPairs=[[kind,program]],program=program)
  for c in r['citations']:
   if c['id']=='SRC-063':continue
   source=next((x for x in rows if x['id']==c['id'] and x['type']=='Sources'),None)
   if source is None:
    source=mk(scope,c['id'],'Sources',c['title'],r['recipient'],r['period'],[2026],'Official source','',c['locator'],'Read with the related record and its unresolved scope.',c['url'],c['locator'],c['url'],[rid],'',program);source.update(citations=[{'url':c['url'],'label':c['locator']}],historicalLinks=[],evidenceNotes=[],facetValues=[]);rows.append(source)
   source.update(filterSourceTypes=[kind],filterPrograms=[program],filterPairs=[[kind,program]],period=r['period'],years=[2026]);source['related']=list(dict.fromkeys(source['related']+[rid]))
 return rows
