import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [built, output] = process.argv.slice(2);
assert(built && output);
mkdirSync(output, { recursive:true });
const server = spawn('python3', ['-u','-m','http.server','0','--bind','127.0.0.1','--directory',built],
  {stdio:['ignore','pipe','inherit']});
let browser;
const cases = {};
const clean = s => s.replace(/\s+/g,' ').trim();
try {
  const [line] = await once(server.stdout,'data');
  const port = String(line).match(/port (\d+)/)?.[1];
  assert(port,String(line));
  const origin = 'http://127.0.0.1:' + port;
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const open = async path => assert((await page.goto(origin + path)).ok(), path);
  const fits = async () => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'Page overflows horizontally');
  };
  const run = async (id, check) => {
    cases[id] = 'FAIL';
    await check();
    cases[id] = 'PASS';
  };
  for (const [path,names] of [
    ['/housing-help.html',[
      [/Tucson Pima Coordinated Entry/, 'https://tpch.net/coordinated-entry-for-homeless-services/'],
      [/Pima County Emergency Services Program/, 'https://www.pima.gov/emergency-services-program'],
    ]],
    ['/phoenix/housing-help.html',[
      [/Rent, utility and crisis assistance/, 'https://www.phoenix.gov/administration/departments/humanservices/programs-services/crisis-assistance.html'],
      [/Facing eviction/, 'https://www.phoenix.gov/administration/departments/humanservices/programs-services/eviction-legal-services-program.html'],
    ]],
  ]) {
    await run(path, async () => {
      for (const width of [320,390,1280]) {
        await page.setViewportSize({width,height:850});
        await open(path);
        await page.getByRole('link',{name:'Rent or utility help',exact:true}).press('Enter');
        await page.waitForURL(origin+path+'#help-rent');
        await fits();
        for (const [name, official] of names) {
          const card=page.locator('main article').filter({has:page.getByRole('heading',{name})}).first();
          assert.match(await card.innerText(),/Who it serves/);
          assert.match(await card.innerText(),/Next step/);
          assert.equal(await card.locator('time').getAttribute('datetime'),'2026-12-01');
          const provider = card.locator(`a[href="${official}"]`);
          assert.equal(await provider.count(),1,official);
          await provider.focus();
          assert(await provider.evaluate(link => link === document.activeElement),official);
        }
        if (path.includes('phoenix')) {
          assert.match(await page.locator('#hamc-waitlist-notice').innerText(),/8 a\.m\. MST on December 1, 2026/);
        }
      }
    });
  }
  await run('dated-reader-help', async () => {
    for (const [path, cards] of [['/housing-help.html',10],['/phoenix/housing-help.html',13]]) {
      await open(path);
      assert.equal(await page.locator('main article').count(),cards,'No additional resource cards');
      const claim=page.locator('#realpage-claim-notice');
      assert.equal(await claim.count(),1);
      assert.match(await claim.innerText(),/January 29, 2027, at 9:59 p\.m\. Arizona time/);
      assert.match(await claim.innerText(),/postmark is insufficient/);
      assert.equal(await claim.getByRole('link',{name:'claim instructions',exact:true}).getAttribute('href'),
        'https://www.realpagerentalsettlement.com/submit-claim');
      const continuity=page.locator('[id="211-service-update"]');
      assert.equal(await continuity.count(),1);
      assert.match(await continuity.innerText(),/9 a\.m\. to 7 p\.m\. daily/);
      assert.match(await continuity.innerText(),/replacement operator has not been verified/);
      assert.equal(await continuity.locator('[lang="es"]').count(),1);
      assert.match(await continuity.innerText(),/February 1, 2027/);
      if (path.startsWith('/phoenix/')) {
        const weidner=page.locator('#weidner-assistance');
        assert.equal(await weidner.getByRole('link',{name:'City Weidner application',exact:true}).getAttribute('href'),
          'https://survey.alchemer.com/s3/8974345/Weidner');
        assert.match(await weidner.innerText(),/Remaining funds and processing time are unverified/);
        for (const id of ['phoenix-city-service-hub','project-assist','phoenix-weatherization','phoenix-fair-housing','phoenix-senior-housing']) {
          assert.equal(await page.locator('#'+id).count(),1,id);
        }
      }
    }
  });
  await run('january-identification-help', async () => {
    const content=JSON.parse(readFileSync(new URL('../../data/housing-help-inline.json',import.meta.url)));
    const directory='https://www.homelessidproject.org/id-service-locations/';
    for (const [path,id] of [['/housing-help.html','identity-help-tucson'],['/phoenix/housing-help.html','identity-help-phoenix']]) {
      await open(path);
      assert.equal(await page.locator('main a[href="'+directory+'"]').count(),1,'One directory link per regional page');
      const guidance=page.locator('#'+id);
      assert.match(await guidance.innerText(),/does not issue IDs or control government processing times/);
      assert.equal(await guidance.locator('a').getAttribute('href'),directory);
    }
    await open('/housing-help.html');
    const event=page.locator('#woods-id-2027-01-08');
    assert.equal(await event.count(),content.fragments['january-id-event']?1:0,'Dated event removable separately');
    if (content.fragments['january-id-event']) {
      assert.equal(await event.locator('strong').innerText(),'Intake closes at 1:30 p.m.; come early.');
      assert.match(await event.innerText(),/January 8, 2027/);
      assert.match(await event.innerText(),/10 a.m.–2 p.m. Tucson time/);
      assert.match(await event.innerText(),/Registration required/);
      assert.equal(await event.locator('[lang="es"]').count(),1);
      assert.equal(await event.getByRole('link',{name:'January 8 ID-assistance event details',exact:true}).getAttribute('href'),
        'https://pima.bibliocommons.com/v2/events/6b1c8598a2cc91003a55e493');
    }
  });
  await run('tucson-housing-help-search', async () => {
    await open('/search.html');
    const query = page.locator('#q');
    await query.fill('"call for an eligibility screening"');
    await query.press('Enter');
    const result = page.locator('#groups a[data-open="tucson:passage:housing-help.html#help-links"]');
    assert.equal(await result.count(),1);
    await result.press('Enter');
    assert.equal(await page.locator('#record-title').innerText(),'Start with Official Local Resources');
    const official = 'https://housingaccountabilityproject.org/housing-help.html';
    const hit = page.locator(`#detail a[href="${official}#help-links"]`);
    assert.equal(await hit.count(),1);
    // Serve the same destination locally. The browser must retain the clicked fragment.
    await page.route(official,route=>route.fulfill({status:302,headers:{location:origin+'/housing-help.html'}}));
    await hit.press('Enter');
    await page.waitForURL(origin+'/housing-help.html#help-links');
    assert(await page.locator('#help-links:target').isVisible());
    const program=page.locator('section[aria-labelledby="help-links"] article').filter({
      has:page.getByRole('heading',{name:'Pima County Emergency Services Program',exact:true})
    });
    assert.equal(await program.count(),1);
    assert.match(clean(await program.innerText()),/call for an eligibility screening/i);
  });
} finally {
  writeFileSync(join(output,'results.json'), JSON.stringify({
    revision: process.env.GITHUB_SHA, chromium: browser?.version(), cases,
  }, null, 2));
  await browser?.close();
  server.kill();
}
