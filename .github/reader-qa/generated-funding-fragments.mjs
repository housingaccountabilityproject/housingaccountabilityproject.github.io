import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {chromium} from 'playwright';
const [built,output]=process.argv.slice(2);assert(built&&output);mkdirSync(output,{recursive:true});
const targets=JSON.parse(execFileSync('python3',[fileURLToPath(new URL('./generated_funding_fragments.py',import.meta.url))],{encoding:'utf8'}));
assert(targets.length,'At least one generated reference must exercise the browser proof');
const server=spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory',built],{stdio:['ignore','pipe','ignore']});let browser;const results=[];
try{
 const[line]=await once(server.stdout,'data');const origin='http://127.0.0.1:'+String(line).match(/port (\d+)/)[1];
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 for(const width of [1280,320,390]){
  const page=await browser.newPage({viewport:{width,height:900}});await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  for(const t of targets){
   const check=async()=>{
    const anchor=page.locator('[id="'+t.id+'"]');
    // Hash activation renders the canonical record asynchronously. Wait for that
    // semantic state, then retain the strict uniqueness and content assertions.
    await page.waitForURL(origin+'/'+t.path+'#'+t.id);
    await anchor.first().waitFor({state:'visible'});
    assert.equal(await anchor.count(),1);assert(await anchor.isVisible());
    const text=await anchor.innerText();assert(text.includes(t.record.period));
    assert(text.includes(Number(t.record.amount).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})));
    if(t.record.summary)assert(text.includes(t.record.summary));
    const links=await anchor.locator('a[href]').evaluateAll(es=>es.map(e=>e.href));
    for(const url of [t.record.url,...(t.record.also||[]).map(r=>r.url)])assert(links.includes(url),'Canonical record retains source '+url);
    assert(await page.evaluate(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.length===new Set(ids).size;}),'Unique anchors after rendering');
   };
   await page.goto(origin+'/'+t.path+'#'+t.id);await check();
   for(const ref of t.references){
    await page.goto(origin+'/'+ref.source_path);await page.locator('a[href="'+ref.href+'"]').first().press('Enter');await check();
   }
   await page.screenshot({path:join(output,t.id+'-'+width+'.png'),fullPage:true});
   await page.goto(origin+'/'+t.path+'#NOT-A-REAL-FUNDING-RECORD');assert.equal(await page.locator('#NOT-A-REAL-FUNDING-RECORD').count(),0);
   await page.goto(origin+'/phoenix/projects.html#'+t.id);assert.equal(await page.locator('[id="'+t.id+'"]').count(),0,'Unrelated page cannot resolve funding fragment');
   await page.goto(origin+'/'+t.path+'#'+t.id);await check();
   await page.locator('[id="'+t.id+'"]').evaluate(el=>el.after(el.cloneNode(true)));
   assert.notEqual(await page.locator('[id="'+t.id+'"]').count(),1,'A duplicate cannot satisfy the one-anchor assertion');
   results.push({id:t.id,width,direct_navigation:'PASS',source_keyboard_links:t.references.length,unique_IDs:'PASS',amount_period_sources:'PASS',broken_target_rejected:'PASS',unrelated_target_rejected:'PASS',duplicate_anchor_control_rejected:'PASS'});
  }
  await page.close();
 }
 writeFileSync(join(output,'results.json'),JSON.stringify({status:'PASS',cases:results,public_HTML_changed:false},null,2));
}finally{await browser?.close();server.kill();}
