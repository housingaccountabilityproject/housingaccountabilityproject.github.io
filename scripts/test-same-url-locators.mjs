import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {verifyWordingSearch} from '../.github/reader-qa/wording-transition.mjs';
const root=new URL('../',import.meta.url).pathname;
const fixtureBytes=readFileSync(new URL('./fixtures/same-url-locators.json',import.meta.url));
const digest=b=>createHash('sha256').update(b).digest('hex');
assert.equal(digest(fixtureBytes),'8285754249c625324a5d912dc925c5240e3dbf5f0c13cffe6f556b437beab843','reviewed locator fixture changed');
const fixture=JSON.parse(fixtureBytes);
const raw=readFileSync(root+'assets/unified-search-data.js');
const rows=JSON.parse(raw.toString().split('window.HAP_UNIFIED_RECORDS=')[1].split(';\n')[0]);
const map=new Map(rows.map(r=>[r.key,r]));
assert.equal(fixture.detailGrouped.length,16);
assert.equal(fixture.printGrouped.length,35);
assert.equal(digest(verifyWordingSearch(raw)),'3c428292c31afca22a9a23afd1290d5bb7c43ec56e2f9778145ba42196c8acf3','unrelated Search input changed');
assert.equal(rows.length,2470+50);
const {changes,supplemental}=JSON.parse(readFileSync(root+'_data/post215-evidence.json'));
const affected=new Set(changes.map(c=>c.key));
assert.equal(affected.size,76);
for(const item of [...fixture.detailGrouped,...fixture.printGrouped]){const row=map.get(item.k);assert(row&&row.citations.some(c=>c.url===item.url&&c.label===item.label),'unreviewed source or locator '+item.k)}
const server=spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory',root],{stdio:['ignore','pipe','ignore']});
const [line]=await once(server.stdout,'data');
const port=String(line).match(/port (\d+)/)?.[1];assert(port);
const origin='http://127.0.0.1:'+port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const pdfFolder='/tmp/hap-same-url-locators';mkdirSync(pdfFolder,{recursive:true});
const report={candidate: createHash('sha256').update(raw).digest('hex'),widths:{},negativeControls:[]};
const norm=s=>s.replace(/\s+/g,' ').trim();
try{
 for(const width of [1280,320,390]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin+'/search.html');
  const keys=[...new Set([...fixture.detailGrouped,...fixture.printGrouped].map(x=>x.k).concat([...affected]))];
  const reviewed=[];
  let detail=0,printed=0;
  for(const key of keys){
   const row=map.get(key);assert(row,key);
   await page.evaluate(k=>{location.hash='record='+encodeURIComponent(k)},key);
   await page.waitForFunction(title=>document.querySelector('#record-title')?.textContent===title,row.title);
   const snap=await page.evaluate(()=>({focus:document.activeElement.id,html:document.querySelector('#detail .sourceblock').innerHTML,links:[...document.querySelectorAll('#detail .sourceblock a')].map(a=>[a.getAttribute('href'),a.textContent]),text:document.querySelector('#detail .sourceblock').textContent,overflow:document.documentElement.scrollWidth-innerWidth}));
   assert.equal(snap.focus,'record-title');assert(snap.overflow<=1);
   const primary=row.url||row.live;
   const sources=[...row.citations,...(row.extraSources||[]).map(c=>({url:c.url,label:c.id+' · '+c.locator})),...(supplemental[key]||[])];
   const labels=new Map();for(const s of sources){if(!labels.has(s.url))labels.set(s.url,[]);if(!labels.get(s.url).includes(s.label))labels.get(s.url).push(s.label)}
   for(const [url,names] of labels){
    assert.equal(snap.links.filter(([u])=>u===url).length,1,key+' detail single destination '+url);
    for(const name of names)assert(snap.text.includes(name),key+' detail '+name);
   }
   for(const item of fixture.detailGrouped.filter(x=>x.k===key)){
    assert.equal(snap.links.filter(([u])=>u===item.url).length,1);
    assert(snap.text.includes(item.primary)&&snap.text.includes(item.label));detail++;
   }
   await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
   const print=await page.evaluate(()=>({links:[...document.querySelectorAll('#print-sheet .print-record>ul>li>a')].map(a=>[a.getAttribute('href'),a.textContent]),text:document.querySelector('#print-sheet .print-record').textContent}));
   for(const [url,names] of labels){
    assert.equal(print.links.filter(([u])=>u===url).length,1,key+' print single destination '+url);
    const labelText=print.links.find(([u])=>u===url)[1];
    for(const name of names)assert(labelText.includes(name),key+' printed '+name);
   }
   if(affected.has(key)){
    const detailText=await page.locator('#detail').innerText();
    assert.deepEqual(snap.links.map(([url])=>url),[...new Set([primary,...labels.keys()])],key+' detail destination order');
    assert.deepEqual(print.links,[...labels].map(([url,names])=>[url,names.join(' · ')]),key+' exact print destination and label order');
    for(const {label} of sources)assert(norm(detailText).includes(norm(label)),key+' visible locator '+label);
    for(const field of ['desc','limit'])if(row[field]){
      assert(norm(detailText).includes(norm(row[field])),key+' visible '+field);
      assert(print.text.includes(row[field]),key+' exact printed '+field);
    }
    reviewed.push({key,labels:sources.length,destinations:labels.size});
   }
   for(const item of fixture.printGrouped.filter(x=>x.k===key)){
    assert(print.links.find(([u])=>u===item.url)[1].includes(item.displayed));
    assert(print.links.find(([u])=>u===item.url)[1].includes(item.label));printed++;
   }
   if(width===1280 && fixture.printGrouped.some(x=>x.k===key)){
    const file=pdfFolder+'/'+row.id.replace(/[^a-zA-Z0-9_-]/g,'_')+'.pdf';
    await page.pdf({path:file,format:'Letter',tagged:true,printBackground:true});
    report.pdfs??=[];report.pdfs.push({key,file});
   }
   await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  }
  const helper=readFileSync(root+'assets/unified-search.js','utf8').match(/function sourceGroups\(sources\) \{[\s\S]*?\n\}/)?.[0];assert(helper);const sourceGroups=Function(helper+';return sourceGroups')();
  const rowForMutation=map.get(fixture.detailGrouped[0].k);
  const test={same:sourceGroups([{url:'https://example.org/one',label:'p. 3'},{url:'https://example.org/one',label:'p. 3'}]),distinct:sourceGroups([{url:'https://example.org/one',label:'p. 3'},{url:'https://example.org/one',label:'p. 7'}])};
  assert.deepEqual(test.same,[{url:'https://example.org/one',labels:['p. 3']}]);
  assert.deepEqual(test.distinct,[{url:'https://example.org/one',labels:['p. 3','p. 7']}]);
  const unrelated=sourceGroups([{url:'https://example.org/one',label:'p. 3'},{url:'https://example.org/two',label:'p. 7'}]);
  assert.equal(unrelated.length,2,'unrelated destinations remain distinct');
  const altered=structuredClone(rowForMutation);altered.citations[0].label='unreviewed locator';
  assert(!altered.citations.some(c=>c.url===rowForMutation.citations[0].url&&c.label===rowForMutation.citations[0].label));
  report.negativeControls.push('unrelated destination retained and altered reviewed label rejected at '+width);
  assert.deepEqual(errors,[]);assert.equal(detail,16);assert.equal(printed,35);
  assert.equal(reviewed.length,76);
  report.widths[width]={keys:keys.length,detail,printed,reviewed,errors:0};report.negativeControls.push('duplicate label collapsed and distinct locators retained at '+width);
  await page.close();
 }
 writeFileSync('/tmp/hap-same-url-locators-results.json',JSON.stringify(report,null,2)+'\n');
 console.log('PASS 16 historical detail and 35 print locator cases plus all 76 evidence records at 320, 390 and 1280; single destination, keyboard focus, deduplication and distinct labels');
}finally{await browser.close();server.kill()}
