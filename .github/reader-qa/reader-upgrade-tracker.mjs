import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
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
  const open = async path => {
    // Start each viewport with a real document load and require HTTP success.
    await page.goto('about:blank');
    const response = await page.goto(origin + path);
    assert(response && response.ok(), path);
  };
  const fits = async () => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'Page overflows horizontally');
  };
  const run = async (id, check) => {
    cases[id] = 'FAIL';
    await check();
    cases[id] = 'PASS';
  };
  await run('tracker', async () => {
    for (const width of [320,390,1280]) {
      await page.setViewportSize({width,height:850});
      await open('/hud-coc-funding-court-tracker.html');
      await fits();
      const box=page.locator('#latest-record-check');
      assert(await box.isVisible());
      assert.match(await box.innerText(),/December 1, 2026/);
      for (const item of ['Filings','Court rulings','HUD instructions','Local submissions'])
        assert.equal(await box.locator('dt').filter({hasText:item}).count(),1);
      for (const gap of ['November 30 order','later implementation instructions','AZ-501','AZ-502'])
        assert((await box.innerText()).includes(gap));
      const timeline = page.locator('#timeline');
      assert.equal(await timeline.count(), 1);
      assert.equal(await timeline.locator('h2').innerText(), 'HUD funding timeline: What happened and when');
      assert.equal(await timeline.locator('h2 + p').innerText(), 'This timeline separates what the courts ordered, what the parties asked for, what HUD announced, and what records show about local submissions. Neither a request to the court nor a scheduled award date shows that HUD actually awarded funding.');
      assert.equal(await page.getByText('HUD funding timeline: What happened and when', {exact:true}).count(), 1);
      await page.goto(origin + '/hud-coc-funding-court-tracker.html#timeline');
      assert.equal(await page.evaluate(() => location.hash), '#timeline');
      const headingBounds = await timeline.locator('h2').boundingBox();
      assert(headingBounds && headingBounds.y >= 0 && headingBounds.y < 850, 'Timeline anchor lands on the heading');
      assert.match(await timeline.innerText(),/November 29/);
      assert.equal(await box.locator('a[href*="62569.58.0.pdf"]').count(),1);
      const filings = box.locator('dt:text-is("Filings") + dd');
      assert.equal(await filings.locator('p').innerText(), "December 1, 2026 | HUD asks the First Circuit for a stay. We independently verified the November 20 district court ruling from the court’s written order and confirmed from the First Circuit docket that HUD and the other appellants filed an emergency stay motion on December 1 in No. 26-2354. The public motion names both appeals, Nos. 26-2354 and 26-2355. The motion says the district court temporarily paused the December 1 Tier 1 award deadline on November 30 and set briefing on the rest of the district-court stay request through December 4. We have not independently verified the November 30 order’s text or a later First Circuit ruling on this motion. December 11 was HUD’s announced award date; it was not a verified court deadline or proof that awards were made.");
      assert.equal(await filings.locator('a[href="https://www.govinfo.gov/content/pkg/USCOURTS-rid-1_26-cv-00439/pdf/USCOURTS-rid-1_26-cv-00439-1.pdf"]').innerText(),
        'November 20 district court memorandum and order');
      const motion = 'https://content.govdelivery.com/attachments/USHUDOPA/2026/12/01/file_attachments/3877057/NAEH%20v.%20HUD%20%26%20Wash.%20v.%20HUD%20%28CA1%29%20-%20HUD%20Emergency%20Stay%20Motion%20%28FILED%2026-2354%29.pdf';
      assert.equal(await filings.locator(`a[href="${motion}#page=1"]`).innerText(),
        'Filed emergency stay motion, document 00118544260, cover');
      assert.equal(await filings.locator(`a[href="${motion}#page=11"]`).innerText(),
        'Filed motion, PDF pp. 11–12');
    }
  });
} finally {
  writeFileSync(join(output,'results.json'), JSON.stringify({
    revision: process.env.GITHUB_SHA, chromium: browser?.version(), cases,
  }, null, 2));
  await browser?.close();
  server.kill();
}
