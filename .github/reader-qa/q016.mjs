// Standalone Q-016 assertions: no unpublished release-test dependency.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,realpathSync} from 'node:fs';
import {resolve,join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const here=fileURLToPath(new URL('./',import.meta.url));
const args=process.argv.slice(2), staticOnly=args.includes('--static');
const option=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const root=realpathSync(option('--content-root',join(here,'../..')));
const fixture=JSON.parse(readFileSync(join(here,'expectations-q016.json')));
const norm=s=>s.replace(/\s+/g,' ').trim();
const sha=b=>createHash('sha256').update(b).digest('hex');
const python=process.env.PYTHON||'python3';
const load=(name,key,dir=root)=>{const sandbox={window:{}};vm.runInNewContext(readFileSync(join(dir,name),'utf8'),sandbox);return JSON.parse(JSON.stringify(sandbox.window[key]));};
function assertData(dir){
 const search=load('assets/search-index.js','HAP_SEARCH_INDEX',dir);
 assert.equal(search.records.length,fixture.search_count);
 for(const r of fixture.search_records)assert.deepEqual(search.records.find(x=>x.url===r.url),r);
 const category=load('assets/category-search-data.js','HAP_CATEGORY_SEARCH_DATA',dir);
 assert.equal(category.records.length,fixture.category_count);
 assert.deepEqual(category.records.find(x=>x.key===fixture.category_record.key),fixture.category_record);
 const sources=load('assets/search-source-urls.js','HAP_SEARCH_SOURCES',dir);
 assert.equal(fixture.context_changes.length,8);
 for(const c of fixture.context_changes){assert.equal(typeof c.url,'string');assert(Array.isArray(c.after));assert.deepEqual(sources[c.url],c.after,'Exact context bucket '+c.url);}
}
for(const [name,digest] of Object.entries(fixture.content_sha256))assert.equal(sha(readFileSync(join(root,name))),digest,name);
const parsed=JSON.parse(execFileSync(python,['-c',`
import json,sys
from pathlib import Path
from lxml import html
root=Path(sys.argv[1]);sys.path.insert(0,str(root/'scripts'))
from site_inspection_preservation import verify_release
verify_release(root)
out=[]
for name in ['evidence.html','questions-records.html']:
 e=html.fromstring((root/name).read_bytes()).xpath('//*[@id="q-016"]')
 assert len(e)==1
 e=e[0];out.append({'file':name,'text':' '.join(' '.join(e.itertext()).split()),'hrefs':e.xpath('.//a/@href'),'paragraphs':[' '.join(' '.join(p.itertext()).split()) for p in e.xpath('.//p')]})
print(json.dumps(out))`,root],{encoding:'utf8',maxBuffer:4*1024*1024}));
assert.deepEqual(parsed,fixture.blocks);
for(const b of parsed)for(const url of fixture.primary_urls)assert(b.hrefs.includes(url),'Exact primary citation '+b.file);
assertData(root);
if(staticOnly){console.log('PASS STATIC: two exact Q016 blocks, three primary links, two broader-search records, one curated record, eight context buckets and exact preservation scope. Browser/production/PDF checks NOT RUN.');process.exit(0);}
const built=realpathSync(option('--built-root',''));
assert(built!==root&&!built.startsWith(root+'/'),'Use the one complete production build outside the checkout');
assertData(built);
const output=resolve(option('--output',join(process.env.RUNNER_TEMP||'/tmp','hap-q016-qa')));
assert(!output.startsWith(root+'/'));mkdirSync(output,{recursive:true});
const require=createRequire(join(root,'package.json'));const {chromium}=require('playwright');
const server=createServer((request,response)=>{
 try{const path=resolve(built,'.'+decodeURIComponent(new URL(request.url,'http://local').pathname));
  assert(relative(built,path)!=='..'&&!relative(built,path).startsWith('../'));
  const types={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml'};
  response.setHeader('Content-Type',types[path.split('.').at(-1)]||'application/octet-stream');response.end(readFileSync(path));
 }catch{response.writeHead(404);response.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
let browser;const receipts=[];
try{
 browser=await chromium.launch({headless:true});
 for(const width of [390,1280])for(const js of [false,true]){
  const context=await browser.newContext({viewport:{width,height:900},javaScriptEnabled:js,timezoneId:'America/Phoenix'});
  await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const b of fixture.blocks){
   const response=await page.goto(base+'/'+b.file+'#q-016');assert(response.ok());
   const block=page.locator('#q-016');assert(await block.isVisible());
   assert.equal(norm(await block.evaluate(e => {
    const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),parts=[];
    while(walker.nextNode())parts.push(walker.currentNode.nodeValue);
    return parts.join(' ');
   })),b.text);
   assert.deepEqual(await block.locator('a').evaluateAll(a=>a.map(x=>x.getAttribute('href'))),b.hrefs);
   assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),'No sideways overflow');
   const link=block.locator('a').first();await link.focus();assert(await link.evaluate(n=>n===document.activeElement));
   await page.screenshot({path:join(output,b.file+'-'+width+'-'+js+'.png')});
   if(width===1280&&js){
    const path=join(output,b.file+'-production.pdf');await page.pdf({path,format:'Letter',tagged:true,printBackground:true});
    const audit=JSON.parse(execFileSync(python,[join(root,'scripts/read-test-pdf.py'),'audit',path],{encoding:'utf8',maxBuffer:24*1024*1024}));
    const text=norm(audit.pages.map(p=>p.text).join(' '));
    for(const p of b.paragraphs)assert(text.includes(p),'Complete Q016 paragraph in actual PDF');
    const links=audit.pages.flatMap(p=>p.links.map(l=>l.uri).filter(Boolean));
    for(const url of fixture.primary_urls)assert(links.includes(url),'Clickable primary PDF citation');
    for(const p of audit.pages)for(const w of p.words)assert(w[0]>=-1&&w[1]>=-1&&w[2]<=p.width+1&&w[3]<=p.height+1,'PDF text inside page');
    execFileSync(python,['-c',`import pymupdf,sys\nd=pymupdf.open(sys.argv[1])\nfor i,p in enumerate(d):\n if 'Resolution 24214' in p.get_text():p.get_pixmap(matrix=pymupdf.Matrix(1,1)).save(sys.argv[2]+'-'+str(i+1)+'.png')`,path,path]);
    writeFileSync(path+'.audit.json',JSON.stringify(audit,null,2));
   }
   receipts.push({file:b.file,width,javaScript:js,status:'PASS'});
  }
  assert.deepEqual(errors,[]);await context.close();
 }
 const context=await browser.newContext({viewport:{width:1280,height:900}});
 await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 const page=await context.newPage();await page.goto(base+'/search-all.html');await page.locator('#site-query').fill('24214');await page.locator('#site-query').press('Enter');
 for(const record of fixture.search_records){const result=page.locator('#search-results article').filter({has:page.locator('a[href="'+record.url+'"]')});assert.equal(await result.count(),1);assert((await result.textContent()).includes('effective immediately'));}
 await page.goto(base+'/search.html');await page.locator('[data-category="questions"]').click();await page.locator('#query').fill('Q-016');await page.locator('#query').press('Enter');
 const result=page.locator('[data-record-key="'+fixture.category_record.key+'"]');assert.equal(await result.count(),1);assert((await result.textContent()).includes('effective immediately'));
 await context.close();writeFileSync(join(output,'receipt.json'),JSON.stringify({status:'PASS',content:fixture.content,builtRoot:built,receipts,search:'PASS',pdf:'Actual Chromium PDF text, annotations and geometry checked; rendered pages saved for review'},null,2));
 console.log('PASS Q016 on one production build: both anchors, desktop/mobile, JS on/off, focused search, actual PDFs with citations. Rendered-page review artifacts saved.');
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
