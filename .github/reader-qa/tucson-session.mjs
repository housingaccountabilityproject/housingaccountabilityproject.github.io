import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { execPDF } from '../../scripts/pdf-tools.mjs';

const [built, output] = process.argv.slice(2);
assert(built && output);
const { destination, notice, control } = JSON.parse(
  readFileSync(new URL('./tucson-session.json', import.meta.url)));
const target = new URL(destination);
mkdirSync(output, { recursive: true });
const receipt = Object.fromEntries(['search', 'pdf', 'historical'].map(key => [key, 'NOT RUN']));
const server = spawn('python3', ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1',
  '--directory', built], { stdio: ['ignore', 'pipe', 'inherit'] });
let browser;
let active = 'search';
const normalize = value => value.replace(/\s+/g, ' ').trim();

try {
  const [line] = await once(server.stdout, 'data');
  const port = String(line).match(/port (\d+)/)?.[1];
  assert(port, String(line));
  const origin = 'http://127.0.0.1:' + port;
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const query = page.getByLabel('Search Tucson & Pima County research', { exact: true });
  const submit = async spec => {
    await query.fill(spec.query);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const link = page.locator('#search-results').getByRole('link', { name: spec.title, exact: true });
    assert.equal(await link.count(), 1);
    assert.equal(new URL(await link.getAttribute('href'), destination).href, destination);
    const card = link.locator('xpath=ancestor::article[1]');
    assert.equal(await card.locator('.result-caution').count(), Number(spec.historical));
    return link;
  };
  const previewAndPDF = async (spec, name) => {
    await page.getByRole('button', { name: 'Preview print results', exact: true }).click();
    const preview = page.locator('#search-print-output');
    assert(await preview.isVisible());
    // The preview adds the URL as CSS-generated text to the link's accessible name.
    const link = preview.locator(`a[href=${JSON.stringify(destination)}]`);
    assert.equal(await link.count(), 1);
    assert.equal(await link.textContent(), spec.title);
    const previewCard = link.locator('xpath=ancestor::article[1]');
    assert.equal(await previewCard.locator('.result-caution').count(), Number(spec.historical));
    assert(normalize(await previewCard.textContent()).includes(spec.text));
    await page.getByRole('button', { name: 'Return to results' }).click();
    assert.equal(await query.inputValue(), spec.query);
    assert.equal(await preview.count(), 0);
    await page.getByRole('button', { name: 'Preview print results', exact: true }).click();
    const path = join(output, name + '.pdf');
    await page.pdf({ path, format: 'Letter', tagged: true });
    const audit = JSON.parse(execPDF('audit', [path], { encoding: 'utf8' }));
    const pdfText = normalize(audit.pages.map(sheet => sheet.text).join(' '));
    assert(pdfText.includes(spec.title));
    assert(pdfText.includes(spec.text));
    assert.equal(pdfText.includes('Historical entry.'), spec.historical);
    assert(audit.pages.flatMap(sheet => sheet.links).some(link => link.uri === destination));
  };

  await page.goto(origin + '/search-all.html');
  const link = await submit(notice);
  assert.equal(await page.locator('#search-results article').count(), 1);
  await link.click();
  assert.equal(new URL(page.url()).pathname + new URL(page.url()).hash, target.pathname + target.hash);
  assert.equal(await page.locator(target.hash).count(), 1);
  receipt.search = 'PASS';
  active = 'pdf';
  await page.goto(origin + '/search-all.html');
  await submit(notice);
  await previewAndPDF(notice, 'dated-notice');
  receipt.pdf = 'PASS';
  active = 'historical';
  await page.goto(origin + '/search-all.html');
  await submit(control);
  await previewAndPDF(control, 'historical-control');
  receipt.historical = 'PASS';
} catch (error) {
  receipt[active] = 'FAIL';
  throw error;
} finally {
  writeFileSync(join(output, 'results.json'), JSON.stringify({ revision: process.env.GITHUB_SHA, ...receipt }, null, 2));
  await browser?.close();
  server.kill();
}
