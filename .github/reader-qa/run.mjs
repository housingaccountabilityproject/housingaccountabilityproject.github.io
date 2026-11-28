import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync, spawn} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {createRequire} from 'node:module';
import {checkEvidence, checkNegativeControls} from './assertions.mjs';

const [fixturePath, candidatePath, outputPath, artifactPath] = process.argv.slice(2).map(path => resolve(path));
const {chromium} = createRequire(join(candidatePath, 'package.json'))('playwright');
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
const git = (...args) => execFileSync('git', args, {cwd:candidatePath, encoding:'utf8'}).trim();
assert.equal(git('rev-parse','HEAD^{tree}'), fixture.tree);
git('merge-base','--is-ancestor',fixture.base,'HEAD');
await mkdir(artifactPath,{recursive:true});

const server = spawn('python3',['-m','http.server','8819','--bind','127.0.0.1','--directory',outputPath],{stdio:'ignore'});
const origin = 'http://127.0.0.1:8819';
const receipt = {tree:fixture.tree, contentCommit:git('rev-parse','HEAD'),
  testMerge:process.env.GITHUB_SHA, prHead:process.env.HAP_PR_HEAD, items:{}};
let browser;
try {
  let ready = false;
  for (let attempt=0; attempt<40; attempt++) {
    try {ready = (await fetch(origin)).ok;} catch {}
    if (ready) break;
    await new Promise(wait=>setTimeout(wait,100));
  }
  assert(ready,'Production-equivalent output server did not start');
  browser = await chromium.launch({headless:true});
  const context = await browser.newContext({viewport:{width:390,height:844},timezoneId:'America/Phoenix'});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());

  for (const [id,item] of Object.entries(fixture.items)) {
    const page = await context.newPage();
    try {
      const target = new URL(item.page,origin+'/');
      let printScope;
      if (item.archive) {
        await page.goto(origin+'/'+item.archive);
        await page.locator(`a.updates-read[href="${item.page}"]`).click();
        await page.waitForURL(target.href);
        await page.locator('#updates-print').waitFor({state:'visible'});
      } else if (item.record) {
        await page.goto(origin+'/phoenix/search.html');
        await page.locator(`[data-category="${item.category}"]`).click();
        const recordId = target.hash.slice(1);
        await page.locator('#query').fill(recordId);
        await page.locator('#query').press('Enter');
        const card = page.locator(`#results [data-record-key="${item.key}"]`);
        await card.locator('summary').click();
        checkEvidence(item, await snapshot(card), 'browser');
        const result = new URL(await card.locator('a.record-id').getAttribute('href'),origin);
        assert(['housingaccountabilityproject.org','housingaccountabilityproject.github.io'].includes(result.hostname));
        assert.equal(result.pathname+result.hash,target.pathname+target.hash);
        await page.goto(origin+result.pathname+result.hash);
        checkEvidence(item, await snapshot(page.locator(target.hash)), 'browser');
        await page.goto(origin+'/'+item.record);
        await page.locator('#record-query').fill(recordId);
        await page.locator(target.hash).waitFor({state:'visible'});
        const packet = new URL(item.links[0].href);
        packet.hash = '';
        const response = await fetch(packet,{signal:AbortSignal.timeout(25_000)});
        assert(response.ok,'November packet download failed');
        assert.equal(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'),item.packet_sha256);
        printScope = '#search-print-output';

      } else {
        await page.goto(target.href);
      }
      const visibleRecord = page.locator(target.hash);
      await visibleRecord.waitFor({state:'visible'});
      const evidence = await snapshot(visibleRecord);
      checkEvidence(item,evidence,'browser');
      checkNegativeControls(item,evidence,'browser');
      if (printScope) {
        await page.evaluate(() => {window.print=()=>window.dispatchEvent(new Event('beforeprint'));});
        await page.getByRole('button',{name:'Print search results',exact:true}).click();
        await page.emulateMedia({media:'print'});
        await page.locator(printScope).waitFor({state:'visible'});
        checkEvidence(item,await snapshot(page.locator(printScope)),'browser');
      }
      const pdf = join(artifactPath,id+'.pdf');
      await page.pdf({path:pdf,format:'Letter',printBackground:false});
      const audit = JSON.parse(execFileSync('python3',[join(candidatePath,'scripts/read-test-pdf.py'),'audit',pdf],{encoding:'utf8',maxBuffer:20*1024*1024}));
      const rendered = {text:audit.pages.map(page=>page.text).join(' '),
        links:audit.pages.flatMap(page=>page.links.map(link=>({href:link.uri})))};
      checkEvidence(item,rendered,'pdf');
      checkNegativeControls(item,rendered,'pdf');
      receipt.items[id] = {status:'PASS', pdf:id+'.pdf', negativeControls:'missing and wrong wording, each wrong destination'};
    } catch (error) {
      receipt.items[id] = {status:'FAIL',error:String(error)};
      console.error(id,error);
      process.exitCode=1;
    } finally {await page.close();}
  }
} finally {
  await writeFile(join(artifactPath,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
  await browser?.close();
  server.kill();
}

async function snapshot(scope) {
  return scope.evaluate(element=>({
    text:element.innerText,
    links:[...element.querySelectorAll('a[href]')].map(link=>({label:link.textContent,href:link.href})),
  }));
}
