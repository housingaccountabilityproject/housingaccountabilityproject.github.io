const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
  const findings = JSON.parse(fs.readFileSync('data/unified-nine-findings-review.json'));
  for (const width of [390, 1280]) {
    const tucson = await browser.newPage({viewport: {width, height: 850}});
    await tucson.goto('http://127.0.0.1:8876/search.html');
    await tucson.locator('#type').selectOption('Sources');
    await tucson.locator('#facet').selectOption('Award tables & datasets');
    for (const program of ['CDBG', 'HOME', 'ESG', 'HOPWA']) {
      await tucson.locator('#program').selectOption(program);
      await tucson.locator('#q').fill('SRC-074');
      assert.equal(await tucson.locator('.card').count(), 1, program);
      assert((await tucson.locator('.card').innerText()).includes('SRC-074'));
    }
    await tucson.close();

    const phoenix = await browser.newPage({viewport: {width, height: 850}});
    await phoenix.goto('http://127.0.0.1:8876/phoenix/search.html');
    for (const finding of findings) {
      for (const term of [finding.id, finding.title]) {
        await phoenix.locator('#q').fill(term);
        const card = phoenix.locator('.card').filter({hasText: finding.id});
        assert.equal(await card.count(), 1, term);
        if (term === finding.id) assert.equal(await phoenix.locator('.card').count(), 1, term);
        await card.locator('[data-open]').click();
        assert((await phoenix.locator('#detail').innerText()).includes(finding.id));
        const link = phoenix.locator('#detail a').filter({hasText: 'See on the current HAP site'});
        assert.equal(await link.getAttribute('href'), finding.live);
        await phoenix.locator('#back').click();
        assert.equal(await phoenix.locator('#q').inputValue(), term);
      }
    }
    console.log('PASS four SRC-074 programs and nine ID/title destinations', width);
    await phoenix.close();
  }
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
