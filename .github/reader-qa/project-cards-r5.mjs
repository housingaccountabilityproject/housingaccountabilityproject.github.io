import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const here=fileURLToPath(new URL('./',import.meta.url));
const root=realpathSync(join(here,'../..'));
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
  const phoenix=path.startsWith('phoenix/'), sel=phoenix?'[data-connection-entry]':'[data-catalog-entry]';
  const prefix=phoenix?'connections':'catalog', group=phoenix?'#connection-filter':'#catalog-filter';
  const title=phoenix?'Phoenix Projects & phases — search results':'Tucson & Pima County Housing Projects & Outcomes records';
  const canonical=new URL(path,publicOrigin).href;
  for(const width of [390,1280]){
   const context=await browser.newContext({viewport:{width,height:900}});
   try {
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
    await page.goto(origin+'/'+path);
    assert.deepEqual(await page.locator(sel).evaluateAll(ns=>ns.map(n=>n.id)),spec.order);
    const search=page.locator(phoenix?'#connection-query':'#catalog-search');
    const phoenixYearCards=[
     ['project-bell',['2019 and 2020 HOME funds','does not establish the project draw'],'BELL-06'],
     ['project-pueblo',['2021 HOME funds','2022 HOME funds available to the round','project use or split is not established'],'PHX-WEB-043'],
     ['project-garfield-ii',['2021 HOME funds and a forward allocation of 2022 HOME funds as available to the round','2022 federal LIHTC award','Neither proves project HOME use, payment, equity received or spending.'],'PHX-WEB-039'],
     ['project-falcon-park',['FY2022 HOME funds and a forward allocation of FY2023 HOME funds as available to the round','2022 4% LIHTC award','Neither proves project HOME use, payment or spending.'],'PHX-WEB-040'],
     ['project-phoenix-manor',['2023 LIHTC award','not grant spending','$47,056,900'],'PHX-WEB-028'],
     ['project-la-esperanza-terrace',['2021 HOME funds','2022 HOME funds available to the round','actual HOME year or split is not established'],'PHX-WEB-049'],
    ];
    for(const [id,expected] of Object.entries(spec.cards)){
     await page.goto(origin+'/'+path+'#'+id);
     const card=page.locator('#'+id);
     await card.waitFor({state:'visible'});
     assert.equal(await card.count(),1);
     const normalized={...expected,links:expected.links.map(([l,u])=>[l,new URL(u).href])};
     assert.deepEqual(await readCard(card,canonical),normalized,id);
     await search.fill(id);
     const matches=id==='rio-azul-phase-i'?['rio-azul-phase-i','rio-azul-phase-ii']:[id];
     assert.deepEqual(await page.locator(sel+':visible').evaluateAll(ns=>ns.map(n=>n.id)),matches,id+' search');
     await search.fill('');
    }
    if(phoenix){
     for(const [id,phrases,evidenceId] of phoenixYearCards){
      const card=page.locator('#'+id);
      await card.waitFor({state:'visible'});
      assert.equal(await card.locator('details[open]').count(),0,id+' year meaning is visible without opening details');
      const text=await card.innerText();
      for(const phrase of phrases)assert(text.includes(phrase),id+' visible program/year qualification: '+phrase);
      assert(await card.locator('a[href*="records.html#'+evidenceId+'"]').count()>0,id+' links to exact indexed evidence '+evidenceId);
     }
     for(const term of ['Pueblo','Ascent on Broadway']){
      await search.fill(term);
      assert.deepEqual(await page.locator(sel+':visible').evaluateAll(ns=>ns.map(n=>n.id)),['project-pueblo']);
     }
     assert.equal(await page.locator('#city-home-contract-completions a[href="#project-la-esperanza-terrace"]').count(),1);
     await search.fill('');
    }else assert.equal(spec.order[spec.order.indexOf('project-pub-005')+1],'sugar-hill-on-stone');
    for(const [control,slot] of [[group,0],['#city-project-stage',1]]){
     const choose=async value=>{
      if(await page.locator(control).isVisible())await page.locator(control).selectOption(value);
      else await page.locator(control+' + .filter-chips button[data-value="'+value+'"]').press('Enter');
     };
     const options=await page.locator(control+' option').evaluateAll(ns=>ns.map(n=>n.value).filter(Boolean));
     for(const choice of options){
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
     }
     await choose('');
    }
    const focusId=Object.keys(spec.cards).at(-1);
    await page.goto('about:blank');
    await page.goto(origin+'/'+path+'#'+focusId);
    await page.waitForFunction(id=>document.activeElement.id===id,focusId);
    const summary=page.locator('#'+focusId+'>details>summary');
    await summary.waitFor({state:'visible'});
    if(await summary.evaluate(s=>s.parentElement.open))await summary.press('Enter');
    await summary.focus();await summary.press('Enter');
    assert(await summary.evaluate(s=>s===document.activeElement && s.parentElement.open));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'catalog overflow');
    if(width===1280){
     await page.locator('#print-scope').selectOption('all');
     await page.locator('#print-detail').selectOption('full');
     await page.locator('#preview-print').press('Enter');
     const report=page.locator('#search-print-output');await report.waitFor({state:'visible'});
     assert.equal(await report.locator(':scope>h1').innerText(),title);
     assert.deepEqual(await report.locator('[data-print-record-id]').evaluateAll(ns=>ns.map(n=>n.dataset.printRecordId)),spec.order);
     for(const [id,expected] of Object.entries(spec.cards)){
      const record=report.locator('[data-print-record-id="'+id+'"]');
      const links=await record.locator('a').evaluateAll(ns=>ns.map(a=>a.href));
      assert.deepEqual(links,[...expected.links.slice(1).map(([,u])=>new URL(u).href),canonical+'#'+id]);
     }
     await page.evaluate(()=>{window.print=()=>{};});
     await page.getByRole('button',{name:'Print / Save PDF',exact:true}).click();
     const pdf=join(output,phoenix?'maricopa.pdf':'pima.pdf');
     await page.pdf({path:pdf,format:'Letter',tagged:true,printBackground:true});
     execFileSync('python3',[join(here,'project-cards-pdf.py'),path,title,pdf],{stdio:'inherit'});
     if(phoenix){
      const pdfText=execFileSync('pdftotext',[pdf,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');
      for(const [,phrases] of phoenixYearCards)for(const phrase of phrases)
       assert(pdfText.includes(phrase),'Phoenix catalog PDF preserves '+phrase);
     }
    }
    assert.deepEqual(errors,[]);
    results.push({path,width,passed:true,cards:Object.keys(spec.cards).length});
   }catch(e){results.push({path,width,passed:false,error:e.stack});}
   finally{await context.close();writeFileSync(join(output,'reader-results.json'),JSON.stringify(results,null,2));}
  }
 }
}finally{await browser.close();server.kill();}
const failures=results.filter(r=>!r.passed);
assert.deepEqual(failures,[]);
console.log('Both catalogs passed at both widths, including both full catalog PDFs.');
