import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

export const PHOENIX_FUNDING_BASE = '072f2cfd84493b224e48676d4f99eba34c3ba3c3';
export const PHOENIX_FUNDING_BRANCH = 'release/hap-phx-funding-years-01-candidate-01';
export const PHOENIX_FUNDING_PATHS = new Set([
  '.github/reader-qa/phoenix-funding-scope.mjs',
  '.github/reader-qa/project-cards-q016.py',
  '.github/reader-qa/project-cards-r5.json',
  '.github/reader-qa/project-cards-r5.mjs',
  '.github/reader-qa/reader-upgrade-search.mjs',
  'archive-phoenix.html',
  'assets/category-search-data.js',
  'assets/funding-periods-data.js',
  'data/category-search.json',
  'data/city-reader-guide.json',
  'data/funding-browser-periods.json',
  'data/funding-periods.json',
  'data/phoenix-connections.json',
  'data/phoenix-records.json',
  'phoenix/comparisons.html',
  'phoenix/index.html',
  'phoenix/projects.html',
  'phoenix/projects/25th-at-bell.html',
  'phoenix/records.html',
  'scripts/build-phoenix-connections.py',
  'scripts/city_reader_guide.py',
  'scripts/fixtures/_nov19-approved-lists.json',
  'scripts/site_inspection_preservation.py',
  'scripts/test-category-search.cjs',
  'scripts/test-category-search.mjs',
  'scripts/test-funding-framework.mjs',
  'scripts/test-funding-periods.cjs',
  'scripts/test-search-options.mjs',
]);
const REVIEWED_SEARCH_OPTIONS_BLOB = '2f1d888ccff49eec0c82cdeca3c8d2de4cef0fbb';
const REVIEWED_CATEGORY_SEARCH_BLOB = '4ee9d27199a47fcac306f7e8613f64a9d4077472';

export function verifyPhoenixFundingScope({base = PHOENIX_FUNDING_BASE, head = 'HEAD', cwd = process.cwd()} = {}) {
  assert.equal(base, PHOENIX_FUNDING_BASE, 'Protected main moved; reconcile the candidate before release');
  const actual = new Set(execFileSync('git', ['diff', '--name-only', `${base}...${head}`],
    {cwd, encoding:'utf8'}).trim().split('\n').filter(Boolean));
  assert.deepEqual([...actual].sort(), [...PHOENIX_FUNDING_PATHS].sort(),
    'Candidate contains paths outside the approved six-card and focused-test scope');
  const reviewed = execFileSync('git', ['rev-parse', 'b893a605aaad7c74a63534c287dca92aa63adf64:scripts/test-search-options.mjs'],
    {cwd, encoding:'utf8'}).trim();
  const committed = execFileSync('git', ['rev-parse', `${head}:scripts/test-search-options.mjs`],
    {cwd, encoding:'utf8'}).trim();
  const working = execFileSync('git', ['hash-object', 'scripts/test-search-options.mjs'],
    {cwd, encoding:'utf8'}).trim();
  assert.equal(reviewed, REVIEWED_SEARCH_OPTIONS_BLOB, 'Reviewed Phoenix search-options test blob changed');
  assert.equal(committed, REVIEWED_SEARCH_OPTIONS_BLOB, 'Unreviewed Phoenix search-options test commit');
  assert.equal(working, REVIEWED_SEARCH_OPTIONS_BLOB, 'Unreviewed Phoenix search-options test bytes');
  const category = 'scripts/test-category-search.mjs';
  assert.equal(execFileSync('git', ['rev-parse', `f3eb5a29207070f9b46991a3acc63210cfeb0320:${category}`],
    {cwd, encoding:'utf8'}).trim(), REVIEWED_CATEGORY_SEARCH_BLOB, 'Reviewed Phoenix category-search test blob changed');
  assert.equal(execFileSync('git', ['rev-parse', `${head}:${category}`],
    {cwd, encoding:'utf8'}).trim(), REVIEWED_CATEGORY_SEARCH_BLOB, 'Unreviewed Phoenix category-search test commit');
  assert.equal(execFileSync('git', ['hash-object', category],
    {cwd, encoding:'utf8'}).trim(), REVIEWED_CATEGORY_SEARCH_BLOB, 'Unreviewed Phoenix category-search test bytes');
  return actual;
}

export function verifyPhoenixFundingScopeInCi() {
  if (process.env.GITHUB_EVENT_NAME !== 'pull_request') return;
  const branch = process.env.GITHUB_HEAD_REF || '';
  const baseRef = process.env.GITHUB_BASE_REF || '';
  if (baseRef !== 'main') return;
  const changed = execFileSync('git', ['diff', '--name-only', `refs/remotes/origin/${baseRef}...HEAD`],
    {encoding:'utf8'}).trim().split('\n').filter(Boolean);
  if (branch !== PHOENIX_FUNDING_BRANCH && !changed.includes('.github/reader-qa/phoenix-funding-scope.mjs')) return;
  const liveBase = execFileSync('git', ['rev-parse', `refs/remotes/origin/${baseRef}`],
    {encoding:'utf8'}).trim();
  assert.equal(liveBase, PHOENIX_FUNDING_BASE, 'Protected main moved; reconcile and re-run checks');
  const paths = verifyPhoenixFundingScope({head:'HEAD'});
  console.log(`PASS exact Phoenix funding-years scope: ${paths.size} paths, base ${liveBase}`);
}
