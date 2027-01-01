import { execPDF } from '../../scripts/pdf-tools.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { verifyPhoenixFundingScopeInCi } from './phoenix-funding-scope.mjs';
import { decemberAdditions, decemberCoreCount as preDec29CoreCount, verifyDecemberInventory } from './dec22-approved-inventory.mjs';
import { verifyPITPrintGraphics } from './pit-print-graphics.mjs';
import { verifyWordingSearch } from './wording-transition.mjs';
import { verifyJanuarySearch } from './january-transition.mjs';
import { verifyLegacySearch } from './january-legacy.mjs';


const dec29Bytes=readFileSync(new URL('./dec29-search-fixture.json',import.meta.url));
assert.equal(createHash('sha256').update(dec29Bytes).digest('hex'),'69daf341a2fc71f90a5fdbd3a55cc6bdc3bef1fb59cc501392f4446c68b88143','exact independently reviewed December 29 Search fixture');
const dec29=JSON.parse(dec29Bytes);
assert.equal(preDec29CoreCount+45,dec29.core);
const post212Bytes=readFileSync(new URL('./post212-search-fixture.json',import.meta.url));
assert.equal(createHash('sha256').update(post212Bytes).digest('hex'),'521a9bce489e35858d56e175a6abd09fca887412180d72051bfb305858ea6c9a','exact post-212 Search fixture');
const post212=JSON.parse(post212Bytes);
assert.equal(dec29.core+38,post212.core);
assert.equal(post212.core+27,2470);
const decemberCoreCount=post212.core+27+50;
assert.equal(decemberCoreCount,2520);
const januaryCoreCount=decemberCoreCount+3;
assert.deepEqual(post212.tucsonHouseIds.filter(id=>dec29.tucsonHouseIds.includes(id)),dec29.tucsonHouseIds,
  'retained December 29 Tucson House matches in reviewed order');
// Exact ranked additions from the reviewed card fields, before inserting passage F-012.
// The pinned predecessor supplies every unchanged position, including all historical matches.
const tucsonHouseIds=[...post212.tucsonHouseIds];
for (const [position,id] of [
  [7,'TUC-P33-HABITAT-PIMA-HOME-REPAIR-CDBG'],
  [9,'S9-PH-TUCSON'],
  [13,'TUC-PROP-CAPER-PY2022-SHELTER-5190'],
  [17,'TUC-P33-CITY-CAPER-PY21-23-CDBG-ACTIVITY'],
  [18,'TUC-P33-CITY-HOME-HISTORICAL-IDIS'],
  [28,'SRC-D23-HTFQ1'],
  [42,'AZ-S9-VMS-CY2025'],
  [44,'emery-park-place'],
  [49,'TUC-P33-HISTORIC-RENTAL-BOND-HOME'],
  [56,'TUC-P33-MARIST-RIONUEVO-ACQUISITION'],
  [63,'TUC-PROP-OPCS-VETERANS-PERMITS-2026'],
  [75,'TUC-P29-PIMA-HOUSING-FUNDS-FY26-DRAFT'],
  [77,'TUC-P33-NSP2-ACQUISITION-REHAB-LANDBANK'],
]) tucsonHouseIds.splice(position,0,id);
assert.deepEqual(tucsonHouseIds.filter(id=>post212.tucsonHouseIds.includes(id)),post212.tucsonHouseIds);
assert.equal(createHash('sha256').update(JSON.stringify(tucsonHouseIds)).digest('hex'),
  '10b7f44701d962b2b93207d0ba6b0faa7026e3e8c70abd75c54f3b61e34d2e70','exact post-213 Tucson House order');
// Verify the reviewed Q1 legacy sections before projecting the unchanged historical
// destination fixture. These are section URLs, not six new Unified Search identities.
function verifyQ1LegacySections(current) {
  const reviewed = new Map([
  [
    "funding-explorer.html#adoh-q1-title-tucson",
    "763a0dadb92b02f630c260bdc67819c59283f29e2f5425a6931c225dd829a52e"
  ],
  [
    "funding-explorer.html#adoh-q1-2027-tucson",
    "87ad78c788c3cf46ecc0c2387ec3d1279a677df62b1e680b2eeb3863062513de"
  ],
  [
    "funding-explorer.html#TUC-D23-HTFQ1-917-26",
    "e0b11f6f6a23e3b96bb6e1cbf85b3e64920ae3544d56acc6c9171bed0acfa12a"
  ],
  [
    "funding-explorer.html#TUC-D23-HTFQ1-920-24",
    "cf9a5c92d910b4c3988d2e813c10e4e4e93788f70add78c55028d9194263c52a"
  ],
  [
    "funding-explorer.html#TUC-D23-HTFQ1-925-24",
    "fa82eda2167108b9e17c18591ff816ec26ed419c3dbed9a92959abd905f17606"
  ],
  [
    "funding-explorer.html#SRC-D23-HTFQ1",
    "6b58336ef9b6b2d896f216fa429ac2fc719440760233954d7aeec8692d8e79c4"
  ]
]);
  assert.equal(current.records.length,649,'current legacy section count');
  assert.equal(new Set(current.records.map(r=>r.url)).size,643,'current unique legacy destinations');
  assert.equal(current.coverage.length,14);
  assert.equal(new Set(current.coverage.map(r=>r.page)).size,14);
  for(const {page,records} of current.coverage)
    assert.equal(current.records.filter(r=>r.url.split('#')[0]===page).length,records,page);
  for(const [url,digest] of reviewed) {
    const matches=current.records.filter(r=>r.url===url);
    assert.equal(matches.length,1,'one reviewed legacy section: '+url);
    assert.equal(createHash('sha256').update(JSON.stringify(matches[0])).digest('hex'),digest,
      'exact reviewed legacy section, facts and qualifications: '+url);
  }
  return {...current,
    records:current.records.filter(r=>!reviewed.has(r.url)),
    coverage:current.coverage.map(row=>({...row,records:row.records-
      [...reviewed.keys()].filter(url=>url.split('#')[0]===row.page).length})),
  };
}

const site = 'https://housingaccountabilityproject.org';
const manorDestination = site+'/phoenix/records.html#PHX-WEB-028';
const expectedManorMatches = [
  {key:'phoenix:phoenix:PHX-WEB-028', destination:manorDestination, crossReference:false},
  {key:'phoenix:phoenix:source-PHX-R4-001', destination:site+'/phoenix/records.html#source-PHX-R4-001', crossReference:true},
  {key:'phoenix:phoenix:source-PHX-R4-002', destination:site+'/phoenix/records.html#source-PHX-R4-002', crossReference:true},
  {key:'phoenix:phoenix:project-counts-and-shelter-funding', destination:site+'/phoenix/index.html#project-counts-and-shelter-funding', crossReference:true},
  {key:'phoenix:project-phoenix-manor', destination:site+'/phoenix/projects.html#project-phoenix-manor', crossReference:true},
];

// Pin the visible facts and qualifications separately from the exact public URL.
// Loan ceilings and recipient-reported Treasury amounts are not HOME draws.
const pool = '2021 HOME funds and a forward allocation of 2022 HOME funds';
const agenda = 'https://www.phoenix.gov/content/dam/phoenix/cityclerksite/city-council-meeting-files/2022/4-20-22%20formal%20agenda-final.pdf';
const audit = 'https://www.azauditor.gov/sites/default/files/2026-10/26-118_Report.pdf';
const falcon = 'https://www.phoenix.gov/content/dam/phoenix/cityclerksite/city-council-meeting-files/2023/6-14-23%20formal%20minutes.pdf#page=82';
const reviewed = [
  {id:'PHX-WEB-039', sources:[agenda,audit], facts:[
    'authorizing up to $1 million in federal HOME loan funds for Garfield Veterans Housing II',
    'Council report says '+pool+' were available to the call-for-interest round',
    'does not establish which year funded Garfield II or any split, draw, payment, or agreement term',
    'Auditor General separately lists Garfield Veterans Housing II, LLC for a 2022 federal LIHTC award',
    'tax-credit award is not HOME spending or equity received',
  ]},
  {id:'PHX-WEB-040', sources:[falcon,audit], facts:[
    'authorizing up to $1,034,346 in federal HOME loan funds for Residences at Falcon Park',
    'Council report identifies FY2022 HOME funds and a forward allocation of FY2023 HOME funds as available to the round',
    'not as proof of this project’s draw or agreement term',
    'Auditor General report 26-118 separately lists Residences at Falcon Park / Falon Park, LLC for a 2022 4% LIHTC award',
    'actual HOME funding year remains unestablished', 'separate LIHTC award is not project spending',
  ]},
  {id:'PHX-WEB-043', sources:[agenda], facts:[
    '$1,600,000.00 in cumulative obligations and $1,600,000.00 in cumulative recipient-reported expenditures through March 31, 2026',
    'Council context: item 44 identifies '+pool+' available to the call-for-interest round',
    'does not show which pool funded Ascent/Pueblo or its draw, split, or payment',
  ]},
  {id:'PHX-WEB-049', sources:[agenda], facts:[
    '$6,000,000.00 in cumulative obligations and $6,000,000.00 in cumulative recipient-reported expenditures through March 31, 2026',
    'Council context: item 41 identifies '+pool+' available to the call-for-interest round for Bret Tarver Terrace / UMOM Housing 9 LLC',
    'County project crosswalk ties this to La Esperanza Terrace',
    'pool labels do not establish the project’s actual HOME year, draw, split, or payment',
  ]},
];

// Nine reviewed Phoenix public findings added after the 749ab1e index baseline.
const cleanupPhoenixIds = [
  'PHX-WEB-041','PHX-WEB-042','PHX-WEB-044','PHX-WEB-045','PHX-WEB-046',
  'PHX-WEB-047','PHX-WEB-048','PHX-WEB-050','PHX-WEB-051',
];

// Verify every placement from the funding expansion before applying the
// unchanged preservation checks to the earlier index.
const reviewedFundingKeys = new Set();
for(const scope of ['tucson','phoenix']){
  const register=JSON.parse(readFileSync(new URL('../../_data/'+scope+'_funding.json',import.meta.url)));
  const entries=(register.records||register.rows).filter(row=>row.reviewBatch==='funding-20261215');
  assert.equal(entries.length,scope==='tucson'?64:116);
  for(const row of entries) {
    const key=scope==='tucson'?'tucson:tucson:funding-explorer.html#'+row.id.toLowerCase():'phoenix:'+row.id;
    reviewedFundingKeys.add(key);
    reviewedFundingKeys.add(scope+':'+(row.source||row.citations[0].source));
  }
}
assert.equal(reviewedFundingKeys.size,259,'180 funding rows and 79 regional source placements');

// Dec. 16–17 added 45 placements. The two state shelter placements now
// share one canonical key. Check its Phoenix bookmark before reconstructing
// the old inventory in memory for the original hashes, including SRC-328.
const dec16Funding = Object.keys(JSON.parse(readFileSync(
  new URL('../../_data/dec16_record_links.json',import.meta.url))).records);
const decemberIds = new Set([
  ...dec16Funding, 'PHX-ON-PROJECT-067', 'SRC-D16-CAPER2019', 'SRC-D16-AFR2020',
  'SRC-D16-SHTF2627', 'SRC-D16-LIHTC2026', 'SRC-D16-HTFQ3',
  'FQ-035', 'SRC-FM17-PHA59', 'PHX-FM17-HSC-CEILING', 'PHX-FM17-002',
  'PHX-SRC-FM17-HSC', 'PHX-SRC-FM17-HEAT-FINAL', 'PHX-SRC-FM17-HEAT-DEC15', 'PHX-SRC-FM17-AFA1215',
]);
const shelterId = 'arizona-shelter-reservations-2026-11-19';
const placementHash = rows => createHash('sha256').update(
  rows.map(fields=>fields.join('\t')).sort().join('\n')).digest('hex');
function priorInventory(all,aliases) {
  const added = all.filter(([,id])=>decemberIds.has(id));
  assert.equal(dec16Funding.length,31);
  assert.equal(decemberIds.size,45);
  assert.equal(added.length,45);
  assert.equal(placementHash(added),'56787aba3a6ecf6d528098a86507091b9b7ad7885d283d51c42a0a19a745cd1f',
    'exact December IDs, key, region, type, destination, primary source and year');
  assert.deepEqual(aliases, [['tucson:tucson:'+shelterId, ['phoenix:tucson:'+shelterId]]]);
  const craycroft = all.filter(([key])=>key==='tucson:project-pub-002');
  assert.equal(craycroft.length,1,'exact existing Craycroft placement');
  assert.equal(craycroft[0][5],
    'https://www.tucsonaz.gov/Departments/Housing-and-Community-Development/HCD-News/Copy-of-Notice-of-Intent-to-Request-Release-of-Funds-August-2026-',
    'exact reviewed current Craycroft primary URL');
  const prior = all.filter(([,id])=>!decemberIds.has(id)).flatMap(fields=>{
    // Restore only the reviewed URL in the historical placement projection.
    if (fields[0]==='tucson:project-pub-002')
      return [fields.with(5,'https://pro.tucsonaz.gov/permitdetails/TC-COM-0625-01140/')];
    if (fields[0]==='tucson:SRC-328') {
      assert.equal(fields[6],'2020','City FY2020 Single Audit');
      return [fields.with(6,'')];
    }
    if (fields[1]===shelterId) {
      assert.equal(fields[2],'shared');
      return [fields.with(2,'tucson'),fields.with(0,aliases[0][1][0]).with(2,'phoenix')];
    }
    return [fields];
  });
  assert.equal(prior.length,2133);
  assert.equal(placementHash(prior),'db3f5553e3477bbc8bceaea3fef96ba3a2789ccff9d24aa34645936744846ec6',
    'retained 3715e2b inventory before the December updates');
  return prior;
}

// Keep the approved 749ab1e rankings with the reviewed December matches inserted.
// Do not call the matcher under test to calculate its own expected results.
const regions = [
  {scope:'tucson', path:'/search.html', region:'Tucson & Pima County', total:698+29+3, dated:583+29+3,
   term:'Tucson House', ids:tucsonHouseIds},
  {scope:'phoenix', path:'/phoenix/search.html', region:'Phoenix & Maricopa County', total:1735+17, dated:1509+17+7,
   term:'Moreland', ids:[
    'PHX-WEB-007','PHX-EXT-PROJECT-005','PHX-EXT-PROJECT-002','PHX-EXT-PROJECT-004','PHX-WEB-009',
    'PHX-WEB-010','PHX-EXT-PROJECT-003','project-moreland','PHX-WEB-042','PHX-EXT-PROJECT-001','PHX-EXT-PROJECT-114',
    'PHX-D16-LIHTC-MORELAND','PHX-ON-US-001',
   ]},
];
const types = ['Funding','Projects','Questions','Sources','Updates','Findings','Reports','Guides','Housing help'];
const phoenix = regions[1];
const yearIds = {
  2021:['PHX-WEB-039','PHX-WEB-043','PHX-WEB-049'],
  2022:[...reviewed.map(row=>row.id),'PHX-WEB-041'],
  2023:['PHX-WEB-040','PHX-WEB-041'],
};
function expectedFunding(year) {
  const register = JSON.parse(readFileSync(new URL('../../_data/phoenix_funding.json',import.meta.url)));
  return [...yearIds[year],...register.rows.filter(row=>String(row.year)===year).map(row=>row.id),
    ...decemberAdditions.filter(row=>row.scope==='phoenix'&&row.type==='Funding'&&row.years.includes(Number(year))).map(row=>row.id)];
}

function assertPhoenixManorMatches(rows) {
  assert.equal(rows.length, expectedManorMatches.length, 'PHX-WEB-028 query has five distinct canonical or cross-reference results');
  const keys = rows.map(row => row.key);
  assert.equal(new Set(keys).size, expectedManorMatches.length, 'PHX-WEB-028 results have unique record keys');
  assert.deepEqual([...keys].sort(), expectedManorMatches.map(row => row.key).sort(), 'PHX-WEB-028 returns the approved canonical record and four linked cross-references');
  const canonical = rows.filter(row => row.key === 'phoenix:phoenix:PHX-WEB-028');
  assert.equal(canonical.length, 1, 'exactly one canonical Manor result');
  assert.equal(canonical[0].destination, manorDestination, 'canonical Manor result destination');
  for (const expected of expectedManorMatches) {
    const row = rows.find(item => item.key === expected.key);
    assert.equal(row.destination, expected.destination, `${expected.key} canonical result destination`);
    if (expected.crossReference)
      assert(row.links.includes(manorDestination), `${expected.key} is a linked cross-reference to the canonical Manor finding`);
  }
}

if (process.argv[2] === '--assertion-self-test') {
  const valid = expectedManorMatches.map(row => ({
    key:row.key,
    destination:row.destination,
    links:row.crossReference ? [manorDestination] : [],
  }));
  assert.doesNotThrow(() => assertPhoenixManorMatches(valid));
  const wrongDestination = structuredClone(valid);
  wrongDestination.find(row => row.key === 'phoenix:phoenix:PHX-WEB-028').destination = 'https://housingaccountabilityproject.org/phoenix/records.html#wrong';
  assert.throws(() => assertPhoenixManorMatches(wrongDestination), /canonical Manor result destination/);
  const duplicate = structuredClone(valid);
  duplicate[1] = structuredClone(duplicate[0]);
  assert.throws(() => assertPhoenixManorMatches(duplicate), /unique record keys/);
  const unlinked = structuredClone(valid);
  unlinked[1].links = [];
  assert.throws(() => assertPhoenixManorMatches(unlinked), /linked cross-reference/);
  console.log('Phoenix Manor exact-key, destination, cross-reference and duplicate controls passed.');
  process.exit(0);
}

verifyPhoenixFundingScopeInCi();

// Validate each reviewed primary source before comparing with the original
// inventory. Only the source column is restored in the in-memory copy.
function originalSourceFields(baseline) {
  const caper='https://www.tucsonaz.gov/files/sharedassets/public/v/1/hcd/documents/reports/caper/2024-consolidated-annual-performance-and-evaluation-report-caper.pdf';
  const explorer='tucson:tucson:funding-explorer.html#';
  const sources=new Map([
    [explorer+'fund-pub-001',[caper+'#page=13']],
    [explorer+'fund-pub-003',[caper+'#page=13']],
    [explorer+'fund-pub-006',[caper+'#page=9']],
    [explorer+'fund-pub-007',['https://tucsonaz.hylandcloud.com/221agendaonline/Documents/ViewDocument/MAYOR%20AND%20COUNCIL%20COMMUNICATION_%20PHA_OCT20-26-19.pdf?meetingId=1987&documentType=Agenda&itemId=80473&publishId=206278&isSection=False#page=1']],
    [explorer+'coc-request-2026',['https://tpch.net/wp-content/uploads/FY2026-HUD-CoC-Priority-Listing-esnaps.pdf#page=36']],
    [explorer+'federal-allocations-2026',['https://www.hud.gov/sites/default/files/CPD/documents/FY2026-Formula-Allocations-All-Grantees.xlsx']],
    [explorer+'county-funding-fy27-q1',[site+'/docs/reports/one-pima-fy2027-q1-original.pdf#page=2',
      'https://content.civicplus.com/api/assets/506bd603-1c7d-4568-b6a5-4084878d74bf#page=2']],
    ['phoenix:phoenix:PHX-WEB-009',['https://www.phoenix.gov/content/dam/phoenix/cityclerksite/city-council-meeting-files/2023/2-15-23%20formal%20agenda%20-%20final.pdf#page=96',
      'https://apps-secure.phoenix.gov/PublicRecordsSearch/Home/RenderPDF/?id=D9DmSSc9bkRii2t2WOGpDc4Mfz5Jjxg4UVMOogEiC9Y%3D#page=1']],
    ['phoenix:PHX-EXT-PROJECT-005',['https://www.phoenix.gov/content/dam/phoenix/cityclerksite/city-council-meeting-files/2023/2-15-23%20formal%20agenda%20-%20final.pdf#page=96',
      'https://apps-secure.phoenix.gov/PublicRecordsSearch/Home/RenderPDF/?id=D9DmSSc9bkRii2t2WOGpDc4Mfz5Jjxg4UVMOogEiC9Y%3D#page=1']],
    ['phoenix:phoenix:BELL-06',['https://publicrecordssearch.phoenix.gov/#ccaOrdinances',
      'https://webapi.legistar.com/v1/phoenix/matters/15733']],
  ]);
  const original=baseline.map(fields=>{
    const [key,,,,live,url]=fields;
    if(!sources.has(key)) return fields;
    const [expected,prior=live]=sources.get(key);
    assert.equal(url,expected,key+' reviewed primary source');
    sources.delete(key);
    return fields.with(5,prior);
  });
  assert.equal(sources.size,0,'all ten reviewed primary sources present');
  return original;
}

const [built, output] = process.argv.slice(2);
assert(built && output);
// Authenticate both stages independently of the page. Only the current asset is served.
const searchAsset=readFileSync(join(built,'assets/unified-search-data.js'));
const byKey=raw=>new Map(JSON.parse(raw.toString().split('window.HAP_UNIFIED_RECORDS=')[1]
  .split(';\n')[0]).map(r=>[r.key,r]));
const prior=byKey(verifyWordingSearch(searchAsset)), approved=byKey(searchAsset);
const december=byKey(verifyJanuarySearch(searchAsset));
assert.equal(december.size,decemberCoreCount);
assert.equal(approved.size,januaryCoreCount);
assert.deepEqual([...approved.values()].slice(decemberCoreCount).map(r=>r.id),['Q-038','Q-039','Q-040']);
// All ten newly dated placements are questions. The three Tucson entries are new.
const newlyDated=[...approved.values()].filter(r=>r.years.length&&!december.get(r.key)?.years.length);
assert.deepEqual(newlyDated.map(r=>r.readerId).sort(),[
  'Q-026','Q-027','Q-028','Q-029','Q-033','Q-036','Q-037','Q-038','Q-039','Q-040']);
assert([...december.values()].every(r=>!r.years.length||approved.get(r.key).years.length));
const emery=approved.get('tucson:emery-park-place'), oldEmery=prior.get(emery.key);
assert.deepEqual({...emery,desc:oldEmery.desc},oldEmery,'only the Emery Park description changes');
assert.deepEqual(oldEmery.desc.match(/\bhouse\w*/gi),['households']);
assert.doesNotMatch(emery.desc,/\bhouse/i);
assert.match(emery.desc,/Recorded restrictions, fourth passed final, disbursement, occupancy\/retention unestablished\./);
mkdirSync(output, { recursive:true });
const server = spawn('python3', ['-u','-m','http.server','0','--bind','127.0.0.1','--directory',built],
  {stdio:['ignore','pipe','inherit']});
let browser;
const cases = {}, failures = {};
const clean = s => s.replace(/\s+/g,' ').trim();
try {
  const [line] = await once(server.stdout,'data');
  const port = String(line).match(/port (\d+)/)?.[1];
  assert(port,String(line));
  const origin = 'http://127.0.0.1:' + port;
  browser = await chromium.launch();
  // A fresh document and history per group keep later checks independent.
  async function run(name, {path,region}, check, width=1280) {
    let page;
    try {
      page = await browser.newPage({viewport:{width,height:850}});
      const errors = [];
      page.on('pageerror', error=>errors.push(error.message));
      await page.route('**/*', route=>new URL(route.request().url()).origin===origin
        ? route.continue() : route.abort());
      assert((await page.goto(origin+path)).ok(),path);
      await page.waitForURL(origin+'/search.html');
      assert.equal(await page.locator('#region').inputValue(),'','All regions by default');
      assert.equal(await page.locator('#type').inputValue(),'','All record types by default');
      assert(await page.locator('#full-search').isHidden());
      await page.locator('#region').selectOption(region);
      assert.equal(await page.locator('#region').inputValue(),region);
      await check(page);
      assert.deepEqual(errors,[],'no browser errors');
      cases[name] = 'PASS';
      console.log('PASS',name);
    } catch(error) {
      cases[name] = 'FAIL';
      failures[name] = error.stack || String(error);
      console.error('FAIL',name,failures[name]);
    } finally {
      await page?.close();
    }
  }
  const full = process.argv[4] === 'all';
  const count = async page => Number((await page.locator('#count').innerText()).match(/^(\d+) of /)?.[1]);
  const keys = (page,root='#groups') => page.locator(root+' article').evaluateAll(rows=>rows.map(r=>r.dataset.recordKey));
  const card = (page,key,root='#groups') => page.locator(root+' article[data-record-key="'+key+'"]');
  const published = page => page.getByRole('link',{name:/See on the current HAP site/});
  const fits = async page => assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Page overflows horizontally');
  async function search(page, text) {
    await page.locator('#q').fill(text);
    await page.locator('#q').press('Enter');
  }
  async function chooseFundingYear(page, year) {
    await page.getByRole('button',{name:'Funding',exact:true}).press('Enter');
    assert.equal(await page.locator('#type').inputValue(),'Funding');
    await page.locator('#more-filters summary').click();
    await page.locator('#year').selectOption(year);
    assert.equal(await page.locator('#year').inputValue(),year);
  }
  async function detail(page,key) {
    const link = card(page,key).locator('a[data-open]');
    assert.equal(await link.count(),1,key+' unique result');
    assert.equal(new URLSearchParams((await link.getAttribute('href')).slice(1)).get('record'),key);
    await link.click();
    assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('record'),key);
    assert(await published(page).isVisible(),key+' published record link');
    return published(page).getAttribute('href');
  }
  async function back(page,term) {
    await page.locator('#back').click();
    await page.locator('#list').waitFor({state:'visible'});
    assert.equal(await page.locator('#q').inputValue(),term,'Back restores query');
  }
  async function pdf(page,name,format='Letter') {
    const out=join(output,name+'.pdf');
    await page.pdf({path:out,format,tagged:true});
    const opts={encoding:'utf8',maxBuffer:8*1024*1024};
    return {
      text:clean(execPDF('pdftotext',[out,'-'],opts)),
      urls:new Set(execPDF('pdfinfo',['-url',out],opts).trim().split('\n').slice(1).map(line=>line.split(' Annotation ')[1])),
    };
  }
  async function index(page,scope) {
    return page.evaluate(scope=>window.HAP_UNIFIED_RECORDS.filter(row=>row.scope===scope)
      .map(({id,key,type,live,years,region,citations})=>({id,key,type,live,years,region,links:citations.map(c=>c.url)})),scope);
  }
  async function publicCards(page,scope) {
    return page.evaluate(scope=>window.HAP_PUBLIC_PASSAGES.cards.filter(row=>!scope||row.scope==='shared'||row.scope===scope)
      .map(({id,key,type,live,citations=[]})=>({id,key,type,live,links:citations.map(c=>c.url)})),scope);
  }
  async function expected(page,{scope,ids,term}) {
    const byId=new Map((await index(page,scope)).map(r=>[r.id,r]));
    // Both the dashboard and the CY2025 voucher source must be shared.
    if(term==='Tucson House'){
      const shared=await index(page,'shared');
      for(const id of ['AZ-A24-PHA-20261227','AZ-S9-VMS-CY2025']){
        const matches=shared.filter(row=>row.id===id);
        assert.equal(matches.length,1);
        assert(!byId.has(id));
        byId.set(id,matches[0]);
      }
    }
    const rows=ids.map(id=>{assert(byId.has(id),scope+' missing '+id);return byId.get(id);});
    if(term==='Tucson House'){
      // F-012 still ranks sixth. The December sources and reviewed matches
      // are listed explicitly above; no production matcher generates this oracle.
      const finding=(await publicCards(page,scope)).find(row=>row.id==='F-012');
      assert.equal(finding.live,site+'/findings.html#f-012');
      rows.splice(5,0,finding);
      // #214 matched the prefix "house" in "occupied households". Keep the entire
      // pinned order above, then remove exactly this incidental result at rank 46.
      assert.equal(rows.length,112);
      assert.equal(rows.filter(r=>r.type==='Projects').length,9);
      assert.equal(rows.splice(45,1)[0].key,emery.key);
      assert.equal(rows.length,111);
      assert.equal(rows.filter(r=>r.type==='Projects').length,8);
      // P36/P37 adds eleven new and two enhanced Sources to this query.
      // Positions include F-012 and follow the #215 removal above.
      const priorIds=rows.map(r=>r.id);
      for(const [position,id] of [
        [7,'TUC-P35-COVENANT-I'],
        [8,'TUC-P35-COVENANT-II'],
        [14,'TUC-S10-SENIOR-PBRA-2025'],
        [37,'TUC-P34-BELLA-VISTA-HUD-ASSISTED'],
        [39,'TUC-P33-CENTER-OF-HOPE-SMI-HOME'],
        [58,'TUC-P35-ICS-ESN-TANF-PO2500023401'],
        [67,'TUC-S12-OPCS-RENT-CY25'],
        [99,'TUC-P36-SERI-990-CY23-24'],
        [102,'TUC-P34-SONRISA-HUD-ASSISTED'],
        [106,'TUC-P34-STEPHENSON-HUD-ASSISTED'],
        [107,'TUC-P34-SUENO-NUEVO-HUD-ASSISTED'],
        [114,'SRC-081'],
        [117,'TUC-S10-WESTERN-WINDS-2025'],
      ]){
        assert.equal(byId.get(id)?.type,'Sources',id+' approved source match');
        rows.splice(position,0,byId.get(id));
      }
      assert.equal(rows.length,124);
      assert.equal(new Set(rows.map(r=>r.key)).size,124);
      assert.deepEqual(rows.map(r=>r.id).filter(id=>priorIds.includes(id)),priorIds);
      // The original Q-012 match was the word "household" in the old question.
      // Keep its identity, and check every old position before moving the six
      // retitled matches and adding the five new text matches.
      const q12key=byId.get('Q-012').key;
      assert.match(december.get(q12key).terms,/aggregate household counts/);
      assert.doesNotMatch(approved.get(q12key).terms,/\bhouse/i);
      for(const [position,id] of [
        [122,'Q-003'],[121,'county-questions-fy27-q1'],[120,'Q-004'],
        [119,'additional-record-questions-2026'],[118,'Q-016'],
        [45,'county-price-records-2026'],[30,'Q-012']
      ])assert.equal(rows.splice(position,1)[0].id,id);
      assert.equal(rows.length,117);
      for(const [position,id] of [
        [6,'Q-004'],[7,'Q-038'],[8,'Q-003'],[14,'Q-016'],[15,'additional-record-questions-2026'],
        [16,'county-price-records-2026'],[34,'Q-005'],[61,'county-questions-fy27-q1'],
        [62,'Q-008'],[125,'county-funding-fy27-q1'],[126,'Q-018']
      ]) {
        assert.equal(byId.get(id)?.type,id==='county-funding-fy27-q1'?'Funding':'Questions');
        rows.splice(position,0,byId.get(id));
      }
      assert.equal(rows.length,128);
    } else if(term==='Moreland'){
      assert.equal(scope,'phoenix');
      assert.deepEqual(ids,phoenix.ids);
      assert.equal(rows.length,13);
      // Q-026 compares Phoenix and County reported expenses, including Pueblo.
      for(const [position,id] of [[9,'question-overview-04'],[12,'project-pueblo'],[15,'question-overview-03']]){
        assert.match(approved.get(byId.get(id).key).desc,/Moreland/);
        rows.splice(position,0,byId.get(id));
      }
      assert.equal(rows.length,16);
      assert.deepEqual(rows.filter(r=>ids.includes(r.id)).map(r=>r.id),ids);
    } else {
      // The year-only report has no query term or text-ranking adjustments.
      assert.equal(term,undefined);
      assert.equal(scope,'phoenix');
      assert.deepEqual(ids,expectedFunding('2022'));
      assert.deepEqual(rows.map(row=>row.id),ids);
      assert(rows.every(row=>row.type==='Funding' && row.years.includes(2022)));
    }
    assert.equal(new Set(rows.map(r=>r.key)).size,rows.length);
    return rows;
  }
  // Ranking determines page boundaries. The screen then groups that page by
  // record type. Current results follows the screen. All matches keeps ranked order.
  async function checkPage(page,rows,number=1) {
    assert.equal(await count(page),rows.length);
    const batch = rows.slice((number-1)*6,number*6);
    const shown = types.flatMap(type=>batch.filter(row=>row.type===type));
    assert.deepEqual(await keys(page),shown.map(r=>r.key),'exact visible page '+number);
    assert.deepEqual(await page.locator('#groups .group h2').allTextContents(),
      types.filter(type=>batch.some(row=>row.type===type)).map(type=>type+' · '+batch.filter(row=>row.type===type).length+' on this page'));
  }
  for (const entry of regions) {
    const {scope,region,total,dated,term}=entry;
    await run(scope+'-coverage',entry,async page=>{
      const rows=await index(page,scope);
      assert.equal(rows.length,total);
      assert.equal(new Set(rows.map(r=>r.id)).size,total,'unique IDs within region');
      assert(rows.every(r=>r.region===region),'regional placements');
      assert.equal(rows.filter(r=>r.years.length).length,dated);
      assert.equal(rows.filter(r=>!r.years.length).length,total-dated);
      const shared=await index(page,'shared');
      const addedShared=decemberAdditions.filter(row=>row.scope==='shared').map(row=>row.id)
        .concat(["VA-A22-GPD-PIMA-MARICOPA-FY27","USDA-A22-515-PIMA-MARICOPA-20261217","AZ-SRC-DES-SA-2023-105-2024-104","AZ-SRC-DDD-PRA-2022-2026","AZ-SRC-811-STATE-SEFA-AWARDS","AZ-A24-PHA-20261227","AZ-A24-SRPMIC-SEGOI-2026","AZ-A24-SRPMIC-TRANSITION-2025","AZ-SRC-SLFRF-20260930","AZ-PROP-SOLARI-FY2025-H2O",
          "AZ-SRC-DES-CSBG-OVERSIGHT-SFY27","AZ-SRC-CSBG-HOUSING-REPORTING-FY22-23","AZ-PROP-LIHEAP-REPORTING-ACCESS-FY24-26","AZ-PROP-DES-CONTRACTOR-GRIEVANCE-ELIGIBILITY-2026","AZ-PROP-FY26-CPF-SOUTH-TUCSON-MARICOPA",...post212.newShared,
          'AZ-S9-HCV-202609','AZ-S9-VMS-CY2025',
          'AZ-P36-DES-AGING-HOUSING-SFY24-26','AZ-P36-AFR-HOUSING-FY20-26',
          'AZ-P36-DES-DV-SFY25','AZ-P36-OVC-VOCA-FFY23-24']);
      assert.deepEqual(shared.map(r=>r.id).sort(),['SRC-D16-HTFQ3','SRC-D16-LIHTC2026','SRC-D16-SHTF2627',shelterId,...addedShared].sort());
      assert(shared.filter(r=>!addedShared.includes(r.id)).every(r=>r.region==='Arizona — both regions' && r.years.length));
      assert(shared.every(r=>r.years.length));
      assert.equal(new Set([...rows,...shared].map(r=>r.id)).size,total+shared.length,'shared IDs appear once per region');
      const regional=await publicCards(page,scope), publicRows=await publicCards(page);
      const manifest=JSON.parse(readFileSync(new URL('../../_data/unified-public-passages.json',import.meta.url)));
      const targets=Object.entries(manifest).filter(([,row])=>row.type && (scope==='tucson'||row.shared));
      assert.deepEqual(regional.map(row=>row.live).sort(),targets.map(([path])=>site+'/'+path).sort(),'every regional passage exactly once');
      assert.equal(await count(page),total+shared.length+regional.length);
      await page.locator('#region').selectOption('');
      assert.equal(publicRows.length,128);
      const combined=januaryCoreCount+publicRows.length;
      assert.equal(await page.locator('#count').innerText(),combined+' of '+combined+' indexed records · All regions');
      assert(await page.getByText(/PDF text is not indexed/).isVisible());
      const all=await page.evaluate(()=>window.HAP_UNIFIED_RECORDS.map(r=>[r.key,r.id,r.scope,r.type,r.live,r.url,r.years.join(',')]));
      const legacy=verifyDecemberInventory(await page.evaluate(()=>window.HAP_UNIFIED_RECORDS))
        .map(r=>[r.key,r.id,r.scope,r.type,r.live,r.url,r.years.join(',')]);
      assert.equal(all.length,januaryCoreCount,'all January candidate records');
      assert(!all.some(([,id,scope])=>scope==='phoenix'&&['PHX-WEB-026','PHX-CITY-007'].includes(id)),
        'exact two Census references are Library-only');
      assert.equal(new Set([...all.map(([key])=>key),...publicRows.map(r=>r.key)]).size,combined,'distinct core and passage keys');
      assert.equal(new Set(all.map(([key])=>key)).size,januaryCoreCount,'unique placement keys');
      const additions=all.filter(([,id,scope])=>scope==='phoenix'&&cleanupPhoenixIds.includes(id));
      assert.deepEqual(additions.map(([,id])=>id).sort(),[...cleanupPhoenixIds].sort(),'exact nine reviewed Phoenix additions, each indexed once');
      const aliases=await page.evaluate(id=>window.HAP_UNIFIED_RECORDS.filter(r=>r.id===id)
        .map(r=>[r.key,r.aliasKeys]),shelterId);
      const prior=priorInventory(legacy,aliases);
      const expansion=prior.filter(([key])=>reviewedFundingKeys.has(key));
      assert.equal(expansion.length,259);
      assert.equal(createHash('sha256').update(JSON.stringify(expansion)).digest('hex'),
        '0876ee2ab4c32e523593fc83b3bc0af189accce7dea74e580c77ec7cd64c5a51','exact added IDs, types, destinations, primary sources and years');
      const baseline=prior.filter(([key])=>!reviewedFundingKeys.has(key)).filter(([,id,scope])=>scope!=='phoenix'||!cleanupPhoenixIds.includes(id));
      assert.equal(baseline.length,1865,'749ab1e baseline remains, except for the two reviewed Census references');
      // Only double-prefixed keys carry a separate original namespace.
      assert.equal(new Set(legacy.map(([key])=>key.replace(/^(tucson|phoenix):(?=(tucson|phoenix):)/,''))).size,2175,'two remaining double-prefixed regional pairs');
      assert.equal(new Set(prior.map(([key])=>key.replace(/^(tucson|phoenix):(?=(tucson|phoenix):)/,''))).size,2130,'three shared regional records');
      assert.equal(new Set(baseline.map(([key])=>key)).size,1865,'no duplicate baseline keys');
      assert.equal(new Set(baseline.map(([key])=>key.replace(/^(tucson|phoenix):(?=(tucson|phoenix):)/,''))).size,1862,'three shared baseline regional records');
      const digest=createHash('sha256').update(originalSourceFields(baseline).map(fields=>fields.join('\t')).sort().join('\n')).digest('hex');
      assert.equal(digest,'a3e59b7c470b47333e238409bf333ee038d72463041a978523e389832ed4b242',
        'Exact retained 749ab1e IDs, regional keys, types, destinations, original sources and indexed years');
    },390);
    await run(scope+'-broader-index',entry,async page=>{
      const link=page.locator('#full-search');
      const dest=scope==='tucson'?'/evidence.html':'/phoenix/records.html';
      assert(await link.isVisible());
      assert.equal(await link.getAttribute('href'),site+dest);
      assert((await page.goto(origin+dest)).ok(),dest);
      if(scope==='phoenix') {
        assert(await page.locator('#record-query').isVisible());
        return;
      }
      assert(await page.locator('#search').isVisible());
      // Read the original inventory as a QA fixture, never as a second reader index.
      const raw=verifyLegacySearch(readFileSync(join(built,'assets/search-index.js'))).toString();
      const currentLegacy=JSON.parse(raw.split('window.HAP_SEARCH_INDEX=')[1].trim().replace(/;$/,''));
      const legacy=verifyQ1LegacySections(currentLegacy);
      assert.equal(legacy.records.length,643);
      const extraUrls = new Set(['questions-records.html#FQ-035', ...dec16Funding
        .filter(id=>id.startsWith('TUC-')).map(id=>'funding-explorer.html#'+id.toLowerCase())]);
      const urls = legacy.records.map(r=>r.url);
      assert.equal(extraUrls.size,8);
      assert.deepEqual(urls.filter(url=>extraUrls.has(url)).sort(),[...extraUrls].sort());
      const retained = urls.filter(url=>!extraUrls.has(url));
      assert.equal(retained.length,635);
      assert.equal(new Set(retained.map(url=>new URL(url,site).href)).size,629);
      assert.equal(createHash('sha256').update(JSON.stringify(retained.sort())).digest('hex'),
        '509448fba2c3a6adbe83f94eb7c75886c378c8cbfd2ffbdb9aba9a458474d792','all 3715e2b legacy destinations');
      assert.equal(new Set(legacy.coverage.map(row=>row.page)).size,14);
      assert.equal(legacy.coverage.length,14);
      for(const {page:path,records} of legacy.coverage)
        assert.equal(legacy.records.filter(r=>r.url.split('#')[0]===path).length,records,path);
      assert.equal(legacy.records.filter(r=>r.historical).length,16,'historical passages retained');
      const original=new Set(legacy.records.map(r=>new URL(r.url,site).href));
      assert.equal(original.size,637);
      assert((await page.goto(origin+'/search.html')).ok());
      const {core,sections}=await page.evaluate(()=>{
        const {cards,extensions}=window.HAP_PUBLIC_PASSAGES;
        return {
          core:window.HAP_UNIFIED_RECORDS.map(r=>r.live),
          sections:[...cards.map(r=>r.live),...[...cards,...Object.values(extensions)]
            .flatMap(r=>(r.sections||[]).map(s=>s.url))],
        };
      });
      assert.equal(core.length,januaryCoreCount);
      assert.equal(sections.length,225);
      assert.deepEqual(sections.sort(),[...original].filter(url=>!core.includes(url)).sort(),
        'all additional published destinations, including historical context');
      await search(page,'"Let Readers Check the Evidence"');
      const result=card(page,'tucson:passage:evidence.html#source-excerpts');
      assert.equal(await result.count(),1);
      await result.locator('[data-open]').press('Enter');
      assert.equal(await page.locator('#record-title').innerText(),'Let Readers Check the Evidence');
      const guide=page.locator(`#detail a[href="${site}/evidence.html#source-excerpts"]`);
      assert(await guide.isVisible(),'visible link to the Tucson evidence guide');
      await page.route(site+'/evidence.html',route=>route.fulfill({status:302,headers:{location:origin+'/evidence.html'}}));
      await guide.click();
      await page.waitForURL(origin+'/evidence.html#source-excerpts');
      assert(await page.locator('#source-excerpts:target').isVisible());
      assert.equal(await page.locator('#source-excerpts-title').innerText(),'Let Readers Check the Evidence');
    },390);
    await run(scope+'-history',entry,async page=>{
      const rows=await expected(page,entry);
      const sources=rows.filter(r=>r.type==='Sources'), funds=rows.filter(r=>r.type==='Funding');
      const type=page.locator('#type');
      await search(page,term);
      await type.selectOption('Sources');
      await checkPage(page,sources);
      // Unified history entries are created by pagination and opening a record.
      await page.locator('#next').press('Enter');
      await checkPage(page,sources,2);
      await type.focus();
      await type.press('Home');
      await type.press('ArrowDown');
      assert.equal(await type.inputValue(),'Funding');
      assert.equal(await page.locator('#q').inputValue(),term);
      await checkPage(page,funds);
      assert.equal(await detail(page,funds[0].key),funds[0].live);
      await back(page,term);
      await checkPage(page,funds);
      await page.goBack();
      assert.equal(await type.inputValue(),'Sources');
      assert.equal(await page.locator('#q').inputValue(),term);
      await checkPage(page,sources);
      await page.goForward();
      assert.equal(await type.inputValue(),'Funding');
      assert.equal(await page.locator('#q').inputValue(),term);
      await checkPage(page,funds);
    });
    if(full) {
      await run(scope+'-types',entry,async page=>{
        const rows=await expected(page,entry);
        await search(page,term);
        for(const type of [...types,'']) {
          await page.locator('#type').selectOption(type);
          assert.equal(await page.locator('#q').inputValue(),term);
          const subset=rows.filter(r=>!type||r.type===type);
          await checkPage(page,subset);
          for(let n=2;n<=Math.ceil(subset.length/6);n++) {
            await page.locator('#next').press('Enter');
            await checkPage(page,subset,n);
          }
        }
        // With all record types selected, More filters exposes all three secondary fields.
        const secondary=page.locator('#more-filters select:visible');
        assert.equal(await secondary.count(),0);
        await page.locator('#more-filters summary').click();
        assert.deepEqual(await secondary.evaluateAll(els=>els.map(el=>el.id)),['facet','stage','subject']);
        for (const [type,visible] of [['Funding','stage'],['Questions','subject'],['Projects','']]) {
          await page.locator('#type').selectOption(type);
          assert.equal(await page.locator('#stagewrap').isVisible(),visible==='stage');
          assert.equal(await page.locator('#subjectwrap').isVisible(),visible==='subject');
          assert.equal(await page.locator('#q').inputValue(),term);
        }
        for (const id of ['#stagewrap','#subjectwrap']) assert(await page.locator(id).isHidden());
        await page.locator('#type').selectOption('');
        if(scope==='tucson'){
          await page.locator('#type').selectOption('Projects');
          for(const query of ['Emery Park Place','PO2400004774','TC-MDP-0324-00271']){
            await search(page,query);
            assert.equal(await page.locator('#list-title').innerText(),'Search results');
            assert.equal(clean(await card(page,emery.key).locator('.desc').innerText()),clean(emery.desc),query);
          }
          assert.equal(await detail(page,emery.key),site+'/housing-projects.html#emery-park-place');
          assert.equal(await page.locator('#record-title').innerText(),'Emery Park Place');
          assert.equal(await page.locator('#detail .limits').innerText(),'What the record does not establish: '+emery.limit);
        }
      });
      for (const mode of ['compact','full']) await run(scope+'-'+mode,entry,async page=>{
        const rows=await expected(page,entry);
        await search(page,term);
        await checkPage(page,rows);
        const wanted=mode==='compact'?rows:types.flatMap(type=>rows.slice(0,6).filter(row=>row.type===type));
        await page.locator('#print-scope').selectOption(mode==='compact'?'all':'current');
        await page.locator('#print-'+mode).press('Enter');
        assert.deepEqual(await keys(page,'#print-sheet'),wanted.map(r=>r.key));
        const {text,urls}=await pdf(page,scope+'-all-'+mode);
        for(const row of wanted) assert(text.includes('Record ID: '+row.id+' ·'),row.key+' in PDF');
        assert(wanted.some(row=>row.links.some(link=>urls.has(link))),'clickable citation from a selected record');
        await page.locator('#close-print').click();
        assert.equal(await page.locator('#type').inputValue(),'');
        assert.equal(await page.locator('#q').inputValue(),term);
        await checkPage(page,rows);
      });
    }
    await run(scope+'-empty-and-mobile',entry,async page=>{
      const none='zz-hap-no-result-80137';
      await page.locator('#type').selectOption('Funding');
      await search(page,none);
      assert.equal(await count(page),0);
      for(const mode of ['compact','full']) assert(await page.locator('#print-'+mode).isDisabled());
      await page.locator('#widen').press('Enter');
      assert.equal(await page.locator('#type').inputValue(),'');
      assert.equal(await page.locator('#q').inputValue(),none);
      assert.equal(await page.locator('#region').inputValue(),region);
      assert.equal(await count(page),0);
      await page.locator('#clear').press('Enter');
      assert.equal(await page.locator('#q').inputValue(),'');
      assert.equal(await page.locator('#region').inputValue(),region);
      assert.equal(await count(page),total+37+4+(await publicCards(page,scope)).length);
      for(const width of [320,390]) {
        await page.setViewportSize({width,height:850});
        await fits(page);
      }
      await page.screenshot({path:join(output,scope+'-search-phone.png')});
      if(scope==='phoenix'){
        // A reservation or loan ceiling remains described in its original terms.
        // Count this record, since other records may truthfully cite the same amount.
        const key='phoenix:phoenix:PHX-WEB-009';
        for(const [query,hits] of [
          ['$43,100,000.00',1],['$ 43.1 MiLLiOn',1],['$43.1m',1],
          ['$43,100,000.01',0],['$43.10',0],['$43,10',0],['$132',0]
        ]){
          await search(page,query);
          assert.equal(await card(page,key).count(),hits,key+' '+query);
          await fits(page);
        }
        const ceiling='phoenix:PHX-FM17-HSC-CEILING';
        for(const [query,hits] of [
          ['160325',1],['26-2622',1],['$160,325',0],['$262,622',0],
          ['$5,125,000',1],['$5.125 million',1],['$5.125',0],['$5,125,000.01',0]
        ]){
          await search(page,query);
          assert.equal(await card(page,ceiling).count(),hits,ceiling+' '+query);
        }
      }
    });
  }
  for(const year of Object.keys(yearIds)) await run('phoenix-funding-year-'+year,phoenix,async page=>{
    const ids=expectedFunding(year);
    await chooseFundingYear(page,year);
    assert.equal(await count(page),ids.length,'all Phoenix Funding matches for '+year);
    const shown=[];
    for(let offset=0;offset<ids.length;offset+=6) {
      if(offset) await page.locator('#next').press('Enter');
      shown.push(...await page.locator('#groups article').evaluateAll(cards=>cards.map(c=>c.querySelector('p.card-id').innerText)));
    }
    assert.deepEqual(shown.sort(),ids.map(id=>'Record ID: '+id).sort(),'reviewed source years plus exactly the matching register rows');
  });
  await run('phoenix-funding-unknown',phoenix,async page=>{
    await chooseFundingYear(page,'__unindexed');
    for(const {id} of reviewed) {
      await search(page,id);
      assert.equal(await count(page),1,id+' retains an unknown component');
      assert.deepEqual(await keys(page),['phoenix:phoenix:'+id]);
    }
  });
  await run('phoenix-manor-funding-year-exclusion',phoenix,async page=>{
    await chooseFundingYear(page,'2023');
    await search(page,'PHX-WEB-028');
    assert.equal(await count(page),0,'Manor remains outside Funding-year results');
    assert.deepEqual(await keys(page),[]);
  });
  for(const [id,source] of [
    ['PHX-R4-001','https://r4cap.com/featured-properties/phoenix-manor/'],
    ['PHX-R4-002','https://www.linkedin.com/posts/r4-capital-llc_r4-capital-recently-celebrated-the-grand-activity-7309942844494917633-PNhR'],
  ]) await run('phoenix-manor-'+id,phoenix,async page=>{
    await search(page,'PHX-WEB-028');
    const row=page.locator('#groups article').filter({has:page.getByText('Record ID: '+id,{exact:true})});
    assert.equal(await row.count(),1,id+' is a unique source cross-reference');
    assert.equal(await detail(page,'phoenix:phoenix:source-'+id),site+'/phoenix/records.html#source-'+id);
    assert.equal(await page.locator('#detail .sourceblock a').first().getAttribute('href'),source,id+' original source');
    assert(await page.locator('#detail a[data-related="phoenix:phoenix:PHX-WEB-028"]').isVisible());
    await back(page,'PHX-WEB-028');
  },390);
  await run('phoenix-manor-search',phoenix,async page=>{
    await search(page,'PHX-WEB-028');
    assert.equal(await count(page),expectedManorMatches.length);
    const matches=[];
    for(const key of await keys(page)) {
      const destination=await detail(page,key);
      const links=await page.locator('#detail a[href]').evaluateAll(ns=>ns.map(a=>a.href));
      const related=page.locator('#detail a[data-related="phoenix:phoenix:PHX-WEB-028"]');
      if(await related.count()) {
        await related.click();
        assert.equal(await published(page).getAttribute('href'),manorDestination,key+' related record opens Manor');
        links.push(manorDestination);
      }
      matches.push({key,destination,links});
      // Related links replace the detail history entry. Start each lookup from the list.
      await page.goto(origin+phoenix.path);
      await page.locator('#region').selectOption(phoenix.region);
      await search(page,'PHX-WEB-028');
    }
    assertPhoenixManorMatches(matches);
  });
  await run('phoenix-funding-year-2022-pdf',phoenix,async page=>{
    await chooseFundingYear(page,'2022');
    const ids=expectedFunding('2022');
    await page.locator('#print-scope').selectOption('all');
    await page.locator('#print-full').press('Enter');
    const printed=await keys(page,'#print-sheet');
    const rows=await expected(page,{scope:'phoenix',ids});
    assert.deepEqual(printed.sort(),rows.map(r=>r.key).sort(),'all and only 2022 Funding IDs');
    const {text,urls}=await pdf(page,'phoenix-funding-years-2022');
    const missing=[];
    for(const id of ids) if(!text.includes('Record ID: '+id+' ·')) missing.push(id+' missing in PDF');
    for(const {id,sources} of reviewed) {
      const row=card(page,'phoenix:phoenix:'+id,'#print-sheet');
      const links=await row.locator('a[href]').evaluateAll(ns=>ns.map(a=>a.href));
      const statement=clean(await row.innerText());
      for(const phrase of ['active term or allocation unknown','a filter match is not proof of draw, payment, or spending']) {
        if(!statement.includes(phrase)||!text.includes(phrase)) missing.push(id+' unresolved qualification: '+phrase);
      }
      if(!/available to the (call-for-interest )?round/.test(statement)) missing.push(id+' HOME pool availability');
      for(const url of [site+'/phoenix/records.html#'+id,...sources]) {
        if(!links.includes(url)) missing.push(id+' print citation: '+url);
        if(!urls.has(url)) missing.push(id+' PDF annotation: '+url);
      }
    }
    if(!text.includes('available to the round')) missing.push('PDF missing HOME pool meaning');
    assert.deepEqual(missing,[],'missing reviewed 2022 evidence');
  });
  for(const {id,sources} of reviewed) await run('phoenix-period-citations-'+id,phoenix,async page=>{
    const periods=JSON.parse(readFileSync(new URL('../../data/funding-browser-periods.json',import.meta.url)));
    const evidence=periods.records.find(r=>r.scope==='phoenix' && r.id===id).programPeriod.evidence;
    assert.deepEqual(evidence.map(item=>item.url),sources,id+' approved documents');
    await search(page,id);
    const key='phoenix:phoenix:'+id;
    assert.equal(await detail(page,key),site+'/phoenix/records.html#'+id);
    const checkLinks=async root=>{
      for(const {url,locator} of evidence) {
        const link=root.locator('a[href="'+url+'"]');
        assert.equal(await link.count(),1,id+' one link per reviewed document');
        assert(await link.isVisible(),id+' visible citation');
        assert.equal(clean(await link.innerText()),locator,id+' exact reviewed locator');
      }
    };
    await checkLinks(page.locator('#detail .sourceblock'));
    const record=approved.get(key);
    const detailText=clean(await page.locator('#detail').innerText());
    for(const field of [record.desc,record.limit,record.stage,record.periodExplanation])
      assert(detailText.includes(field),id+' exact approved detail: '+field);
    assert.deepEqual(await page.locator('#detail .sourceblock a').evaluateAll(ns=>ns.map(a=>a.href)),
      record.citations.map(c=>c.url),id+' ordered primary and supporting sources');
    await back(page,id);
    for(const mode of ['compact','full']) {
      await page.locator('#print-'+mode).press('Enter');
      assert.deepEqual(await keys(page,'#print-sheet'),[key]);
      await checkLinks(card(page,key,'#print-sheet'));
      const {text,urls}=await pdf(page,id+'-'+mode);
      assert(text.includes('Record ID: '+id+' ·'));
      for(const field of [record.desc,record.limit,record.stage,record.periodExplanation])
        assert(text.includes(field),id+' exact '+mode+' PDF: '+field);
      assert(urls.has(record.live));
      for(const {label,url} of record.citations) assert(text.includes(label)&&urls.has(url),id+' PDF source '+label);
      for(const {url,locator} of evidence) {
        assert(urls.has(url),id+' clickable '+mode+' PDF citation '+url);
        assert(text.replace(/\s/g,'').includes(locator.replace(/\s/g,'')),id+' '+mode+' PDF locator '+locator);
      }
      await page.locator('#close-print').click();
    }
  },390);
  for(const width of [320,390]) {
    for(const {id,facts} of reviewed) await run('phoenix-excerpt-'+id+'-'+width,phoenix,async page=>{
      await search(page,id);
      const key='phoenix:phoenix:'+id;
      assert.equal(await count(page),1,id+' exact source-backed result');
      assert.deepEqual(await keys(page),[key]);
      const row=card(page,key),summary=row.locator('.desc');
      assert(await summary.isVisible(),id+' statement is visible without opening details');
      assert.equal(await row.locator('details[open]').count(),0);
      const text=clean(await summary.innerText());
      for(const fact of facts) assert(prior.get(key).desc.includes(fact),id+' missing #214 fact: '+fact);
      assert.equal(text,clean(approved.get(key).desc),id+' complete visible approved facts and qualifications');
      const box=await summary.evaluate(el=>({h:el.scrollHeight,H:el.clientHeight,w:el.scrollWidth,W:el.clientWidth}));
      assert(box.h<=box.H+1,id+' excerpt not vertically clipped');
      assert(box.w<=box.W+1,id+' excerpt not horizontally clipped');
      await fits(page);
      assert.equal(await detail(page,key),site+'/phoenix/records.html#'+id,id+' canonical destination');
    },width);
  }
  for (const [entry,id,key,target,original] of [
    [regions[0],'SRC-109','tucson:tucson:evidence.html#src-109',site+'/evidence.html#src-109',
      'https://pro.tucsonaz.gov/permitdetails/TC-CFO-1026-00207/'],
    [phoenix,'MC-HAMC-WEB-001','phoenix:phoenix:MC-HAMC-WEB-001',site+'/phoenix/records.html#MC-HAMC-WEB-001',
      'https://maricopahousing.org/wp-content/uploads/2026/10/Public-Notice-Arizona-Republic-10.15.2026.pdf#page=1'],
  ]) {
    await run('canonical-'+entry.scope,entry,async page=>{
      await search(page,id);
      assert.equal(await detail(page,key),target);
      assert.equal(await page.locator('#detail .sourceblock a').first().getAttribute('href'),original);
      const destination=new URL(target);
      const response=await page.request.get(origin+destination.pathname);
      assert(response.ok(),target);
      assert((await response.text()).includes('id="'+destination.hash.slice(1)+'"'),target);
      await back(page,id);
      await page.locator('#print-full').press('Enter');
      const row=card(page,key,'#print-sheet');
      for (const url of [target,original]) assert(await row.locator('a[href="'+url+'"]').count(),url);
      const {text,urls}=await pdf(page,entry.scope+'-canonical');
      assert(text.includes('Record ID: '+id+' ·'));
      for(const url of [target,original]) assert(urls.has(url),url);
    },390);
  }
  for(const entry of regions) {
    await run('shared-arizona-report-'+entry.scope,entry,async page=>{
      const term='"Arizona housing research update"';
      await page.locator('#type').selectOption('Updates');
      await search(page,term);
      assert.equal(await count(page),1);
      const key=entry.scope+':tucson:arizona-housing-research-2026-11-14';
      assert.deepEqual(await keys(page),[key]);
      const url=site+'/updates/2026-11-14-arizona-housing-research.html';
      assert((await card(page,key).innerText()).includes('November 14, 2026'));
      assert.equal(await detail(page,key),url);
      await back(page,term);
      assert.equal(await page.locator('#type').inputValue(),'Updates');
      await page.locator('#print-full').press('Enter');
      assert.deepEqual(await keys(page,'#print-sheet'),[key]);
      const {urls}=await pdf(page,entry.scope+'-shared-arizona-report','A4');
      assert(urls.has(url),url);
      const response=await page.request.get(origin+new URL(url).pathname);
      assert(response.ok());
      const html=await response.text();
      for(const locator of [163,176,180]) assert(html.includes('#page='+locator+'"'));
    },390);
  }
  await verifyPITPrintGraphics(built,join(output,'pit-print-graphics'));
  if(Object.keys(failures).length) process.exitCode=1;
  console.log(Object.values(cases).filter(x=>x==='PASS').length+' / '+Object.keys(cases).length+' groups passed');
} finally {
  writeFileSync(join(output,'results.json'), JSON.stringify({
    revision:process.env.GITHUB_SHA, chromium:browser?.version(), cases, failures,
  },null,2));
  await browser?.close();
  server.kill();
}
