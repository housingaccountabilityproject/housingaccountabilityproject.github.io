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
const questionIds = Array.from({length:20}, (_, i) => 'q-' + String(i + 1).padStart(3,'0'));
const reportLabels = {
 'evidence.html':'Tucson & Pima County question register',
 'questions-records.html':'Tucson & Pima County Questions & Records Tracker records',
};
const scopeText = 'Full evidence · All matches';
const countText = '20 matching results · complete results for this search';
assert.deepEqual(fixture.blocks.map(block => block.file), Object.keys(reportLabels));
assert.deepEqual(fixture.search_records.map(record => record.url), Object.keys(reportLabels).map(file => file + '#q-016'));
assert.equal(new Set(fixture.primary_urls).size, 3);

// Inspect the identifier's painted text, including overlap from headers and table clipping.
// Reading the rectangle and hit-testing it never moves the viewport or focuses the target.
function arrival() {
 const block = document.getElementById('q-016');
 const label = block.querySelector('th a, :scope > p.meta');
 const range = document.createRange();
 range.selectNodeContents(label);
 range.setEnd(label.firstChild, 'Q-016'.length);
 const r = range.getBoundingClientRect();
 const visible = r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 &&
   r.bottom <= innerHeight && r.right <= innerWidth &&
   label.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
 return {hash:location.hash, label:range.toString(), visible, rect:r.toJSON(), scrollY,
   focus:document.activeElement.id || document.activeElement.tagName,
   targetFocused:document.activeElement === block};
}

async function checkArrival(page, block, js, name, evidence) {
 const response = await page.goto(base + '/' + block.file + '#q-016');
 assert(response.ok());
 const target = page.locator('#q-016');
 assert(await target.isVisible());
 await page.evaluate(() => document.fonts.ready.then(() => true));
 // Allow the site's own fragment handling and smooth scrolling to finish.
 let previous;
 const deadline = Date.now() + 5000;
 do {
  evidence.native = await page.evaluate(arrival);
  if (evidence.native.visible && (!js || evidence.native.targetFocused) &&
      previous?.scrollY === evidence.native.scrollY &&
      previous.rect.x === evidence.native.rect.x && previous.rect.y === evidence.native.rect.y) break;
  previous = evidence.native;
  await new Promise(resolve => setTimeout(resolve, 50));
 } while (Date.now() < deadline);
 assert.equal(evidence.native.hash, '#q-016');
 assert.equal(evidence.native.label, 'Q-016');
 assert(evidence.native.visible, 'Native fragment did not bring the Q-016 identifier into view');
 if (js) assert(evidence.native.targetFocused, 'Native reveal did not focus Q-016');

 assert.equal(norm(await target.evaluate(e => {
  const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),parts=[];
  while(walker.nextNode())parts.push(walker.currentNode.nodeValue);
  return parts.join(' ');
 })),block.text);
 assert.deepEqual(await target.locator('a').evaluateAll(a=>a.map(x=>x.getAttribute('href'))),block.hrefs);
 assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),'No sideways overflow');
 // The viewport capture keeps the native arrival. Do not scroll or focus to frame it.
 const before = await page.evaluate(arrival);
 assert(before.visible);
 await page.screenshot({path:join(output,name + '.png')});
 evidence.capture = await page.evaluate(arrival);
 assert(evidence.capture.visible);
 assert.deepEqual(evidence.capture.rect, before.rect, 'Identifier moved during capture');
 evidence.png = name + '.png';

 // With scripting off the fragment can be a non-focusable row/article. Its next native
 // Tab must reach the first link in the record. An explicit focus cannot repair this check.
 await page.keyboard.press('Tab');
 const firstLink = target.locator('a').first();
 assert(await firstLink.evaluate(n => n === document.activeElement), 'Native Tab missed the first Q-016 link');
 await firstLink.focus();
 assert(await firstLink.evaluate(n => n === document.activeElement));
}

// Derive print typography from the verified paragraph, including the exact URL the
// print stylesheet adds after each link. Only line wrapping may split a printed URL.
const escapeRE = s => s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function paragraphPattern(parts) {
 const escaped = parts.map(part => typeof part === 'string'
  ? escapeRE(part).replace(/\s+/g,' ').replace(/-/g,'-\\s*').replace(/–/g,'–\\s*')
  : ' \\(' + [...part.href].map(escapeRE).join('\\s*') + '\\)');
 return new RegExp(escaped.join('').trim().replace(/ +/g,'\\s+'));
}

function verifyPdfText(audit, label, paragraphs) {
 const text = norm(audit.pages.map(p => p.text).join(' '));
 assert(text.includes('List: ' + label), 'Wrong PDF list');
 assert(text.includes(scopeText) && text.includes(countText), 'Wrong PDF scope or count');
 assert.deepEqual([...text.matchAll(/Record ID: (q-\d{3})\b/g)].map(m=>m[1]), questionIds);
 const record = text.split('Record ID: q-016')[1].split('Record ID: q-017')[0];
 let offset = 0;
 for (const parts of paragraphs) {
  const match = paragraphPattern(parts).exec(record.slice(offset));
  assert(match, 'Complete ordered Q-016 PDF paragraph: ' + parts.filter(p=>typeof p==='string').join('').slice(0,100));
  offset += match.index + match[0].length;
 }
 for(const p of audit.pages)for(const w of p.words)assert(w[0]>=-1&&w[1]>=-1&&w[2]<=p.width+1&&w[3]<=p.height+1,'PDF text inside page');
}

async function checkPrint(page, block, evidence) {
 assert((await page.goto(base + '/' + block.file + '#q-016')).ok());
 const list = page.locator('#print-list');
 if (block.file === 'evidence.html') {
  assert(await list.isVisible());
  await list.selectOption('questions');
  assert.equal(await list.inputValue(),'questions');
 } else {
  assert(await list.isHidden());
  assert.deepEqual(await list.locator('option').evaluateAll(opts=>opts.map(o=>o.value)), ['results']);
  assert.equal(await list.inputValue(),'results');
 }
 await page.locator('#print-scope').selectOption('all');
 await page.locator('#print-detail').selectOption('full');
 await page.locator('#preview-print').click();
 const report = page.locator('#search-print-output');
 assert(await report.isVisible());
 const label = reportLabels[block.file];
 assert.equal(await report.locator(':scope > h1').innerText(), block.file === 'evidence.html'
  ? 'Tucson & Pima County Public Evidence Index' : label);
 const headers = await report.locator(':scope > p').allTextContents();
 for (const required of ['List: ' + label, scopeText, countText]) assert(headers.includes(required),required);
 const ids = await report.locator('[data-print-record-id]').evaluateAll(rows=>rows.map(r=>r.dataset.printRecordId));
 assert.deepEqual(ids, questionIds);
 const record = report.locator('[data-print-record-id="q-016"]');
 assert.equal(await record.count(),1);
 const citations = await record.locator('a').evaluateAll(links=>links.map(a=>a.href));
 assert.deepEqual(citations.filter(url=>fixture.primary_urls.includes(url)), fixture.primary_urls);
 // Verify the preview's paragraphs against the frozen fixture before using their
 // actual inline boundaries for PDF extraction (e.g. </time> followed by a period).
 const preview = await record.locator('p').evaluateAll(nodes=>nodes.map(p=>{
  const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT),parts=[];
  while(walker.nextNode()) {
   const n=walker.currentNode;
   parts.push(n.nodeValue);
   const link=n.parentElement.closest('a');
   if(link && n===link.lastChild) parts.push({href:link.href});
  }
  return parts;
 }));
 const reviewed = preview.filter(parts => {
  const text = norm(parts.filter(p=>typeof p==='string').join(' '));
  return !text.startsWith('Record ID: ') && text!=='Full record in context';
 });
 assert.deepEqual(reviewed.map(parts=>norm(parts.filter(p=>typeof p==='string').join(' '))),block.paragraphs);
 const pdfParagraphs = reviewed.slice();
 if (block.file === 'questions-records.html') {
  // Only the period and updated-date paragraphs inherit .card .meta in print.
  const metadataSlots = [0, 5];
  const sourceText = parts => parts.filter(part => typeof part === 'string').join('');
  assert.deepEqual(await record.locator(':scope > p.meta').allTextContents(),
   metadataSlots.map(index => sourceText(reviewed[index])), 'Tracker metadata paragraphs');
  for (const index of metadataSlots) {
   pdfParagraphs[index] = reviewed[index].map(part => typeof part === 'string'
    ? part.toUpperCase() : {href:part.href.toUpperCase()}); // Printed URL label only.
  }
 }
 evidence.preview = {label, scope:scopeText, ids, primary:fixture.primary_urls};
 await page.getByRole('button',{name:'Print / Save PDF',exact:true}).click();
 const path = join(output,block.file + '-production.pdf');
 await page.pdf({path,format:'Letter',tagged:true,printBackground:true});
 const audit = JSON.parse(execFileSync(python,[join(root,'scripts/read-test-pdf.py'),'audit',path],{encoding:'utf8',maxBuffer:24*1024*1024}));
 writeFileSync(path+'.audit.json',JSON.stringify(audit));
 evidence.pdf = {file:block.file+'-production.pdf', pages:audit.pages.length, sha256:sha(readFileSync(path))};
 verifyPdfText(audit, label, pdfParagraphs);
 // Restrict annotations to the part of each sheet occupied by this record. Keep
 // every sheet containing Q-016 for visual inspection, even if a link is wrong.
 const section = JSON.parse(execFileSync(python,['-c',`
import json,sys,pymupdf
with pymupdf.open(sys.argv[1]) as doc:
 def marker(text):
  hits=[(p.number,r.y0) for p in doc for r in p.search_for('Record ID: '+text)]
  assert len(hits)==1,(text,hits)
  return hits[0]
 start,end=marker('q-016'),marker('q-017')
 pages=[]; links=[]
 for i in range(start[0],end[0]+1):
  p=doc[i]
  low=start[1] if i==start[0] else 0
  high=end[1] if i==end[0] else p.rect.height
  if not any(low <= (w[1]+w[3])/2 < high for w in p.get_text('words')): continue
  pages.append(i+1)
  p.get_pixmap(matrix=pymupdf.Matrix(1,1)).save(sys.argv[1]+'-'+str(i+1)+'.png')
  for a in p.get_links():
   r=a['from']
   if low <= (r.y0+r.y1)/2 < high and a.get('uri'):
    assert p.rect.contains(r) and not r.is_empty,(i+1,r)
    links.append(a['uri'])
 print(json.dumps({'renderedPages':pages,'destinations':links}))
`,path],{encoding:'utf8'}));
 evidence.pdf.section = section;
 assert(section.renderedPages.length > 0);
 for(const url of fixture.primary_urls)assert(section.destinations.includes(url),'Clickable Q-016 citation: ' + url);
}

const cases = [];
for(const width of [390,1280])for(const js of [false,true])for(const block of fixture.blocks) {
 const id = block.file + '-' + width + '-' + js;
 cases.push({id,width,js,run:(page,evidence)=>checkArrival(page,block,js,id,evidence)});
}
for (const block of fixture.blocks)
 cases.push({id:'pdf-' + block.file,run:(page,evidence)=>checkPrint(page,block,evidence)});
for (const record of fixture.search_records) cases.push({id:'broader-' + record.url,run:async page=>{
 assert((await page.goto(base+'/search-all.html')).ok());
 await page.locator('#site-query').fill('24214');
 await page.locator('#site-query').press('Enter');
 const result=page.locator('#search-results article').filter({has:page.locator('a[href="'+record.url+'"]')});
 assert.equal(await result.count(),1);
 assert(await result.isVisible());
 assert((await result.textContent()).includes('effective immediately'));
}});
cases.push({id:'categorized-Q-016',run:async page=>{
 assert((await page.goto(base+'/search.html')).ok());
 await page.locator('[data-category="questions"]').click();
 await page.locator('#query').fill('Q-016');
 await page.locator('#query').press('Enter');
 const result=page.locator('[data-record-key="'+fixture.category_record.key+'"]');
 assert.equal(await result.count(),1);
 assert(await result.isVisible());
 assert((await result.textContent()).includes('effective immediately'));
}});
assert.equal(cases.length,13);
assert.equal(new Set(cases.map(c=>c.id)).size,13);
const receipt = {
 checkout:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
 content:fixture.content, builtRoot:built, status:'NOT RUN',
 cases:cases.map(({id})=>({id,status:'NOT RUN'}))
};
const save = ()=>writeFileSync(join(output,'receipt.json'),JSON.stringify(receipt,null,2));
let browser;
try {
 save();
 if (process.env.GITHUB_SHA) assert.equal(receipt.checkout,process.env.GITHUB_SHA);
 browser = await chromium.launch({headless:true});
 for (const [i,test] of cases.entries()) {
  const result=receipt.cases[i], errors=[];
  let context;
  try {
   context=await browser.newContext({viewport:{width:test.width ?? 1280,height:900},
    javaScriptEnabled:test.js ?? true,timezoneId:'America/Phoenix'});
   await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
   const page=await context.newPage();
   page.on('pageerror',e=>errors.push(e.message));
   await test.run(page,result);
   assert.deepEqual(errors,[]);
   result.status='PASS';
  } catch (error) {
   result.status='FAIL';result.error=error.stack;
  } finally {
   result.pageErrors=errors;
   try { await context?.close(); } catch (error) {
    result.status='FAIL';result.closeError=error.stack;
   }
   save();
   console.log(result.status,result.id,result.error || '');
  }
 }
 assert(receipt.cases.every(c=>c.status==='PASS'),'All 13 Q-016 cases are required; see receipt.json');
 receipt.status='PASS';
} catch(error) {
 receipt.status='FAIL';receipt.error=error.stack;throw error;
} finally {
 save();
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
}
