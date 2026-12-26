import assert from 'node:assert/strict';
// Exercise the same menu a phone reader uses; desktop links remain in place.
export async function openNavigation(page) {
  await page.locator('.hap-menu-head.hap-enhanced').waitFor();
  const toggle=page.locator('.hap-menu-toggle');
  if(await toggle.isVisible()&&await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
}
export async function openResearchMenu(page) {
  await openNavigation(page);
  const menu=page.locator('.hap-primary > details').filter({has:page.getByText('Research & Reports',{exact:true})});
  assert.equal(await menu.count(),1);
  if(await menu.getAttribute('open')===null) await menu.locator(':scope > summary').click();
}
export async function closeNavigation(page) {
  const toggle=page.locator('.hap-menu-toggle');
  if(await toggle.getAttribute('aria-expanded')==='true')await toggle.click();
}

// Both entry URLs start unfiltered. Exercise the region selector before
// comparing a regional inventory, report or source against its own baseline.
export async function selectSearchRegion(page, scope) {
  const region = {tucson:'Tucson & Pima County', phoenix:'Phoenix & Maricopa County'}[scope];
  assert(region, 'Known search region');
  assert.equal(await page.locator('#region').inputValue(), '', 'All regions by default');
  assert.equal(await page.locator('#type').inputValue(), '', 'All record types by default');
  await page.locator('#region').selectOption(region);
  assert.equal(await page.locator('#region').inputValue(), region);
}

// Readers can still reach each original collection through the regional overview.
export async function followLibraryRoute(page, region, topic) {
  await openResearchMenu(page);
  await page.getByRole('navigation',{name:'Main menu',exact:true}).getByRole('link',{name:'Research Library',exact:true}).click();
  await page.waitForURL(url=>url.pathname==='/library.html');
  if(topic==='Search'){
    const search=page.locator('main').getByRole('link',{name:'Search records',exact:true});
    assert.equal(await search.count(),1);
    assert.equal(await search.getAttribute('href'),'/search.html');
    await search.click();
    await selectSearchRegion(page,region);
    return;
  }
  const overview=page.locator('#'+region+' a[href="'+region+'/index.html"]');
  assert.equal(await overview.count(),1,region+' has one Library overview');
  const disclosure=overview.locator('xpath=ancestor::details[1]');
  if(await disclosure.count()&&await disclosure.getAttribute('open')===null)await disclosure.locator(':scope > summary').click();
  await overview.click();
  if(topic==='Overview')return;
  const routes = region==='phoenix'
    ? {Projects:'projects.html',Funding:'records.html#view-funding',Questions:'questions.html',Sources:'records.html#view-source'}
    : {Projects:'../housing-projects.html',Funding:'../funding-explorer.html',Questions:'../questions-records.html',Sources:'../evidence.html#sources-section'};
  assert(routes[topic],'Known collection');
  if(topic==='Sources')await page.locator('.mocksources > details.mockgroup > summary').click();
  const group=topic==='Sources'?'.mocksources':'.mockhero nav';
  const link=page.locator(group+' a[href="'+routes[topic]+'"]').and(page.getByRole('link',{name:topic==='Sources'?'Browse original source records':topic,exact:true}));
  await link.waitFor();
  assert.equal(await link.count(),1,region+' '+topic+' has one overview destination');
  await link.click();
  if(region==='phoenix'&&topic==='Sources')await page.locator('.record-views [data-view="source"]').click();
}
