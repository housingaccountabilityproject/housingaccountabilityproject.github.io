import assert from 'node:assert/strict';
// Exercise the same menu a phone reader uses; desktop links remain in place.
export async function openNavigation(page) {
  await page.locator('.hap-menu-head.hap-enhanced').waitFor();
  const toggle=page.locator('.hap-menu-toggle');
  if(await toggle.isVisible()&&await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
}
export async function closeNavigation(page) {
  const toggle=page.locator('.hap-menu-toggle');
  if(await toggle.getAttribute('aria-expanded')==='true')await toggle.click();
}

// Follow the published Library route, then the region's actual destination link.
export async function followLibraryRoute(page, region, topic) {
  await openNavigation(page);
  await page.getByRole('navigation',{name:'Main menu',exact:true}).getByRole('link',{name:'Research Library',exact:true}).click();
  const routes = region==='phoenix'
    ? {Overview:'phoenix/index.html',Projects:'phoenix/projects.html',Funding:'phoenix/records.html#view-funding',Questions:'phoenix/questions.html',Sources:'phoenix/records.html',Search:'phoenix/search.html'}
    : {Overview:'tucson/index.html',Projects:'housing-projects.html',Funding:'funding-explorer.html',Questions:'questions-records.html',Sources:'evidence.html',Search:'search.html'};
  assert(routes[topic], 'Known Library route');
  const link=page.locator('#'+region).locator('a[href="'+routes[topic]+'"]');
  assert.equal(await link.count(),1, region+' '+topic+' has one Library destination');
  const disclosure=link.locator('xpath=ancestor::details[1]');
  if(await disclosure.count()&&await disclosure.getAttribute('open')===null)await disclosure.locator(':scope > summary').click();
  await link.click();
  if(region==='phoenix'&&topic==='Sources')await page.locator('.record-views [data-view="source"]').click();
}
