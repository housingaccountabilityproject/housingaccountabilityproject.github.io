import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {openNavigation} from './browser-navigation.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const approvedLists = JSON.parse(readFileSync(new URL('./fixtures/_nov19-approved-lists.json', import.meta.url)));
const batchA = JSON.parse(readFileSync(new URL('./fixtures/phoenix-batch-a-nov20.json', import.meta.url)));
const insertAfter = (values, after, additions) => {
  const result = [...values];
  const position = result.indexOf(after);
  assert(position >= 0, 'Independent source insertion anchor survives');
  result.splice(position + 1, 0, ...additions);
  return result;
};
const masterLeaseSource = 'source-PHX-N24-LEASE';
const morelandSource = 'source-PHX-EXT-PROJECT-005';
const hamcScheduleSource = 'source-PHX-HAMC-003';
const withReviewedSources = ids => {
  const lease = insertAfter(ids, 'source-PHX-N19-03-02', [masterLeaseSource]);
  const moreland = insertAfter(lease, 'source-PHX-EXT-PROJECT-114', [morelandSource]);
  return insertAfter(moreland, 'source-PHX-HAMC-002', [hamcScheduleSource]);
};
const reconciliationSourceIds = ['source-PHX-EXT-PROJECT-116','source-PHX-EXT-PROJECT-117','source-PHX-ON-PROJECT-102','source-PHX-ON-PROJECT-103','source-PHX-ON-US-001'];
const expectedSourceIds = insertAfter(withReviewedSources(insertAfter(approvedLists.phoenixSources.expectedIds, batchA.sourceInsertionAfter, batchA.addedSourceIds)), 'source-MC-PLAN-001', reconciliationSourceIds);
const reconciliationRecordIds = Array.from({length:13}, (_,i)=>`PHX-WEB-${String(39+i).padStart(3,'0')}`);
const expectedFundingIds = [...reconciliationRecordIds, ...approvedLists.phoenixFunding.expectedIds];
const expectedAllIds = [...batchA.addedRecordIds, ...reconciliationRecordIds, ...insertAfter(withReviewedSources(insertAfter(approvedLists.phoenixAll.expectedIds, batchA.sourceInsertionAfter, batchA.addedSourceIds)), 'source-MC-PLAN-001', reconciliationSourceIds)];
assert.equal(new Set(expectedSourceIds).size, expectedSourceIds.length, 'Independent approved source IDs are unique');
assert.deepEqual(new Set(expectedSourceIds), new Set([
  ...approvedLists.phoenixSources.baselineIds,
  ...approvedLists.phoenixSources.additions.map(source => source.id),
  ...batchA.addedSourceIds,
  masterLeaseSource,
  morelandSource,
  hamcScheduleSource,
  ...reconciliationSourceIds,
]), 'Expected sources contain exactly the protected-main references and approved additions');
const base = process.env.PHOENIX_TEST_BASE_URL || 'http://127.0.0.1:8765';
const server = process.env.PHOENIX_TEST_BASE_URL ? null : spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], {cwd: root, stdio: 'ignore'});
let browser;
try {
  for (let i = 0; i < 40; i++) {
    try { assert((await fetch(base + '/phoenix/records.html')).ok); break; }
    catch (error) { if (i === 39) throw error; await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  const executablePath = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  browser = await chromium.launch({headless: true, ...(executablePath ? {executablePath} : {})});
  for (const width of [320, 390, 768, 1280]) {
    const page = await browser.newPage({viewport: {width, height: 900}});
    const errors = [];
    const requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.push(request.url()));
    await page.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
    await page.goto(base + '/phoenix/records.html');
    const visible = page.locator('.record-card:visible');
    assert.equal(await visible.count(), 6); assert.match(await page.locator('#record-count').textContent(), new RegExp('^' + expectedAllIds.length + ' of '));
    assert.deepEqual(await page.locator('.record-card').evaluateAll(nodes => nodes.map(node => node.id)), expectedAllIds, 'All entries retain the independent approved order');
    assert(await page.locator('#source-filters').isHidden());
    assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), `overflow ${width}`);
    await page.keyboard.press('Tab');
    assert(await page.locator('.skip').evaluate(el => el === document.activeElement));
    await page.keyboard.press('Enter');
    assert(await page.locator('main').evaluate(el => el === document.activeElement));
    await page.waitForLoadState('networkidle');
    const initialRequests = requests.length;
    await page.getByRole('button', {name: 'Sources', exact: true}).click();
    assert.equal(await visible.count(), 6); assert.match(await page.locator('#record-count').textContent(), new RegExp('^' + expectedSourceIds.length + ' of '));
    const sourceFirstPage = await page.locator('#records-page').textContent();
    const seenSourceIds = [];
    do {
      const pageIds = await visible.evaluateAll(nodes => nodes.map(node => node.id));
      assert.deepEqual(pageIds, expectedSourceIds.slice(seenSourceIds.length, seenSourceIds.length + 6), 'Sources retain the independent approved page order');
      seenSourceIds.push(...pageIds);
      if (await page.locator('#records-next').isDisabled()) break;
      await page.locator('#records-next').click();
    } while (seenSourceIds.length < expectedSourceIds.length + 6);
    assert.deepEqual(seenSourceIds, expectedSourceIds, 'All approved sources appear once across all pages');
    assert.equal(new Set(seenSourceIds).size, expectedSourceIds.length, 'No duplicate source IDs');
    while (!await page.locator('#records-previous').isDisabled()) await page.locator('#records-previous').click();
    assert.equal(await page.locator('#records-page').textContent(), sourceFirstPage, 'Source audit returns to the original first page');
    assert(await page.locator('#source-filters').isVisible());
    assert(await page.locator('#record-kind-control').isHidden());
    assert(await page.locator('#record-topic-control').isHidden());
    await page.getByLabel('Agency / publisher', {exact:true}).selectOption('hud');
    await page.getByLabel('Program / subject', {exact:true}).selectOption('home');
    await page.getByLabel('Document type', {exact:true}).selectOption('dataset-metadata');
    assert.equal(await visible.count(), 2);
    await page.getByLabel('Reporting / event year', {exact:true}).selectOption('2026');
    assert.equal(await visible.count(), 1);
    assert.equal(await visible.first().getAttribute('id'), 'source-PHX-EXT-PROJECT-203');
    assert.match(await page.locator('#record-count').textContent(),new RegExp('^1 of ' + expectedSourceIds.length + ' Phoenix & Maricopa County source references'));
    assert.equal(await visible.first().locator('.source-retrieval time').getAttribute('datetime'), '2026-11-08');
    await page.getByLabel('Reporting / event year', {exact:true}).selectOption('2025');
    assert.equal(await visible.first().getAttribute('id'), 'source-PHX-EXT-PROJECT-200');
    await page.getByLabel('Agency / publisher', {exact:true}).selectOption('data-gov');
    await page.getByLabel('Reporting / event year', {exact:true}).selectOption('2026');
    assert.equal(await visible.first().getAttribute('id'), 'source-PHX-EXT-PROJECT-201');
    await page.getByRole('button', {name: 'Clear filters', exact:true}).click();
    await page.getByRole('button', {name: 'Sources', exact:true}).click();
    for (const id of ['source-agency','source-program','source-format','source-year']) assert.equal(await page.locator('#'+id).inputValue(), '');
    await page.locator('#source-agency').selectOption('city-phoenix');
    await page.locator('#source-program').selectOption('capital-fund');
    await page.locator('#source-format').selectOption('plan');
    await page.locator('#source-year').selectOption('unresolved');
    assert.equal(await visible.count(), 2);
    assert(await page.locator('#source-PHX-CITY-003').isVisible());
    assert(await page.locator('#source-PHX-CITY-013').isVisible());
    await page.locator('#source-format').selectOption('audit');
    await page.locator('#source-year').selectOption('2026');
    assert.equal(await visible.count(), 0, 'Audit publication year is not its reporting period');
    await page.locator('#source-year').selectOption('2025');
    assert.equal(await visible.count(), 1);
    assert.equal(await visible.first().getAttribute('id'), 'source-PHX-CITY-027');
    await page.getByRole('button', {name: 'Clear filters', exact:true}).click();
    await page.getByRole('button', {name: 'Sources', exact:true}).click();
    await page.locator('#source-agency').selectOption('arizona-housing');
    await page.locator('#source-year').selectOption('2026');
    assert.equal(await visible.count(), 0, 'File-modification year is not an award year');
    await page.locator('#source-year').selectOption('2020');
    assert.equal(await visible.count(), 1);
    assert.equal(await visible.first().getAttribute('id'), 'source-PHX-LIHTC-001');
    await page.getByRole('button', {name: 'Clear filters', exact:true}).click();
    await page.getByRole('button', {name: 'Sources', exact:true}).click();
    await page.getByRole('searchbox').fill('PHX-CFP-011');
    assert.equal(await visible.count(), 1);
    assert.equal(await visible.first().getAttribute('id'), 'source-PHX-CFP-011');
    await visible.first().getByText('Findings using this source', {exact: true}).click();
    await visible.first().getByRole('link', {name: 'Capital Fund: HUD-published award amount', exact: true}).click();
    assert(page.url().endsWith('#PHX-CFP-WEB-001'));
    await page.locator('#PHX-CFP-WEB-001').waitFor({state: 'visible'});
    await page.getByRole('button', {name: 'Questions', exact: true}).click();
    assert.equal(await visible.count(), 6); assert.match(await page.locator('#record-count').textContent(), /^13 of /);
    await page.locator('#record-topic').selectOption('bell', {force:true});
    assert.equal(await visible.count(), 6);
    await page.getByRole('button', {name: 'Funding', exact: true}).click();
    assert.equal(await visible.count(), 6); assert.match(await page.locator('#record-count').textContent(), new RegExp('^' + expectedFundingIds.length + ' of '));
    assert.deepEqual(await page.locator('.record-card[data-group="funding"]').evaluateAll(nodes => nodes.map(node => node.id)), expectedFundingIds, 'Funding contains exactly the independently approved IDs');
    assert.equal(new Set(expectedFundingIds).size, expectedFundingIds.length, 'Funding IDs are unique');
    for (const id of ['PHX-WEB-031', 'PHX-WEB-035']) assert.equal(await page.locator('#' + id).getAttribute('data-group'), 'evidence');
    await page.getByRole('searchbox').fill('MC-HOME-WEB-001');
    assert(await page.locator('#MC-HOME-WEB-001').isVisible());
    assert((await page.locator('#MC-HOME-WEB-001').textContent()).includes('not confirmed awards or spending'));
    await page.getByRole('searchbox').fill('');
    await page.locator('#record-kind').selectOption('expenditure', {force:true});
    assert.equal(await visible.count(), 1);
    assert.equal(await visible.first().getAttribute('id'), 'PHX-CFP-WEB-004');
    await page.getByRole('searchbox').fill('no-record-837462');
    assert.equal(await visible.count(), 0);
    assert(await page.locator('#record-empty').isVisible());
    await page.getByRole('button', {name: 'Clear filters', exact: true}).click();
    assert.equal(await visible.count(), 6); assert.match(await page.locator('#record-count').textContent(), new RegExp('^' + expectedAllIds.length + ' of '));
    await page.getByRole('searchbox').fill('MC-HAMC-WEB-001');
    assert.equal(await visible.count(), 4);
    assert(await page.locator('#MC-HAMC-WEB-001').isVisible());
    assert(await page.locator('#source-PHX-HAMC-001').isVisible());
    assert(await page.locator('#source-PHX-HAMC-002').isVisible());
    assert(await page.locator('#source-PHX-HAMC-003').isVisible());
    await page.locator('#record-kind').selectOption('notice', {force:true});
    assert.equal(await visible.count(), 1);
    assert((await visible.first().textContent()).includes('application limits may apply earlier'));
    assert((await visible.first().textContent()).includes('8 a.m. MST'));
    await page.getByRole('button', {name: 'Clear filters', exact: true}).click();
    await page.getByRole('searchbox').fill('<img src=x onerror=alert(1)>');
    assert.equal(await visible.count(), 0);
    assert.equal(await page.locator('#record-results img').count(), 0);
    await page.getByRole('button', {name: 'Clear filters', exact: true}).click();
    await page.getByRole('searchbox').fill('Moreland');
    assert(await visible.count() > 0);
    assert(!await page.locator('#BELL-03').isVisible());
    // Chromium can revalidate the fixed favicon after an in-page fragment visit.
    const extraRequests = requests.slice(initialRequests).filter(url => url !== base + '/assets/phoenix-review/favicon.svg');
    assert.deepEqual(extraRequests, [], 'filtering must not send requests');
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    assert.deepEqual(errors, []);
    await page.goto(base + '/phoenix/records.html#BELL-04');
    await page.locator('#BELL-04').waitFor({state: 'visible'});
    await page.getByRole('searchbox').fill('unmatched-944');
    await page.evaluate(() => {
      const link = document.createElement('a'); link.href = '#BELL-04'; link.id = 'repeat-test'; link.textContent = 'Repeat direct link'; document.querySelector('main').prepend(link);
    });
    await page.locator('#repeat-test').click();
    await page.locator('#BELL-04').waitFor({state: 'visible'});
    if (width === 1280) {
      await page.evaluate(() => document.body.style.zoom = '2');
      assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), '200% zoom overflow');
    }
    await page.close();
    console.log(`PASS Phoenix index at ${width}: source lookup, reverse links, funding/questions, filters, reset, direct links, keyboard and local-only search.`);
  }
  for (const width of [320, 390, 768, 1280]) {
    const page = await browser.newPage({viewport: {width, height: 900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
    await page.goto(base + '/phoenix/projects.html');
    const projects = page.locator('[data-connection-entry]:visible');
    assert.equal(await projects.count(), 6); assert.match(await page.locator('#connection-count').textContent(), /^19 of /);
    assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), `directory overflow ${width}`);
    const yearCards = [
      ['project-bell','25th @ Bell','2019 and 2020 HOME funds','do not establish the project draw'],
      ['project-pueblo','Ascent on Broadway','2021 HOME funds','available to the call-for-interest round'],
      ['project-garfield-ii','Garfield II','2022 federal tax-credit award','not HOME spending'],
      ['project-falcon-park','Falcon Park','FY2023 HOME funds','2022 4% tax-credit award'],
      ['project-phoenix-manor','Phoenix Manor','2023 4% award','$47,056,900'],
      ['project-la-esperanza-terrace','La Esperanza Terrace','2021 HOME funds','available to the call-for-interest round'],
    ];
    for (const [id,query,...phrases] of yearCards) {
      await page.getByRole('searchbox').fill(query);
      const card=page.locator('#'+id+':visible'); await card.waitFor({state:'visible'});
      const text=await card.innerText();
      for(const phrase of phrases)assert(text.includes(phrase),`${id} visible reviewed year meaning: ${phrase}`);
      assert(await card.locator('a[href*="records.html#"]').count()>0,`${id} links to indexed evidence`);
    }
    await page.getByRole('searchbox').fill('');
    await page.locator('#connection-filter').selectOption('development', {force:true});
    assert.equal(await projects.count(), 6); assert.match(await page.locator('#connection-count').textContent(), /^18 of /);
    await page.getByRole('searchbox').fill('Moreland');
    assert.equal(await projects.count(), 1);
    assert.equal(await projects.first().getAttribute('id'), 'project-moreland');
    await projects.first().locator('.city-project-details > summary').click();
    await projects.first().getByRole('link', {name: 'Read the record · PHX-WEB-010', exact: true}).click();
    assert(page.url().endsWith('/phoenix/records.html#PHX-WEB-010'));
    await page.locator('#PHX-WEB-010').waitFor({state: 'visible'});
    await page.locator('#PHX-WEB-010').getByRole('link', {name: 'The Moreland', exact: true}).click();
    assert(page.url().endsWith('/phoenix/projects.html#project-moreland'));
    await page.locator('#project-moreland').waitFor({state: 'visible'});
    await page.getByRole('searchbox').fill('no-project-123476');
    assert.equal(await projects.count(), 0);
    assert(await page.locator('#connection-empty').isVisible());
    // Repeated direct links must reveal hidden entries without relying on hashchange.
    await page.evaluate(() => {
      const link = document.createElement('a'); link.href = '#project-moreland'; link.id = 'repeat-project'; link.textContent = 'Repeat project link'; document.querySelector('main').prepend(link);
    });
    await page.locator('#repeat-project').click();
    await page.locator('#project-moreland').waitFor({state: 'visible'});
    await page.locator('#connection-filter').selectOption('planning-area', {force:true});
    assert.equal(await projects.count(), 1);
    assert.equal(await projects.first().getAttribute('id'), 'project-marcos-grant-park');
    await page.getByRole('button', {name: 'Clear filters'}).click();
    assert.equal(await projects.count(), 6); assert.match(await page.locator('#connection-count').textContent(), /^19 of /);

    await openNavigation(page);
    await page.getByRole('navigation', {name: 'Main navigation'}).getByRole('link', {name: 'Questions'}).click();
    await page.waitForURL(base + '/phoenix/questions.html');
    await page.waitForLoadState('load');
    const questions = page.locator('[data-connection-entry]:visible');
    assert.equal(await questions.count(), 6); assert.match(await page.locator('#connection-count').textContent(), /^13 of /);
    assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), `matrix overflow ${width}`);
    await page.locator('#connection-filter').selectOption('bell', {force:true});
    assert.equal(await questions.count(), 6);
    await page.getByRole('searchbox').fill('amendment');
    assert(await questions.count() > 0);
    await page.getByRole('searchbox').fill('no-question-123476');
    assert.equal(await questions.count(), 0);
    await page.getByRole('button', {name: 'Clear filters'}).click();
    await page.locator('#connection-filter').selectOption('capital', {force:true});
    assert.equal(await questions.count(), 3);
    const need = page.locator('#need-capital-evidence-needed-03');
    await need.getByText('Relevant published records', {exact: true}).click();
    await need.getByRole('link', {name: 'Capital Fund: annual SEFA expenditure', exact: true}).click();
    assert(page.url().endsWith('#PHX-CFP-WEB-004'));
    await page.locator('#PHX-CFP-WEB-004').waitFor({state: 'visible'});
    assert.deepEqual(errors, []);
    if (width === 1280) {
      for (const path of ['projects.html', 'questions.html']) {
        await page.goto(base + '/phoenix/' + path);
        await page.evaluate(() => document.body.style.zoom = '2');
        assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), `200% zoom overflow ${path}`);
      }
    }
    await page.goto(base + '/phoenix/comparisons.html');
    assert.equal(await page.locator('[data-connection-entry]:visible').count(), 2);
    assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), `comparison overflow ${width}`);
    await page.locator('#connection-filter').selectOption('bell', {force:true});
    assert.equal(await page.locator('[data-connection-entry]:visible').count(), 1);
    const bellComparison = page.locator('#comparison-bell-arpa');
    assert.equal(await bellComparison.locator('.comparison-statement').count(), 2);
    assert((await bellComparison.textContent()).includes('June 14, 2023'));
    assert((await bellComparison.textContent()).includes('2025 recovery report'));
    await bellComparison.getByRole('link', {name: 'Read the original explanation · BELL-07', exact: true}).click();
    assert(page.url().endsWith('/phoenix/projects/25th-at-bell.html#BELL-07'));
    await page.goto(base + '/phoenix/comparisons.html#comparison-capital-fund-amounts');
    await page.getByRole('searchbox').fill('no-comparison-9382');
    assert(await page.locator('#connection-empty').isVisible());
    await page.getByRole('button', {name: 'Clear filters'}).click();
    await page.locator('#connection-filter').selectOption('capital', {force:true});
    assert.equal(await page.locator('[data-connection-entry]:visible').count(), 1);
    assert((await page.locator('#comparison-capital-fund-amounts').textContent()).includes('not a Phoenix transaction date'));
    if (width === 1280) {
      await page.evaluate(() => document.body.style.zoom = '2');
      assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), 'comparison 200% zoom');
    }
    for (const path of ['index.html', 'capital-fund.html', 'projects/25th-at-bell.html']) {
      await page.goto(base + '/phoenix/' + path);
      assert.equal(await page.locator('main h1').count(), 1);
      assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), `existing page overflow ${path} at ${width}`);
      if(path==='index.html'){
        const overviewDate=page.locator('.city-overview-hero .city-hero-date').filter({has:page.locator('time')});
        assert.equal(await overviewDate.count(),1,'one overview snapshot date block');
        assert(await overviewDate.isVisible(),'overview date is visible before opening the full research');
        await page.locator('.city-evidence-library>summary').click();
      }
      const isBell = path === 'projects/25th-at-bell.html';
      const readingSelectors = isBell
        ? ['#project .brief-lead', '#home-records > p', '#dated-records li p', '#BELL-01 .record-text']
        : ['.record-text'];
      if (isBell) {
        const appendix = page.locator('#sources > details').filter({has: page.locator('#BELL-01')});
        await appendix.locator(':scope > summary').focus();
        await page.keyboard.press('Enter');
      }
      for (const selector of readingSelectors) {
        const paragraph = page.locator(selector).first();
        assert(await paragraph.isVisible(), `visible reading text ${path} ${selector}`);
        const reading = await paragraph.evaluate(el => ({font: parseFloat(getComputedStyle(el).fontSize), line: parseFloat(getComputedStyle(el).lineHeight)}));
        assert(reading.font >= 17 && reading.line >= reading.font * 1.6, `reading typography ${path} ${selector} at ${width}: ${reading.font}/${reading.line}`);
      }
      assert(await page.locator('.claim-meta').first().isVisible(), 'scope and dates remain visible');
      const identifiers = page.locator('.technical-note').first();
      assert.equal(await identifiers.getAttribute('open'), null);
      await identifiers.locator('summary').focus();
      await page.keyboard.press('Enter');
      assert.notEqual(await identifiers.getAttribute('open'), null, 'technical identifiers open by keyboard');
      await page.keyboard.press('Enter');
      const locator = page.locator('.source-locator').first();
      await locator.locator('summary').focus();
      await page.keyboard.press('Enter');
      assert(await locator.locator('small').isVisible(), 'source locators remain accessible');
      await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
      assert.notEqual(await identifiers.getAttribute('open'), null, 'identifiers expand for printing');
      await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
      assert.equal(await identifiers.getAttribute('open'), null, 'closed screen notes restored after print');
      assert.notEqual(await locator.getAttribute('open'), null, 'already-open source note stays open');
      const navigation = page.getByRole('navigation', {name: 'Main navigation'});
      await openNavigation(page);
      assert.equal(await navigation.getByRole('link').count(), 7);
      await navigation.getByRole('link', {name: 'Projects'}).click();
      assert(page.url().endsWith('/phoenix/projects.html'));
    }
    await page.close();
    console.log(`PASS connected Phoenix pages at ${width}: directory scope, phase links, evidence matrix, filters and direct-link recovery.`);
  }
  const noJS = await browser.newPage({javaScriptEnabled: false});
  await noJS.goto(base + '/phoenix/records.html');
  assert.equal(await noJS.locator('.record-card:visible').count(), expectedAllIds.length);
  assert.deepEqual(await noJS.locator('.record-card:visible').evaluateAll(nodes => nodes.map(node => node.id)), expectedAllIds, 'No-JavaScript index retains every independently approved ID');
  assert(await noJS.locator('#record-filters').isHidden());
  await noJS.locator('#source-PHX-CFP-011 summary').first().click();
  assert(await noJS.locator('#source-PHX-CFP-011 .record-sources a').first().isVisible());
  assert(await noJS.locator('#source-PHX-CFP-011 .source-metadata').isVisible());
  for (const [path, count] of [['projects.html', 19], ['questions.html', 13], ['comparisons.html', 2]]) {
    await noJS.goto(base + '/phoenix/' + path);
    assert.equal(await noJS.locator('[data-connection-entry]:visible').count(), count);
    assert(await noJS.locator('.connection-filters').isHidden());
  }
  await noJS.close();
  console.log('PASS: all entries and source disclosures work without JavaScript.');
} finally {
  await browser?.close();
  server?.kill();
}
