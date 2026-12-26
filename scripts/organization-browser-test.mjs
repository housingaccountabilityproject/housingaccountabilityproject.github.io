import {openNavigation} from './browser-navigation.mjs';
import {chromium} from 'playwright';
import {localPageUrl,routeLocalRequest} from './browser-test-url.mjs';
import {mkdir,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
// The archive redirect test checks all six retired addresses. Start the
// first-Tab test at the top of the canonical archive, not at its fragment.
const pages=(await readdir('.')).filter(p=>p.endsWith('.html')&&!p.startsWith('google')
 && !/^research-updates-archive(?:-[2-6])?\.html$/.test(p)).concat('reports/tucson-housing-funding-outcomes-2026.html','tucson/index.html','phoenix/index.html','phoenix/capital-fund.html','phoenix/projects/25th-at-bell.html');
const url=localPageUrl;
await mkdir('organization-qa-screenshots',{recursive:true});
execFileSync('python',['scripts/build-review-preview.py'],{stdio:'inherit'});
try{
for(const {width,zoom} of [{width:320,zoom:1},{width:390,zoom:1},{width:1280,zoom:1},{width:1280,zoom:2}]){
 const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route(/^https?:/,routeLocalRequest);
 for(const file of pages){
  await page.goto(url(file));
  if(zoom!==1)await page.evaluate(z=>document.body.style.zoom=String(z),zoom);
  assert.equal(await page.locator('main h1').count(),1,`${file}: title inside main`);
  assert(!(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)),`${file}: overflow ${width}/${zoom}`);
  if (file === '404.html') {
    const recovery = page.getByRole('navigation', {name: 'Housing help and research'});
    const paths = ['/housing-help.html', '/phoenix/housing-help.html', '/library.html', '/search.html'];
    const links = recovery.getByRole('link');
    assert.equal(await links.count(), paths.length);
    for (const [index, href] of paths.entries()) {
      await page.keyboard.press('Tab');
      const link = links.nth(index);
      assert.equal(await link.getAttribute('href'), href);
      assert(await link.evaluate(el => {
        const style = getComputedStyle(el);
        return el === document.activeElement && el.matches(':focus-visible') &&
          style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 3;
      }), `Visible keyboard focus on ${href}`);
    }
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.locator(':focus').getAttribute('href'), paths.at(-2));
  } else {
    await page.keyboard.press('Tab');assert(await page.locator('a.skip').evaluate(el=>document.activeElement===el),`${file}: first tab skip link`);
    await page.keyboard.press('Enter');assert(await page.locator('main').evaluate(el=>document.activeElement===el),`${file}: skip moves focus to main`);
  }
  for(const region of await page.locator('.table-wrap,.table-scroll').all()){
   // Journal articles now open individually. Visit the table's original article
   // before retaining every existing disclosure, focus and scrolling assertion.
   if(file==='research-updates.html'){
    const target=await region.evaluate(el=>{
     const content=el.closest('.updates-content');if(!content)return null;
     const article=el.closest('article[id]');if(article)return article.id;
     let parent=el;while(parent.parentElement!==content)parent=parent.parentElement;
     return parent.id;
    });
    assert(target,'Journal table retains a destination');
    await page.evaluate(id=>{location.hash=id;},target);
   }
   assert.equal(await region.getAttribute('tabindex'),'0');assert.equal(await region.getAttribute('role'),'region');assert(await region.getAttribute('aria-label'));
   // Historical tables can be inside a collapsed disclosure. Open it by keyboard first.
   for(const disclosure of await region.locator('xpath=ancestor::details').all()){
    if(await disclosure.getAttribute('open')===null){await disclosure.locator(':scope > summary').focus();await page.keyboard.press('Enter');assert.notEqual(await disclosure.getAttribute('open'),null);}
   }
   assert(await region.isVisible(),`${file}: table region visible after opening disclosure`);
   const before=await region.evaluate(el=>({overflow:el.scrollWidth>el.clientWidth+2,x:el.scrollLeft}));
   if(before.overflow){await region.focus();assert(await region.evaluate(el=>document.activeElement===el));await page.keyboard.press('ArrowRight');await page.waitForTimeout(350);assert(await region.evaluate(el=>el.scrollLeft)>before.x,`${file}: arrow-key table scroll for ${await region.getAttribute('aria-label')}`);}
  }
  await page.screenshot({path:`organization-qa-screenshots/${file.replaceAll('/','-').replace('.html','')}-${width}-zoom-${zoom}.png`,fullPage:false});
 }
 // Register filtering, direct old aliases, repeated links and browser history.
 await page.goto(url('questions-records.html'));
 const aliases={'project-cost-table-2026':'q-018','housing-first-reallocation-2026':'q-019','unnamed-coc-decisions-2026':'q-020'};
 for(const [alias,canonical] of Object.entries(aliases)){
  assert.equal(await page.locator(`#${canonical} #${alias}`).count(),1);
  await page.locator('#catalog-search').fill('no-record-983489');
  assert(await page.locator('#'+canonical).isHidden());
  await page.evaluate(a=>location.hash=a,alias);await page.waitForTimeout(100);
  assert(await page.locator('#'+canonical).isVisible(),`${alias}: reveals canonical entry`);
  assert.equal(await page.locator('#catalog-search').inputValue(),'');
 }
 await page.goBack();assert(page.url().endsWith('#housing-first-reallocation-2026'));assert(await page.locator('#q-019').isVisible());
 await page.goForward();assert(page.url().endsWith('#unnamed-coc-decisions-2026'));assert(await page.locator('#q-020').isVisible());
 // The same hash does not fire hashchange; a repeated in-page link must still reveal it.
 await page.locator('#catalog-search').fill('no-record-983489');
 await page.evaluate(()=>{const a=document.createElement('a');a.href='#unnamed-coc-decisions-2026';a.id='repeat-alias-test';a.textContent='Return to the same question';document.querySelector('.section-links').append(a);});
 await page.locator('#repeat-alias-test').click();await page.waitForTimeout(100);assert(await page.locator('#q-020').isVisible());assert.equal(await page.locator('#catalog-search').inputValue(),'');
 for(const file of ['funding-explorer.html','housing-projects.html','questions-records.html']){
  await page.goto(url(file));const cards=page.locator('[data-catalog-entry]');const n=await cards.count();
  await page.locator('#catalog-filter').selectOption({index:1});await page.locator('#catalog-search').fill('no-record-983489');assert(await page.locator('#catalog-empty').isVisible());
  await page.locator('#catalog-search').fill('');await page.locator('#catalog-filter').selectOption('');assert.equal(await cards.filter({visible:true}).count(),Math.min(6,n));assert.match(await page.locator('#catalog-count').textContent(),new RegExp('^'+n+' of '+n+' '));
  for(const link of await page.locator('.section-links a').all()){const href=await link.getAttribute('href');await link.click();assert(page.url().endsWith(href));}
  await page.screenshot({path:`organization-qa-screenshots/${file.replace('.html','')}-${width}-full.png`,fullPage:true});
 }
 // The three entry journeys and housing-help route remain explicit and usable.
 const overview=url('tucson/index.html');
 for(const destination of ['funding-explorer.html','housing-projects.html','questions-records.html']){
  await page.goto(overview);
  const entry=page.locator(`.mockhero nav a[href$="${destination}"]`);
  await entry.click();
  await page.waitForURL(url(destination));
  assert.equal(page.url(),url(destination));
  await page.locator('#catalog-search').waitFor();
  // Exercise Back in the loaded document without querying a detached Chromium target.
  await Promise.all([
   page.waitForURL(overview),
   page.evaluate(()=>window.history.back()),
  ]);
  assert.equal(page.url(),overview,`Back from ${destination} returns to the Tucson overview`);
  await entry.waitFor();
 }
 await openNavigation(page);
 const help=page.locator('.hap-primary .hap-dropdown').filter({has:page.getByText('Housing Help',{exact:true})});
 await help.locator('summary').click();
 await help.getByRole('link',{name:'Tucson & Pima County housing help',exact:true}).click();assert(page.url().endsWith('/housing-help.html'));
 assert.deepEqual(errors,[]);await page.close();console.log('PASS organization browser',JSON.stringify({width,zoom,pages:pages.length}));
}
// Validate the deliverable itself, not just its source pages.
const preview=await browser.newPage({viewport:{width:1280,height:900}});const previewErrors=[];preview.on('pageerror',e=>previewErrors.push(e.message));await preview.route(/^https?:/,routeLocalRequest);
await preview.goto(url('organization-qa-screenshots/HAP-organization-review.html'));
const embedded=preview.frameLocator('#site-preview');await embedded.locator('h1').waitFor();
await preview.locator('[data-page="questions-records.html"]').click();await embedded.locator('#catalog-search').fill('no-record-983489');assert(await embedded.locator('#catalog-empty').isVisible());await embedded.locator('#catalog-search').fill('');
await preview.locator('[data-page="search.html"]').click();await embedded.getByLabel('Search by keyword, amount, address, or ID',{exact:true}).fill('SRC-100');await embedded.getByRole('button',{name:'Search',exact:true}).click();const source=embedded.locator('#groups article').filter({has:embedded.getByText('Record ID: SRC-100',{exact:true})});
await source.waitFor();assert.equal(await source.count(),1);
await preview.locator('[data-page="tucson/index.html"]').click();await embedded.locator('.mockhero nav a[href$="housing-projects.html"]').click();await embedded.locator('#catalog-search').waitFor();assert((await preview.locator('#current-page').textContent()).includes('housing-projects.html'));
await preview.locator('[data-page="phoenix/index.html"]').click();
const archivedResearch=embedded.locator('.mockgroup');
assert.equal(await embedded.locator('.mockgroup[open]').count(),0);
await embedded.getByRole('button',{name:'Show all research',exact:true}).click();
assert.equal(await embedded.locator('.mockgroup[open]').count(),await archivedResearch.count());
assert(await embedded.locator('#PHX-WEB-009').isVisible());
await embedded.getByRole('button',{name:'Collapse all research',exact:true}).click();
assert(await embedded.locator('#PHX-WEB-009').isHidden());
await preview.locator('[data-width="390"]').click();assert.equal(Math.round((await preview.locator('#site-preview').boundingBox()).width),390);
await preview.screenshot({path:'organization-qa-screenshots/review-artifact-390.png'});assert.deepEqual(previewErrors,[]);await preview.close();console.log('PASS: offline preview navigation, filters, search and mobile-width controls.');
}finally{await browser.close();}
