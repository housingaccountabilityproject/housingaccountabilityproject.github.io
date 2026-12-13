(function(root){
'use strict';
const missing='Not established in this index';
const scopes={tucson:'Tucson / Pima County',phoenix:'Phoenix and Maricopa County'};
function metadata(r,key){return (r.metadata||[]).filter(([k])=>k===key).map(([,v])=>v).join(' · ');}
function useful(v){return v&&v!=='Not separately tagged'&&v!=='other'&&v!=='unresolved'?v:'';}
function isExternalEvidence(href){
 try {
  const url=new URL(href);
  return ['https:','http:'].includes(url.protocol) &&
   !['housingaccountabilityproject.github.io','housingaccountabilityproject.org'].includes(url.hostname);
 } catch { return false; }
}
function original(r){const links=[...(r.correctedSourceUrl?[{title:'Corrected source',url:r.correctedSourceUrl}]:[]),...(r.originals||[]),...(r.programPeriod?.evidence||[]).map(e=>({title:e.locator||'Period evidence',url:e.url})),...(r.links||[])];return links.find(l=>isExternalEvidence(l.url))||links[0]||{title:'Full public record',url:r.url};}
function formatInstant(value){
 if(!/^\d{4}-\d{2}-\d{2}T/.test(value))return value;
 return new Intl.DateTimeFormat('en-US',{timeZone:'America/Phoenix',dateStyle:'long',timeStyle:'medium'}).format(new Date(value))+' MST (UTC−7)';
}
function publication(r){
 if(r.publicationPending)return 'Website publication time pending verification';
 const stamp=r.raw?.feed_timestamps?.published||metadata(r,'Website publication timestamp');if(stamp)return formatInstant(stamp);
 const texts=[...(r.raw?.timestamps?.publication||[]),metadata(r,'Publication date context')];
 for(const text of texts){const m=String(text).match(/^(?:Published|Posted):\s*(.*?(?:MST(?:\s*\(Tucson\))?|\(Tucson\)|\d{4}))(?:\.|$)/);if(m)return m[1];}
 return 'Publication date not established';
}
function documentDate(r){
 const date=r.documentDate?.date?(r.documentDate.date+' · '+r.documentDate.role):metadata(r,'Document date');if(date)return date;
 const context=[metadata(r,'Dates & coverage'),r.yearNote||''].join(' ');
 // Only explicit document-date wording is eligible. Never use a review/check date.
 const m=context.match(/(?:document|report|memo|notice|audit|letter)\s+(?:is\s+)?dated\s+([A-Z][a-z]+ \d{1,2},? \d{4})/i);if(m)return m[1];
 const direct=['Document date','Notice publication date','Original newsletter publication date','Award-announcement publication date','City recap publication date','Federal Register publication date','Memo date','Presentation date'];
 if(direct.includes(r.yearBasis)&&r.years.length)return r.years.join(', ')+' · year only; date context in details';
 return missing;
}
function period(r){
 if(r.category==='funding'){
  const row=root.HAPFundingPeriods?.get(r.scope,r.id);
  return row?root.HAPFundingPeriods.label(row):!r.programPeriod?.years.length&&r.programPeriod?.status!=='not_applicable'?'Unknown / not established':r.programPeriod.label;
 }
 const labeled=useful(metadata(r,'Period'));if(labeled)return labeled;
 const context=metadata(r,'Dates & coverage');
 if(context&&/coverage|reporting period|plan period|survey period|fiscal year|program year/i.test(context))return context.split(/\.\s/)[0];
 if(r.category==='sources'&&!['Reporting period','Draft reporting period','ACS 1-year survey period','Annual agency-plan period','Annual reporting year','Fiscal reporting coverage','Audited fiscal coverage','Plan fiscal/program coverage'].includes(r.yearBasis))return missing;
 if(/period|coverage|fiscal year|grant years|competition cycle|reporting/i.test(r.yearBasis||'')&&!/no explicit|not specified|unresolved|without|unknown/i.test(r.yearBasis||''))return r.years.length?r.years.join(', ')+' · '+r.yearBasis:missing;
 return missing;
}
function summary(r){return r.shortSummary||r.displaySummary||(r.id==='federal-allocations-2026'?r.raw.summary.slice(1,7).join(' '):(r.summary||[]).join(' '));}
function related(r){return (r.sourceIds||[]).filter(id=>id!==r.id).join(' · ')||'Not separately listed; follow the evidence links';}
function fields(r,programNames){
 const agency=useful(r.agency)||missing,place=r.place||scopes[r.scope]+' · regional search scope';
 if(r.tucsonFunding){
  const citations=r.programPeriod.evidence.map((item,i)=>r.sourceIds[i]+' · '+item.locator);
  return [['Program',r.programs.join(' · ')],['Recipient / area',r.place],
          ['Funding year / period',period(r)],['Source',citations.join(' / ')]];
 }
 if(r.category==='funding')return [['Program',(programNames||r.programs||[]).join(' · ')||missing],['Administering body',agency],['Place / scope',place],['Funding year / period',period(r)],['Period review',root.HAPFundingPeriods?.reviewLabel(root.HAPFundingPeriods.get(r.scope,r.id))||'Published baseline · funding-period review pending']];
 if(r.category==='sources')return [['Issuer',agency],['Document date',documentDate(r)],['Period covered',period(r)],['Status',r.label||missing]];
 if(r.category==='questions')return [['Place / scope',place],['Period',period(r)],['Related evidence',related(r)]];
 return [['Actual publication date',publication(r)],['Affected records',related(r)]];
}
root.HAPCardStandard={isExternalEvidence,metadata,formatInstant,publication,documentDate,period,summary,original,fields};if(typeof module!=='undefined')module.exports=root.HAPCardStandard;
})(typeof window==='undefined'?globalThis:window);
