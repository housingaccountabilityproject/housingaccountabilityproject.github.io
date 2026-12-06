import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const here=fileURLToPath(new URL('./',import.meta.url));
const root=realpathSync(join(here,'../..'));
const bellFundingYearMeaning='The City identified 2019 and 2020 HOME funds for the call for interest; that pool statement does not establish Bell’s project draw or active agreement term.';
const visibleYearSummaries = {
 'project-garfield-ii': 'Funding year / meaning: The City identified 2021 HOME funds and a forward allocation of 2022 HOME funds as available to the round. The State Auditor separately lists a 2022 federal LIHTC award. Neither proves project HOME use, payment, equity received or spending.',
 'project-falcon-park': 'Funding year / meaning: The City identified FY2022 HOME funds and a forward allocation of FY2023 HOME funds as available to the round. The State Auditor separately lists a 2022 4% LIHTC award. Neither proves project HOME use, payment or spending.',
};
function assertBellFundingYearMeaning(actual){
 assert.equal(actual,bellFundingYearMeaning,'25th @ Bell funding year meaning and draw/agreement qualification');
}
if(process.argv[2]==='--assertion-self-test'){
 assert.doesNotThrow(()=>assertBellFundingYearMeaning(bellFundingYearMeaning));
 const missingQualification='The City identified 2019 and 2020 HOME funds for the call for interest.';
 assert.throws(()=>assertBellFundingYearMeaning(missingQualification),/25th @ Bell funding year meaning/);
 console.log('Bell exact funding-year qualification and missing-caveat control passed.');
 process.exit(0);
}
const built=realpathSync(process.argv[2]), output=resolve(process.argv[3]);
assert(built!==root && relative(root,built).startsWith('..'), 'Serve the audited output outside the checkout');
mkdirSync(output,{recursive:true});
const specs=JSON.parse(readFileSync(join(here,'project-cards-r5.json')));
const server=spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory',built],{stdio:['ignore','pipe','ignore']});
const port=await new Promise((ok,fail)=>{
  server.once('error',fail);
  server.stdout.once('data',line=>{const m=String(line).match(/port (\d+)/); m?ok(m[1]):fail(Error(String(line)));});
});
const origin='http://127.0.0.1:'+port, publicOrigin='https://housingaccountabilityproject.org/';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const results=[];
async function readCard(article,canonical){
  return article.evaluate((el,base)=>{
    const text=n=>{
      const walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),parts=[];
      while(walker.nextNode())parts.push(walker.currentNode.nodeValue);
      return parts.join(' ').replace(/\s+/g,' ').trim();
    };
    const values=q=>[...el.querySelectorAll(q)].map(text);
    return {title:text(el.querySelector(':scope>h2,:scope>h3')),group:el.dataset.group,stages:el.dataset.projectStages,
      fields:values(':scope>dl>div>*'),paragraphs:values('p:not(.search-why)'),summaries:values('summary'),
      links:[...el.querySelectorAll('a')].map(a=>[text(a),new URL(a.getAttribute('href'),base).href]),
      other:values('details h3,details strong,details span')};
  },canonical);
}
// PDF annotations need page coordinates when two records share a page.
function readFundingPdfSections(pdf,order){
 const inspect=`
import json, sys, pymupdf
pdf, order = sys.argv[1], json.loads(sys.argv[2])
rows, links, starts = [], [], {}
with pymupdf.open(pdf) as doc:
    for page in doc:
        for block in page.get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                value = "".join(span["text"] for span in line["spans"]).strip()
                pos = (page.number, line["bbox"][1])
                rows.append((pos, value))
                if value.startswith("Record ID: "):
                    ident = value.removeprefix("Record ID: ").strip()
                    if ident in order:
                        assert ident not in starts, ("duplicate PDF record", ident)
                        starts[ident] = pos
        for annotation in page.get_links():
            if annotation.get("uri"):
                links.append(((page.number, annotation["from"].y0), annotation["uri"]))
    end = (len(doc), 0)
assert list(starts) == order, ("unexpected PDF records or order", list(starts))
bounds = [starts[key] for key in order] + [end]
assert bounds == sorted(bounds), "out-of-order PDF record boundaries"
print(json.dumps({
    key: {"text": " ".join(v for p,v in rows if lo <= p < hi),
          "links": [v for p,v in links if lo <= p < hi]}
    for key,lo,hi in zip(order,bounds,bounds[1:])
}))
`;
 return JSON.parse(execFileSync('python3',['-c',inspect,pdf,JSON.stringify(order)],{encoding:'utf8'}));
}

try {
 const referencePage=await browser.newPage();
 try {
  await referencePage.goto(origin+'/robots.txt');
  const internal=[...new Set(Object.values(specs).flatMap(spec=>Object.values(spec.cards).flatMap(card=>
    card.links.map(([,href])=>href).filter(href=>href.startsWith(publicOrigin)))))];
  const broken=await referencePage.evaluate(async targets=>{
   const pages=new Map(), failures=[];
   for(const target of targets){
    const url=new URL(target);
    if(!pages.has(url.pathname)){
     const response=await fetch(url.pathname);
     if(!response.ok)throw Error('Catalog destination '+url.pathname+' returned '+response.status);
     pages.set(url.pathname,new DOMParser().parseFromString(await response.text(),'text/html'));
    }
    const fragment=decodeURIComponent(url.hash.slice(1));
    if(fragment && pages.get(url.pathname).querySelectorAll('#'+CSS.escape(fragment)).length!==1)failures.push(target);
   }
   return failures;
  },internal);
  assert.deepEqual(broken,[]);
  writeFileSync(join(output,'internal-destinations.json'),JSON.stringify(internal,null,2));
 } finally {await referencePage.close();}
 for(const [path,spec] of Object.entries(specs)){
  const cardCases={...spec.cards,...(spec.additional_cases||{})};
  const phoenix=path.startsWith('phoenix/'), sel=phoenix?'[data-connection-entry]':'[data-catalog-entry]';
  const prefix=phoenix?'connections':'catalog', group=phoenix?'#connection-filter':'#catalog-filter';
  const title=phoenix?'Phoenix Projects & phases — search results':'Tucson & Pima County Housing Projects & Outcomes records';
  const canonical=new URL(path,publicOrigin).href;
  for(const width of [390,1280]){
   const context=await browser.newContext({viewport:{width,height:900}});
   try {
    const page=await context.newPage(),errors=[],independentFailures=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
    await page.goto(origin+'/'+path);
    try{assert.deepEqual(await page.locator(sel).evaluateAll(ns=>ns.map(n=>n.id)),spec.order);}
    catch(error){independentFailures.push(`catalog order: ${error.stack||error}`);}
    const search=page.locator(phoenix?'#connection-query':'#catalog-search');
    const phoenixYearCards=[
     ['project-bell',[bellFundingYearMeaning],'BELL-06'],
     ['project-pueblo',['Council item 44 identifies 2021 HOME funds and a forward allocation of 2022 HOME funds available to the round; project use or split is not established.'],'PHX-WEB-043'],
     ['project-garfield-ii',[visibleYearSummaries['project-garfield-ii']],'PHX-WEB-039'],
     ['project-falcon-park',[visibleYearSummaries['project-falcon-park']],'PHX-WEB-040'],
     ['project-phoenix-manor',['2023 LIHTC award · not grant spending','The State Auditor lists Phoenix Manor / Reliant - Phoenix Manor, LLC for a 2023 4% award: $47,056,900 in tax credits over ten years. This is distinct from R4’s separately reported >$43.5m equity and is not grant dollars or spending.'],'PHX-WEB-028'],
     ['project-la-esperanza-terrace',['Council item 41 identifies 2021 HOME funds and a forward allocation of 2022 HOME funds available to the round; the project’s actual HOME year or split is not established.'],'PHX-WEB-049'],
    ];
    for(const [id,expected] of Object.entries(cardCases)){
     try{
      await page.goto(origin+'/'+path+'#'+id);
      const card=page.locator('#'+id);
      await card.waitFor({state:'visible'});
      assert.equal(await card.count(),1);
      const normalized={...expected,links:expected.links.map(([l,u])=>[l,new URL(u).href])};
      assert.deepEqual(await readCard(card,canonical),normalized,id);
     }catch(error){independentFailures.push(`${id} card content: ${error.stack||error}`);}
     try{
      await search.fill(id);
      const matches=id==='rio-azul-phase-i'?['rio-azul-phase-i','rio-azul-phase-ii']:[id];
      assert.deepEqual(await page.locator(sel+':visible').evaluateAll(ns=>ns.map(n=>n.id)),matches,id+' search');
      await search.fill('');
     }catch(error){independentFailures.push(`${id} search: ${error.stack||error}`);}
    }
    if(phoenix){
     for(const [id,phrases,evidenceId] of phoenixYearCards){
      try{
       await page.goto(origin+'/'+path+'#'+id);
       const card=page.locator('#'+id);
       await card.waitFor({state:'visible'});
       assert.equal(await card.locator('details[open]').count(),0,id+' year meaning is visible without opening details');
       if (Object.hasOwn(visibleYearSummaries, id)) {
        const summary = card.locator('.project-year-summary');
        assert.equal(await summary.count(), 1, id+' has one funding summary');
        assert(await summary.isVisible(), id+' summary is visible with details closed');
        assert.equal(await summary.innerText(), visibleYearSummaries[id], id+' exact funding summary');
        assert.equal(await card.locator('a[href="records.html#'+evidenceId+'"]').count(), 3, id+' keeps all three evidence references');
       }
       const text=await card.innerText();
       for(const phrase of phrases)assert(text.includes(phrase),id+' visible program/year qualification: '+phrase);
       if(id==='project-bell'){
        const actual=await card.locator('.city-project-facts > div').evaluateAll(rows=>{
         const row=rows.find(item=>item.querySelector('dt')?.textContent.trim()==='Funding year / meaning');
         return row?.querySelector('dd')?.textContent.replace(/\s+/g,' ').trim()||null;
        });
        assertBellFundingYearMeaning(actual);
       }
       assert(await card.locator('a[href*="records.html#'+evidenceId+'"]').count()>0,id+' links to exact indexed evidence '+evidenceId);
      }catch(error){independentFailures.push(`${id} visible funding/evidence check: ${error.stack||error}`);}
     }
     for(const term of ['Pueblo','Ascent on Broadway']){
      try{
       await search.fill(term);
       assert.deepEqual(await page.locator(sel+':visible').evaluateAll(ns=>ns.map(n=>n.id)),['project-pueblo']);
      }catch(error){independentFailures.push(`Phoenix ${term} search: ${error.stack||error}`);}
     }
     try{assert.equal(await page.locator('#city-home-contract-completions a[href="#project-la-esperanza-terrace"]').count(),1);}
     catch(error){independentFailures.push(`La Esperanza contract completion destination: ${error.stack||error}`);}
     try{await search.fill('');}catch(error){independentFailures.push(`Phoenix search reset: ${error.stack||error}`);}
    }else assert.equal(spec.order[spec.order.indexOf('project-pub-005')+1],'sugar-hill-on-stone');
    for(const [control,slot] of [[group,0],['#city-project-stage',1]]){
     const choose=async value=>{
      if(await page.locator(control).isVisible())await page.locator(control).selectOption(value);
      else await page.locator(control+' + .filter-chips button[data-value="'+value+'"]').press('Enter');
     };
     let options=[];
     try{options=await page.locator(control+' option').evaluateAll(ns=>ns.map(n=>n.value).filter(Boolean));}
     catch(error){independentFailures.push(`${control} filter options: ${error.stack||error}`);continue;}
     for(const choice of options){
      try{
       await choose(choice);
       const expected=spec.order.filter(id=>spec.filters[id][slot].split(' ').includes(choice));
       const found=[];
       do{
        found.push(...await page.locator(sel+':visible').evaluateAll(ns=>ns.map(n=>n.id)));
        const next=page.locator('#'+prefix+'-next');
        if(!await next.isVisible() || await next.isDisabled())break;
        await next.press('Enter');
       }while(found.length<=spec.order.length);
       assert.deepEqual(found,expected,choice);
      }catch(error){independentFailures.push(`${control} ${choice} filter: ${error.stack||error}`);}
     }
     try{await choose('');}catch(error){independentFailures.push(`${control} filter reset: ${error.stack||error}`);}
    }
    try{
     const focusId=Object.keys(cardCases).at(-1);
     await page.goto('about:blank');
     await page.goto(origin+'/'+path+'#'+focusId);
     await page.waitForFunction(id=>document.activeElement.id===id,focusId);
     const summary=page.locator('#'+focusId+'>details>summary');
     await summary.waitFor({state:'visible'});
     if(await summary.evaluate(s=>s.parentElement.open))await summary.press('Enter');
     await summary.focus();await summary.press('Enter');
     assert(await summary.evaluate(s=>s===document.activeElement && s.parentElement.open));
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'catalog overflow');
    }catch(error){independentFailures.push(`keyboard/focus and viewport: ${error.stack||error}`);}
    if(width===1280){
     const pdf=join(output,phoenix?'maricopa.pdf':'pima.pdf');
     try{
      await page.locator('#print-scope').selectOption('all');
      await page.locator('#print-detail').selectOption('full');
      await page.locator('#preview-print').press('Enter');
      const report=page.locator('#search-print-output');await report.waitFor({state:'visible'});
      assert.equal(await report.locator(':scope>h1').innerText(),title);
      assert.deepEqual(await report.locator('[data-print-record-id]').evaluateAll(ns=>ns.map(n=>n.dataset.printRecordId)),spec.order);
     }catch(error){independentFailures.push(`print preview list: ${error.stack||error}`);}
     const report=page.locator('#search-print-output');
     for(const [id,expected] of Object.entries(cardCases)){
      try{
       const record=report.locator('[data-print-record-id="'+id+'"]');
       const links=await record.locator('a').evaluateAll(ns=>ns.map(a=>a.href));
       assert.deepEqual(links,[...expected.links.slice(1).map(([,u])=>new URL(u).href),canonical+'#'+id]);
      }catch(error){independentFailures.push(`${id} print citation list: ${error.stack||error}`);}
     }
     try{
      await page.evaluate(()=>{window.print=()=>{};});
      await page.getByRole('button',{name:'Print / Save PDF',exact:true}).click();
      await page.pdf({path:pdf,format:'Letter',tagged:true,printBackground:true});
     }catch(error){independentFailures.push(`catalog PDF generation: ${error.stack||error}`);}
     if(existsSync(pdf)){
      try{execFileSync('python3',[join(here,'project-cards-pdf.py'),path,title,pdf],{stdio:'inherit'});}
      catch(error){independentFailures.push(`catalog PDF content/citation audit: ${error.stack||error}`);}
      if(phoenix){
       try{
        const sections=readFundingPdfSections(pdf,spec.order);
        for(const [id,phrases,evidenceId] of phoenixYearCards){
         const section=sections[id];
         const compact=text=>text.normalize('NFKC').replace(/[\s\u00ad\u200b]/gu,'');
         for(const phrase of phrases){
          if(!compact(section.text).includes(compact(phrase)))
           independentFailures.push(`${id} PDF qualification missing from printed record: ${phrase}`);
         }
         const citation=new URL('phoenix/records.html#'+evidenceId,publicOrigin).href;
         if(!section.links.includes(citation))
          independentFailures.push(`${id} PDF citation missing from printed record: ${citation}`);
        }
       }catch(error){independentFailures.push(`Phoenix catalog PDF funding record boundaries: ${error.stack||error}`);}
      }
     }else independentFailures.push(`catalog PDF output missing: ${pdf}`);
    }
    if(errors.length)independentFailures.push('Browser errors: '+errors.join('; '));
    assert.deepEqual(independentFailures,[],`${path} at ${width}px independent card, search, keyboard and print checks`);
    results.push({path,width,passed:true,cards:Object.keys(spec.cards).length});
   }catch(e){results.push({path,width,passed:false,error:e.stack});}
   finally{await context.close();writeFileSync(join(output,'reader-results.json'),JSON.stringify(results,null,2));}
  }
 }
}finally{await browser.close();server.kill();}
const failures=results.filter(r=>!r.passed);
assert.deepEqual(failures,[]);
console.log('Both catalogs passed at both widths, including both full catalog PDFs.');
