import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { execPDF } from '../../scripts/pdf-tools.mjs';

const [built, output] = process.argv.slice(2);
assert(built && output);
mkdirSync(output, { recursive:true });
const title = 'HUD funding timeline: What happened and when';
const intro = 'This timeline separates what the courts ordered, what the parties asked for, what HUD announced, and what records show about local submissions. Neither a request to the court nor a scheduled award date shows that HUD actually awarded funding.';
const notice = 'HAP independently verified in the Rhode Island district court’s docket that the defendants filed a notice of appeal in State of Washington v. HUD on November 30 (No. 1:26-cv-00439, ECF 65). The notice was a filing, not an appellate ruling.';
const order = 'HAP independently verified the district court’s November 30 text order in the Washington case docket. Pending a ruling on the defendants’ stay motion, the order paused the December 1 deadline for Tier 1 awards and the December 1 close of Tier 2 resubmissions. It did not prevent HUD from making Tier 1 awards on or after December 1. The order set December 2 for the plaintiffs’ response and December 4 for the defendants’ reply. The order did not announce any awards or set new dates for those two deadlines.';
const dec4 = 'The U.S. District Court for the District of Rhode Island denied HUD’s motion to stay its November 20 order. It directed HUD to make Tier 1 awards by December 11 without applying any vacated provision, and only to projects their local Continuums of Care ranked in Tier 1. Any remaining funds are to be awarded through a new Tier 2 competition. HUD must file a Tier 1 compliance report by December 8 describing the steps taken and attaching written guidance or instructions issued to staff. HUD must publish the new Tier 2 competition terms by January 5, 2027, after which Continuums of Care have 60 days to submit applications. The order set no fixed date for Tier 2 awards. HUD must file status reports every 30 days until those awards, including a projected award date, and a final compliance report within 30 days after making them.';
const dec7 = 'On December 7, the First Circuit temporarily paused the district court’s December 11 deadline for HUD’s Tier 1 awards until December 23 while it considers HUD’s emergency motion. The rest of the injunction was unchanged. December 23 is the end of the temporary pause, not an announced award date.';
const dec8 = 'HUD told the district court that it formed a team to review previously rejected Continuum of Care applications and began updating their status in its application system so those reviews could proceed. HUD said revisions to the Tier 2 funding notice were still under review. The filing did not announce awards or change the court’s schedule.';
const dec8Source = 'https://storage.courtlistener.com/recap/gov.uscourts.rid.62569/gov.uscourts.rid.62569.68.1.pdf#page=4';
const gov = 'https://www.govinfo.gov/content/pkg/USCOURTS-rid-1_26-cv-00439/pdf/USCOURTS-rid-1_26-cv-00439-1.pdf';
const recap = n => `https://storage.courtlistener.com/recap/gov.uscourts.rid.62569/gov.uscourts.rid.62569.${n}.0.pdf`;
const motion = 'https://content.govdelivery.com/attachments/USHUDOPA/2026/12/01/file_attachments/3877057/NAEH%20v.%20HUD%20%26%20Wash.%20v.%20HUD%20%28CA1%29%20-%20HUD%20Emergency%20Stay%20Motion%20%28FILED%2026-2354%29.pdf';
const entries = [
  ['nov20-ruling','November 20, 2026 | The court ruled on the grant rules.',[gov+'#page=14',gov]],
  ['nov23-orders','November 23, 2026 | The court set aside the separate judgments.',[]],
  ['nov24-plaintiffs-request','November 24, 2026 | The groups that sued asked for more time.',[recap(51),'https://www.hud.gov/hud-partners/coc-program-competition']],
  ['nov24-hud-response','November 24, 2026 | HUD asked to replace the deadlines.',[recap(52)]],
  ['nov25-stay-request','November 25, 2026 | HUD asked to pause the Tier 1 award deadline.',[recap(54)+'#page=2']],
  ['nov29-research-note','November 29, 2026 | Research note.',[]],
  ['nov30-national-alliance-appeal','November 30, 2026 | National Alliance case: Notice of appeal filed.',[recap(58)+'#page=1']],
  ['nov30-washington-appeal','November 30, 2026 | Washington case: Notice of appeal filed.',['https://ecf.rid.uscourts.gov/doc1/16112589407?caseid=62592&de_seq_num=243']],
  ['nov30-text-order','November 30, 2026 | District court temporarily paused two deadlines.',['https://ecf.rid.uscourts.gov/']],
  ['dec1-first-circuit-motion','December 1, 2026 | HUD asked the First Circuit for a stay.',['#dec7-first-circuit-order',motion+'#page=1',motion+'#page=11']],
  ['dec4-order','December 4, 2026 | District court denied HUD’s stay request and revised the funding schedule.',['https://cases.justia.com/federal/district-courts/rhode-island/ridce/1%3A2026cv00439/62592/70/0.pdf']],
  ['dec7-first-circuit-order','December 7, 2026 | First Circuit temporarily paused the Tier 1 award deadline.',[recap(67)+'#page=2']],
  ['dec8-hud-compliance-report','December 8, 2026 | HUD reports steps to review previously rejected applications',[dec8Source]],
];
entries.push(['dec21-first-circuit-order','December 21, 2026 | First Circuit denied a stay and vacated its administrative pause.',['https://democracyforward.org/wp-content/uploads/2026/12/NAEH-v-HUD-2026.12.21-Order-denying-stay.pdf#page=2']]);
const supremeCourt = 'https://www.supremecourt.gov/docket/docketfiles/html/public/26a921.html';
const dec28 = 'HUD and the other applicants asked for a stay pending appeal. Justice Jackson requested a response by January 4, 2027, at noon Tucson time. The docket checked January 1 showed no ruling on the request. The application does not establish a local grant award or payment.';
entries.push(['dec28-supreme-court-application','December 28, 2026 | HUD asks the Supreme Court for a stay.',[supremeCourt]]);
const oldAnchors = ['main','what-happened','sources','latest-record-check','latest-record-check-heading','timeline','nov23-orders','nov25-stay-request','funding-process','funding-set-aside','arguments','arizona','next','tucson-pima','phoenix-maricopa','dec7-first-circuit-order','dec8-hud-compliance-report'];
const path = '/hud-coc-funding-court-tracker.html';
const server = spawn('python3', ['-u','-m','http.server','0','--bind','127.0.0.1','--directory',built], {stdio:['ignore','pipe','inherit']});
const cases = {};
let browser;
const clean = s => s.replace(/\s+/g,' ').trim();
try {
  const [line] = await once(server.stdout,'data');
  const port = String(line).match(/port (\d+)/)?.[1];
  assert(port, String(line));
  const origin = 'http://127.0.0.1:' + port;
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const open = async suffix => {
    await page.goto('about:blank');
    const response = await page.goto(origin + path + suffix);
    assert(response && response.ok(), suffix);
  };
  const run = async (id, check) => { cases[id]='FAIL'; await check(); cases[id]='PASS'; };
  for (const width of [320,390,1280]) {
    await page.setViewportSize({width,height:850});
    await run(`timeline-${width}`, async () => {
      await open('');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1));
      const timeline=page.locator('#timeline');
      assert.equal(await timeline.count(),1);
      assert.equal(await timeline.locator('h2').innerText(),title);
      assert.equal(await timeline.locator('h2 + p').innerText(),intro);
      assert.equal(await page.getByText(title,{exact:true}).count(),1);
      assert.deepEqual(await timeline.locator('ol.entries > li').evaluateAll(nodes=>nodes.map(n=>n.id)),entries.map(e=>e[0]));
      for (const [id,heading,urls] of entries) {
        const entry=page.locator('#'+id);
        assert.equal(await entry.locator('h3').innerText(),heading);
        assert.deepEqual(await entry.locator('a').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),urls,id);
        assert.match(await entry.locator('p.small').innerText(),/^Source: /);
      }
      assert.equal(await page.locator('#nov30-washington-appeal > p').first().innerText(),notice);
      assert.equal(await page.locator('#nov30-text-order > p').first().innerText(),order);
      assert.equal(await page.locator('#nov30-text-order a').innerText(),'Find the docket entry in PACER');
      assert.equal(await page.locator('#latest-record-check-heading').innerText(),'Latest record check · January 1, 2027');
      assert.equal(await page.locator('#dec28-supreme-court-application > p').first().innerText(),dec28);
      assert.equal(await page.locator('#dec28-supreme-court-application').getAttribute('data-timeline-kind'),'action');
      assert.equal(await page.locator('#latest-record-check a').first().getAttribute('href'),supremeCourt);
      assert.match(await page.locator('#latest-record-check').innerText(),/response deadline, not a ruling on the request/);
      assert.match(await page.locator('#latest-record-check').innerText(),/December 4 schedule/);
      assert.equal(await page.locator('#dec4-order > p').first().innerText(),dec4);
      assert.equal(await page.locator('#dec4-order a').getAttribute('href'),entries.find(([id])=>id==='dec4-order')[2][0]);
      assert.equal(await page.locator('#dec7-first-circuit-order > p').first().innerText(),dec7);
      assert.equal(await page.locator('#latest-record-check a[href="#dec7-first-circuit-order"]').count(),2);
      assert.equal(await page.locator('#nov29-research-note').getAttribute('data-timeline-kind'),'research-note');
      assert.match(await page.locator('#nov20-ruling').innerText(),/Historical November 20 schedule/);
      assert.equal(await page.locator('#dec1-first-circuit-motion a[href="#dec7-first-circuit-order"]').count(),1);
      assert.equal(await page.locator('#dec8-hud-compliance-report > p').first().innerText(),dec8);
      const summary=page.locator('#latest-record-check');
      assert.equal(await summary.locator('a[href="#dec8-hud-compliance-report"]').count(),1);
      assert.match(await summary.innerText(),/On December 2, HAP independently verified/);
      for (const label of ['Filings','Court rulings','HUD instructions','Local submissions']) assert.equal(await summary.locator('dt').filter({hasText:label}).count(),1);
      for (const gap of ['later implementation instructions','AZ-501','AZ-502']) assert((await summary.innerText()).includes(gap));
      assert(!(await summary.innerText()).includes(order));
      assert(await page.evaluate(()=>document.querySelector('#latest-record-check').compareDocumentPosition(document.querySelector('#timeline')) & Node.DOCUMENT_POSITION_FOLLOWING));
      const pageText=await page.locator('main').innerText();
      for (const stale of ['We have not independently verified the November 30 order’s text','We could not verify its text or effect on deadlines']) assert(!pageText.includes(stale));
      assert(!/Transaction Receipt|PACER Login|libfile_|file_00000000|sandbox:|\/workspace\/scratch\//.test(await page.content()));
    });
    for (const id of new Set([...oldAnchors,...entries.map(e=>e[0])])) await run(`bookmark-${width}-${id}`, async () => {
      await open('#'+id);
      assert.equal(await page.evaluate(()=>location.hash),'#'+id);
      const target=page.locator('#'+id);
      assert.equal(await target.count(),1);
      const bounds=await target.boundingBox();
      assert(bounds && bounds.y>=-1 && bounds.y<850,`Anchor ${id} must land in view`);
      if (id==='nov25-stay-request') assert.equal(await target.locator('h3').innerText(),entries[4][1]);
    });
  }
  await run('tracker-print',async()=>{
    await open('');
    const pdf=join(output,'tracker-timeline.pdf');
    await page.pdf({path:pdf,format:'Letter',printBackground:true});
    const text=clean(execPDF('pdftotext',[pdf,'-'],{encoding:'utf8'}));
    for (const [,heading] of entries) assert(text.includes(heading),heading);
    assert(text.includes(dec28)); assert(text.includes(dec7)); assert(text.includes(dec8)); assert(text.includes(notice)); assert(text.includes(order)); assert(text.includes(intro));
    const annotations=execPDF('pdfinfo',['-url',pdf],{encoding:'utf8'});
    for (const url of [supremeCourt,recap(54)+'#page=2',recap(58)+'#page=1',recap(67)+'#page=2',dec8Source,'https://ecf.rid.uscourts.gov/','https://cases.justia.com/federal/district-courts/rhode-island/ridce/1%3A2026cv00439/62592/70/0.pdf']) assert(annotations.includes(url),url);
  });
} finally {
  writeFileSync(join(output,'results.json'),JSON.stringify({revision:process.env.GITHUB_SHA,chromium:browser?.version(),cases},null,2));
  await browser?.close(); server.kill();
}
