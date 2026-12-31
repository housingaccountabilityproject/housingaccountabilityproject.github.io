const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});for(const width of [390,1280]){
 const p=await b.newPage({viewport:{width,height:850}});await p.goto('http://127.0.0.1:8876/search.html');
 await p.locator('#region').selectOption('Phoenix & Maricopa County');await p.locator('#type').selectOption('Sources');await p.locator('#more-filters summary').click();
    await p.locator('#facet').selectOption('Audits');await p.locator('#program').selectOption('Public Housing Capital Fund');await p.locator('#q').fill('PHX-CITY-027');assert.equal(await p.locator('.card').count(),1);assert((await p.locator('#groups').innerText()).includes('PHX-CITY-027'));
 await p.locator('#facet').selectOption('Notices');await p.locator('#program').selectOption('HOME');await p.locator('#q').fill('MC-HOME-001');assert.equal(await p.locator('.card').count(),1);
 await p.locator('#clear').click();await p.locator('#region').selectOption('Tucson & Pima County');await p.locator('#type').selectOption('Sources');await p.locator('#facet').selectOption('Plans & performance reports');await p.locator('#q').fill('SRC-023');for(const program of ['CDBG','HOME','ESG']){await p.locator('#program').selectOption(program);assert.equal(await p.locator('.card').count(),1)}
 await p.locator('#clear').click();await p.locator('#region').selectOption('Tucson & Pima County');await p.locator('#type').selectOption('Sources');await p.locator('#q').fill('SRC-074');assert((await p.locator('#groups').innerText()).includes('SRC-074'));await p.locator('#q').fill('HUD FY2026 formula allocations');assert((await p.locator('#groups').innerText()).includes('SRC-074'));
 await p.locator('#clear').click();await p.locator('#region').selectOption('Phoenix & Maricopa County');await p.locator('#type').selectOption('Sources');await p.locator('#q').fill('PHX-WEB-020');await p.locator('[data-open]').first().click();assert.equal(await p.locator('a[href*="10152026-Board-of-Directors-Meeting-Results_POSTED.pdf"]').count(),1);
 const afaKey='phoenix:PHX-SRC-FM17-AFA1215';
 assert.equal(await p.locator('#detail [data-related="'+afaKey+'"]').count(),1,'Girasol links to the supporting AFA record');
 await p.locator('#back').click();
 assert.equal(await p.locator('#groups [data-open]').count(),1,'The exact Girasol ID returns its canonical card');
 for(const query of ['Arizona Finance Authority 2026 volume-cap tracking','PHX-SRC-FM17-AFA1215']){
  await p.locator('#q').fill(query);
  assert.equal(await p.locator('#groups [data-open="'+afaKey+'"]').count(),1,'AFA source found by '+query);
 }
 console.log('PASS verified source programs, unlinked source and Girasol',width);await p.close()}
 await b.close()})().catch(e=>{console.error(e);process.exit(1)});
