import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {decemberIndexIds} from './fixtures/_phoenix-december-index.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const base = process.env.PHOENIX_FILTER_TEST_BASE_URL || 'http://127.0.0.1:8769';
const output = process.env.PHOENIX_FILTER_TEST_OUTPUT || '/tmp/hap-phoenix-filters';
mkdirSync(output, {recursive:true});
const server = process.env.PHOENIX_FILTER_TEST_BASE_URL ? null : spawn('python3', ['-m','http.server','8769','--bind','127.0.0.1'], {cwd:root, stdio:'ignore'});
const approvedLists=JSON.parse(readFileSync(new URL('./fixtures/_nov19-approved-lists.json',import.meta.url)));
const batchA=JSON.parse(readFileSync(new URL('./fixtures/phoenix-batch-a-nov20.json',import.meta.url)));
const insertAfter=(values,after,additions)=>{
  const result=[...values];
  const position=result.indexOf(after);
  assert(position>=0,'Independent source insertion anchor survives');
  result.splice(position+1,0,...additions);
  return result;
};
const insertBatchASources=(ids)=>{
  const at=ids.indexOf(batchA.sourceInsertionAfter);
  assert(at>=0,'Independent Phoenix source insertion anchor survives');
  return [...ids.slice(0,at+1),...batchA.addedSourceIds,...ids.slice(at+1)];
};
const insertReviewedSources=(ids)=>{
  const at=ids.indexOf('source-PHX-N19-07-01');
  assert(at>=0,'October Master Lease source remains an independent anchor');
  const result = [...ids.slice(0,at),'source-PHX-N24-LEASE',...ids.slice(at)];
  const moreland = result.indexOf('source-PHX-EXT-PROJECT-003');
  assert(moreland >= 0, 'Moreland Phase I source insertion anchor survives');
  result.splice(moreland, 0, 'source-PHX-EXT-PROJECT-005');
  const hamc = result.indexOf('source-PHX-HAMC-002');
  assert(hamc >= 0, 'Earlier HAMC schedule remains an independent anchor');
  result.splice(hamc + 1, 0, 'source-PHX-HAMC-003');
  return result;
};
const batchAAll=[...batchA.addedRecordIds,...insertBatchASources(approvedLists.phoenixAll.expectedIds)];
assert.deepEqual(batchAAll,batchA.phoenixRecordFingerprints[0].map(r=>r.id),'Batch A fingerprints preserve the independently composed Phoenix record order');
const reconciliationRecordIds=Array.from({length:13}, (_,i)=>`PHX-WEB-${String(39+i).padStart(3,'0')}`);
const priorIds={
  all:insertReviewedSources(insertAfter(insertAfter([...batchA.addedRecordIds,...reconciliationRecordIds,...insertBatchASources(approvedLists.phoenixAll.expectedIds)], 'source-PHX-TEMPE-004', ['source-PHX-AZ-003']), 'source-MC-PLAN-001', ['source-PHX-EXT-PROJECT-116','source-PHX-EXT-PROJECT-117','source-PHX-ON-PROJECT-102','source-PHX-ON-PROJECT-103','source-PHX-ON-US-001'])),
  funding:[...reconciliationRecordIds,...approvedLists.phoenixFunding.expectedIds],
  source:insertReviewedSources(insertAfter(insertAfter(insertBatchASources(approvedLists.phoenixSources.expectedIds), 'source-PHX-TEMPE-004', ['source-PHX-AZ-003']), 'source-MC-PLAN-001', ['source-PHX-EXT-PROJECT-116','source-PHX-EXT-PROJECT-117','source-PHX-ON-PROJECT-102','source-PHX-ON-PROJECT-103','source-PHX-ON-US-001'])),
  question:approvedLists.phoenixQuestions.expectedIds,
};
const approvedIds = {
  ...priorIds,
  all: decemberIndexIds(priorIds.all, 'all'),
  source: decemberIndexIds(priorIds.source, 'source'),
};
const views = [['all','All entries'], ['funding','Funding'], ['source','Sources'], ['question','Questions']].map(([view,name])=>[view,name,approvedIds[view].length]);
for(const [view,ids] of Object.entries(approvedIds))assert.equal(new Set(ids).size,ids.length,view+' independent IDs are unique');
const facets = {'source-agency':'sourceAgency','source-program':'sourcePrograms','source-format':'sourceFormat','source-year':'sourceYears'};
const results = [];
let browser;
try {
  for(let i=0;i<40;i++) {
    try {assert((await fetch(base+'/phoenix/records.html')).ok);break;}
    catch(error) {if(i===39)throw error;await new Promise(resolve=>setTimeout(resolve,100));}
  }
  const executablePath = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  browser = await chromium.launch({headless:true, ...(executablePath ? {executablePath} : {})});
  for(const width of [320,390,768,1280]) {
    const page = await browser.newPage({viewport:{width,height:1000}, ...(width<600 ? {isMobile:true,hasTouch:true} : {})});
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>route.request().url().startsWith(base+'/') ? route.continue() : route.abort());
    await page.goto(base+'/phoenix/records.html');
    const cards = await page.locator('.record-card').evaluateAll(nodes=>nodes.map(n=>({id:n.id,...n.dataset})));
    const query = page.getByRole('searchbox');
    const clear = page.getByRole('button',{name:'Clear filters',exact:true});
    let sharedLayout;
    const selectView = async name => {await clear.click();await page.getByRole('button',{name,exact:true}).click();};
    async function check(expected,total,label) {
      const state = await page.evaluate(()=>({
        ids:[...document.querySelectorAll('.record-card:not([hidden])')].map(n=>n.id),
        count:document.querySelector('#record-count').textContent,
        empty:!document.querySelector('#record-empty').hidden,
        page:document.querySelector('#records-page').textContent,
        overflow:document.documentElement.scrollWidth>innerWidth+1
      }));
      assert.deepEqual(state.ids,expected.slice(0,6).map(c=>c.id),label);
      assert(state.count.startsWith(`${expected.length} of ${total} `),label+' total');
      assert.equal(state.empty,expected.length===0,label+' no-results feedback');
      assert.match(state.page,/^Page 1 of /,label+' resets pagination');
      assert(!state.overflow,label+' fits viewport');
      results.push({width,label,matches:expected.length,passed:true});
    }
    for(const [view,name,total] of views) {
      await selectView(name);
      const expected = cards.filter(c=>view==='all'||c.group===view);
      assert.deepEqual(expected.map(c=>c.id),approvedIds[view],name+' exact independent membership and order');
      await check(expected,total,name+' initial');
      assert(await query.isVisible());
      assert.equal(await page.locator('#record-filters .filter-chips').count(),0);
      const fields = view==='source' ? Object.keys(facets) : ['record-topic','record-kind'];
      for(const id of fields) assert(await page.locator('#'+id).isVisible(),name+' '+id+' is available');
      const layout = await page.locator('#record-filters').evaluate(form=>{
        const origin=form.getBoundingClientRect();
        const rect=node=>{const r=node.getBoundingClientRect();return {x:r.x-origin.x,y:r.y-origin.y,width:r.width,height:r.height};};
        const legend=[...form.querySelectorAll('fieldset')].find(n=>!n.hidden).querySelector('legend');
        const style=getComputedStyle(legend);
        return {search:rect(form.querySelector('input')),clear:rect(form.querySelector('button[type="reset"]')),legend:{font:style.font,padding:style.padding},controlHeights:[...form.querySelectorAll('input,select,button')].filter(n=>n.getClientRects().length).map(n=>n.getBoundingClientRect().height)};
      });
      assert(layout.controlHeights.every(n=>n===48),name+' common 48px controls');
      delete layout.controlHeights;
      if(sharedLayout)assert.deepEqual(layout,sharedLayout,name+' shared search row and filter-label styling');
      else sharedLayout=layout;
      const ax = await page.locator('#record-filters').ariaSnapshot();
      assert.match(ax,/searchbox "Search the evidence"/);
      assert.match(ax,/group "Filters"/);
      writeFileSync(`${output}/ax-${width}-${view}.txt`,ax);
      // Complete pagination retains every original record, in the same order.
      const paged = [];
      do {
        paged.push(...await page.locator('.record-card:visible').evaluateAll(nodes=>nodes.map(n=>n.id)));
        if(await page.locator('#records-next').isDisabled())break;
        await page.locator('#records-next').click();
      } while(true);
      assert.deepEqual(paged,expected.map(c=>c.id),name+' complete pagination');
      await query.fill('no-match-phoenix-filters-739180');
      await check([],total,name+' unmatched search');
      await query.fill('');
      await check(expected,total,name+' clearing search');
      const example = expected.find(c=>c.id.startsWith('source-')) || expected[0];
      await query.fill(example.id);
      await check(expected.filter(c=>c.id===example.id),total,name+' identifier search');
      await query.fill('');
      // Exercise every option, including zero-result options, through visible controls.
      for(const id of fields) {
        const values = await page.locator('#'+id+' option').evaluateAll(nodes=>nodes.map(n=>n.value));
        for(const value of values) {
          await page.locator('#'+id).selectOption(value);
          const key = facets[id] || (id==='record-topic' ? 'topic' : 'kind');
          const filtered = expected.filter(c=>!value||(c[key]||'').split(' ').includes(value));
          await check(filtered,total,name+' '+id+'='+value);
          if(view==='source') {
            const counts = await page.locator('#source-filters select').evaluateAll(nodes=>nodes.map(n=>({id:n.id,options:[...n.options].map(o=>({value:o.value,text:o.textContent}))})));
            for(const f of counts) for(const option of f.options) {
              const n=expected.filter(c=>(f.id===id||!value||(c[key]||'').split(' ').includes(value))&&(!option.value||(c[facets[f.id]]||'').split(' ').includes(option.value))).length;
              assert(option.text.endsWith(`(${n})`),name+' dynamic facet count '+id+' / '+f.id+'='+option.value);
            }
          }
        }
        await page.locator('#'+id).selectOption('');
      }
      // Keyboard traversal reaches the shared search/reset row and every relevant select.
      await query.focus();
      await query.press('Tab');
      assert(await clear.evaluate(n=>n===document.activeElement));
      for(const id of fields) {
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(()=>document.activeElement.id),id,name+' keyboard '+id);
        assert.match(await page.locator('#'+id).evaluate(n=>getComputedStyle(n).outlineStyle),/solid/);
      }
      if(view==='source') {
        await page.keyboard.press('Tab');
        assert(await page.locator('.record-filter-notes summary').evaluate(n=>n===document.activeElement));
        await page.keyboard.press('Enter');
        assert(await page.locator('.source-filter-help').isVisible());
        await page.keyboard.press('Enter');
        assert(await page.locator('.source-filter-help').isHidden());
      }
      await clear.click();
      assert.equal(await query.inputValue(),'');
      assert.equal(await page.locator('.record-views [aria-pressed="true"]').getAttribute('data-view'),'all');
      for(const id of ['record-topic','record-kind',...Object.keys(facets)])assert.equal(await page.locator('#'+id).inputValue(),'');
      await page.getByRole('button',{name,exact:true}).click();
      if(width===390||width===1280) {
        await page.locator('.records-workspace').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));
        const box = await page.locator('.records-workspace').boundingBox();
        const bottom = await page.locator('#record-count').boundingBox();
        await page.screenshot({path:`${output}/${width}-${view}.png`,clip:{x:box.x,y:box.y,width:box.width,height:bottom.y+bottom.height-box.y+16}});
      }
    }
    // All four source facets combine with text, then clearing resets every value.
    await selectView('Sources');
    for(const [id,value] of [['source-agency','hud'],['source-program','home'],['source-format','dataset-metadata'],['source-year','2026']])await page.locator('#'+id).selectOption(value);
    await check(cards.filter(c=>c.id==='source-PHX-EXT-PROJECT-203'),approvedIds.source.length,'combined source facets');
    await query.fill('PHX-EXT-PROJECT-203');
    await check(cards.filter(c=>c.id==='source-PHX-EXT-PROJECT-203'),approvedIds.source.length,'combined source facets + query');
    await query.fill('no-match-phoenix-filters-739180');
    await check([],approvedIds.source.length,'combined source facets no matches');
    await clear.click();
    await check(cards,approvedIds.all.length,'clear combined source facets');
    // Switching category keeps the query, clears contextual filters and resets page 1.
    await query.fill('Moreland');
    for(const [,name] of views) {
      await page.getByRole('button',{name,exact:true}).click();
      assert.equal(await query.inputValue(),'Moreland');
      assert.match(await page.locator('#records-page').textContent(),/^Page 1 of /);
      for(const id of ['record-topic','record-kind',...Object.keys(facets)])assert.equal(await page.locator('#'+id).inputValue(),'');
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
  writeFileSync(`${output}/results.json`,JSON.stringify({passed:true,widths:[320,390,768,1280],results},null,2));
  console.log(`PASS unified Phoenix filters: ${results.length} state checks; every filter option and dynamic source count, all 4 tabs at 320/390/768/1280px, search/clear, complete pagination, keyboard order and accessibility names. Screenshots: ${output}`);
} finally {
  await browser?.close();server?.kill();
}
