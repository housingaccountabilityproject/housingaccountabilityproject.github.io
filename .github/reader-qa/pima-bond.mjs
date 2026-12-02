import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {mkdirSync, realpathSync, writeFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const checkout = fileURLToPath(new URL('../../', import.meta.url));
const built = realpathSync(process.argv[2]);
const output = resolve(process.argv[3]);
assert(relative(checkout, built).startsWith('..'), 'Serve the output outside the checkout');
mkdirSync(output, {recursive: true});
const article = 'pima-mortgage-revenue-bonds-2026-11-24';
const path = 'research-updates.html#' + article;
const citation = 'https://pima.legistar.com/LegislationDetail.aspx?GUID=95BCD351-1FDC-4FDF-ACBF-F24B96214E15&ID=8327138';
const wording = [
  'Pima County authorizes up to $26 million in mortgage revenue bonds',
  'Board action: November 24, 2026.',
  'On Nov. 24, 2026, the Pima County Board of Supervisors approved Resolution 2026-71, authorizing the county’s Industrial Development Authority to issue up to $26 million in Series 2026A single-family mortgage revenue bonds. The county record confirms the authorization. It does not show whether the bonds were issued, funds were spent, or any households received loans.',
  'Source: Pima County Board of Supervisors, File 21039',
];

const server = spawn('python3', ['-u','-m','http.server','0','--bind','127.0.0.1','--directory',built], {stdio:['ignore','pipe','inherit']});
let browser;
try {
  const port = await new Promise((ok,fail) => {
    server.once('error', fail);
    server.stdout.once('data', line => {
      const port = String(line).match(/port (\d+)/);
      if (port) ok(port[1]); else fail(new Error(String(line)));
    });
  });
  const origin = 'http://127.0.0.1:' + port + '/';
  browser = await chromium.launch({headless:true, ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {})});
  for (const width of [390,1280]) {
    const page = await browser.newPage({viewport:{width,height:844}});
    await page.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    await page.goto(origin + 'research-updates.html');
    const bondSummary = page.locator('[data-update-summary] h2 a').nth(1);
    assert.equal(await bondSummary.getAttribute('href'),path);
    await bondSummary.click();
    await page.waitForFunction(id => document.activeElement?.id === id, article);
    const card = page.locator('#'+article);
    assert(await card.isVisible());
    assert.deepEqual(await card.locator(':scope > h2, :scope > p').allTextContents(), wording);
    assert.deepEqual(await card.locator('a').evaluateAll(links => links.map(a=>a.href)), [citation]);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth + 1));
    if (width === 1280) {
      const pdf = join(output, 'file-21039.pdf');
      await page.pdf({path:pdf,format:'Letter',printBackground:false,displayHeaderFooter:false});
      const inspect = `
import json, sys, re, unicodedata
import pymupdf
path, words_json, target = sys.argv[1:]
expected = json.loads(words_json)
normalize = lambda s: ''.join(unicodedata.normalize('NFKC', s).split())
with pymupdf.open(path) as doc:
    assert len(doc) == 1, 'Unexpected print scope'
    page = doc[0]
    text = normalize(page.get_text(sort=True))
    offset = 0
    for phrase in expected:
        offset = text.index(normalize(phrase), offset) + len(normalize(phrase))
    assert 'P-CHIPapplicants' not in text
    label = page.search_for('File 21039')
    assert label and any(link.get('uri') == target and any((link['from'] & box).get_area() > 0 for box in label) for link in page.get_links())
    assert all(page.rect.contains(pymupdf.Rect(*w[:4])) for w in page.get_text('words'))
`;
      execFileSync('python3',['-c',inspect,pdf,JSON.stringify(wording),citation]);
    }
    await page.goto(origin+'search-all.html');
    await page.locator('#search-category').selectOption('Updates');
    await page.locator('#site-query').fill('File 21039');
    await page.locator('#site-search-form').getByRole('button',{name:'Search',exact:true}).click();
    const result = page.locator('#search-results article h2 a');
    await result.first().waitFor();
    assert.deepEqual(await result.evaluateAll(links=>links.map(a=>a.getAttribute('href'))),[path]);
    await page.goto(origin+'search.html');
    await page.locator('[data-category="sources"]').click();
    for (const [workbook, website, original] of [
      ['SRC-262','SRC-126',citation],
      ['SRC-263','SRC-127','https://stifelinstitutional.com/wp-content/uploads/static-data/forward-calendar/F061EA5A-0059-4C10-B16E-BCEEE2B53A45.pdf'],
    ]) {
      for (const alias of [workbook, website]) {
        await page.locator('#query').fill(alias);
        const idLink = page.locator('#results a.record-id');
        assert.deepEqual(await idLink.allTextContents(),[website]);
        const evidence = 'evidence.html#'+website.toLowerCase();
        assert.equal(await idLink.getAttribute('href'),'https://housingaccountabilityproject.org/'+evidence);
        assert.equal(await page.locator('#results .card-actions a').first().getAttribute('href'),original);
      }
      const evidencePage = await browser.newPage({viewport:{width,height:844}});
      await evidencePage.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
      await evidencePage.goto(origin+'evidence.html#'+website.toLowerCase());
      const row=evidencePage.locator('#'+website.toLowerCase());
      await row.waitFor({state:'visible'});
      assert((await row.textContent()).includes(workbook));
      assert.equal(await row.locator('a').last().getAttribute('href'),original);
      await evidencePage.close();
    }
    await page.close();
  }
  const nojs = await browser.newPage({javaScriptEnabled:false});
  await nojs.goto(origin+path);
  assert.deepEqual(await nojs.locator('#'+article+' > h2, #'+article+' > p').allTextContents(),wording);
  assert(await nojs.locator('#'+article).isVisible());
  writeFileSync(join(output,'receipt.json'),JSON.stringify({revision:process.env.GITHUB_SHA || null,article,citation,widths:[390,1280],pdf:'file-21039.pdf',nojs:true,sourceAliases:['SRC-262','SRC-263','SRC-126','SRC-127']},null,2));
} finally {
  await browser?.close();
  server.kill();
}
