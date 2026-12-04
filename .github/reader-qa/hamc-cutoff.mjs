import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { execPDF } from '../../scripts/pdf-tools.mjs';

const [built, output] = process.argv.slice(2);
assert(built && output);
mkdirSync(output, { recursive: true });
const recordId = 'MC-HAMC-WEB-001';
const cutoff = 'at 8 a.m. MST on December 1, 2026, until further notice.';
const recordWord = 'The Housing Authority of Maricopa County announced that it would stop accepting applications for four property waitlists ' + cutoff;
const statusWord = 'The Housing Authority of Maricopa County’s schedule dated December 1, 2026 lists Casa Bonitas Apartments, Clare Feldstadt Apartments, Heritage at Surprise Apartments, and Heritage Senior Apartments as closed.';
const sources = [
  'https://maricopahousing.org/wp-content/uploads/2026/10/Public-Notice-Arizona-Republic-10.15.2026.pdf#page=1',
  'https://maricopahousing.org/wp-content/uploads/2026/11/Wait-List-Schedule-As-of-11.05.2026.pdf#page=1',
  'https://maricopahousing.org/wp-content/uploads/2026/12/Wait-List-Schedule-As-of-12.3.2026.pdf#page=1',
];
const runs = new Map([
  ['housing-help', 'NOT RUN'], ['overview', 'NOT RUN'], ['records', 'NOT RUN'],
  ['categorized-search', 'NOT RUN'], ['search-full-print', 'NOT RUN'],
  ['search-compact-print', 'NOT RUN'],
  ['phoenix-home', 'NOT RUN'], ['casitas', 'NOT RUN'],
]);
const normalize = value => value.replace(/\s+/g, ' ').trim();
const server = spawn('python3', ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1',
  '--directory', built], { stdio: ['ignore', 'pipe', 'inherit'] });
let browser;
try {
  const [line] = await once(server.stdout, 'data');
  const port = String(line).match(/port (\d+)/)?.[1];
  assert(port, String(line));
  const origin = 'http://127.0.0.1:' + port;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const open = async path => assert((await page.goto(origin + path)).ok(), path);
  const links = async region => {
    for (const url of sources) {
      const link = region.locator(`a[href=${JSON.stringify(url)}]`);
      assert(await link.first().isVisible(), url);
    }
  };
  const pdf = async (name, word, citations = sources) => {
    const path = join(output, name + '.pdf');
    await page.pdf({ path, format: 'Letter', tagged: true });
    const audit = JSON.parse(execPDF('audit', [path], { encoding: 'utf8' }));
    const pdfText = normalize(audit.pages.map(sheet => sheet.text).join(' '));
    const uris = audit.pages.flatMap(sheet => sheet.links.map(link => link.uri));
    writeFileSync(join(output, name + '-audit.json'), JSON.stringify(audit, null, 2));
    assert(pdfText.includes(word), name + ' cutoff wording');
    for (const url of citations) assert(uris.includes(url), name + ' PDF citation ' + url);
  };
  const run = async (name, test) => {
    try {
      await test();
      runs.set(name, 'PASS');
    } catch (error) {
      runs.set(name, 'FAIL');
      console.error(name, error);
    }
  };
  const portals = async () => {
    await open('/phoenix/housing-help.html#hamc-waitlist-notice');
    const notice = page.locator('#hamc-waitlist-notice');
    assert(await notice.isVisible());
    assert(normalize(await notice.innerText()).includes(statusWord));
    assert(normalize(await notice.innerText()).includes(cutoff));
    await links(notice);
    await notice.screenshot({ path: join(output, 'housing-help.png') });
    await pdf('housing-help', statusWord);
  };
  const overview = async () => {
    await open('/phoenix/index.html#' + recordId);
    const notice = page.locator('#' + recordId);
    assert(await notice.isVisible());
    assert(normalize(await notice.innerText()).includes(recordWord));
    await links(notice);
    await notice.screenshot({ path: join(output, 'overview.png') });
    await pdf('overview', statusWord);
  };
  const records = async () => {
    await open('/phoenix/records.html#' + recordId);
    const notice = page.locator('#' + recordId);
    await page.locator('#record-query').fill(recordId);
    assert(await notice.isVisible());
    assert(await page.locator('#source-PHX-HAMC-001').isVisible());
    assert(await page.locator('#source-PHX-HAMC-002').isVisible());
    assert(await page.locator('#source-PHX-HAMC-003').isVisible());
    assert(normalize(await notice.innerText()).includes(recordWord));
    const details = notice.locator('details').first();
    if (await details.getAttribute('open') === null) await details.locator('summary').click();
    await links(notice);
    await notice.screenshot({ path: join(output, 'records.png') });
    await pdf('records', statusWord);
  };
  const query = async () => {
    await open('/phoenix/search.html');
    await page.locator('[data-category="sources"]').click();
    await page.locator('#query').fill(recordId);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
  };
  await run('housing-help', portals);
  await run('overview', overview);
  await run('records', records);
  await run('categorized-search', async () => {
    await query();
    const result = page.locator('#results article').filter({ has: page.getByRole('link', { name: recordId, exact: true }) });
    assert.equal(await result.count(), 1);
    const target = new URL(await result.getByRole('link', { name: recordId, exact: true }).getAttribute('href'), origin);
    assert.equal(target.pathname + target.hash, '/phoenix/records.html#' + recordId);
    await result.locator('summary').click();
    assert(normalize(await result.innerText()).includes(statusWord));
    assert(normalize(await result.innerText()).includes(recordWord));
    await links(result.locator('.record-detail'));
    await result.screenshot({ path: join(output, 'categorized-search.png') });
  });
  for (const [name, button] of [['search-full-print', '#print'], ['search-compact-print', '#print-compact']]) {
    await run(name, async () => {
      await query();
      await page.locator(button).click();
      const item = page.locator('#print-sheet article').filter({ hasText: 'Record ID: ' + recordId });
      assert.equal(await item.count(), 1);
      assert(await item.isVisible());
      await links(item);
      await pdf(name, statusWord);
    });
  }
  const newNotices = [
    {
      label: 'phoenix-home', search: '/phoenix/search.html', category: 'funding',
      query: 'CFI FY27-086-09', id: 'phoenix-home-rental-cfi-fy27-086-09', path: '/phoenix/index.html',
      title: 'Phoenix HOME financing for affordable rental developers',
      details: [/\$7 million/, /\$6 million/, /\$1 million/, /\$2 million/, /December 16, 2026/, /February 2, 2027/, /February 16, 2027/],
      citations: [
        'https://www.phoenix.gov/administration/departments/housing/building-affordable-housing/rental-loan-documents.html',
        'https://www.phoenix.gov/content/dam/phoenix/housingsite/documents/development/2026-2027_cfi.pdf#page=32',
      ],
    },
    {
      label: 'casitas', search: '/search.html', category: 'updates',
      query: 'Casitas on Park Avenue', id: 'casitas-on-park-homeownership', path: '/housing-help.html',
      title: 'Casitas on Park Avenue homeownership applications',
      details: [/December 31, 2026/, /first 10 homes/, /21-home community/, /age 55 and older/, /English or Spanish/, /520-326-1217/],
      citations: ['https://habitattucson.org/casitas-on-park-avenue/'],
    },
  ];
  for (const spec of newNotices) {
    await run(spec.label, async () => {
      await page.setViewportSize({ width: 390, height: 850 });
      const findNotice = async () => {
        await open(spec.search);
        await page.locator(`[data-category="${spec.category}"]`).click();
        const input = page.locator('#query');
        await input.fill(spec.query);
        await input.press('Enter');
        assert.equal(await page.locator('#results article').count(), 1);
      };
      for (const [mode, button] of [['full', '#print'], ['compact', '#print-compact']]) {
        await findNotice();
        await page.locator(button).click();
        assert.equal(await page.locator('#print-sheet article').count(), 1);
        await pdf(spec.label + '-search-' + mode, spec.title, spec.citations);
      }
      await findNotice();
      const result = page.locator('#results article');
      const target = spec.path + '#' + spec.id;
      const anchor = result.locator(`a[href$="#${spec.id}"]`).first();
      const href = new URL(await anchor.getAttribute('href'), origin);
      assert.equal(href.pathname + href.hash, target);
      await open(target);
      const notice = page.locator('#' + spec.id);
      assert.equal(await notice.count(), 1);
      const text = normalize(await notice.innerText());
      for (const detail of spec.details) assert.match(text, detail);
      const firstLink = notice.getByRole('link').first();
      await firstLink.focus();
      assert(await firstLink.evaluate(el => el.matches(':focus-visible')));
      await page.keyboard.press('Tab');
      assert(await notice.getByRole('link').nth(1).evaluate(el => el.matches(':focus')));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
      await notice.screenshot({ path: join(output, spec.label + '.png') });
      await pdf(spec.label, spec.title, spec.citations);
    });
  }
  assert([...runs.values()].every(status => status === 'PASS'), 'One or more focused website bundle checks failed');
} finally {
  writeFileSync(join(output, 'results.json'), JSON.stringify({
    revision: process.env.GITHUB_SHA, browser: browser?.version(), cases: Object.fromEntries(runs),
  }, null, 2));
  await browser?.close();
  server.kill();
}
