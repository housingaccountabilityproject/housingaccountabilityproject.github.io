/* The approved compact introductions. The original public evidence stays in its source HTML. */
const hapOverviewCopy = {
  "tucson": "<header class=\"mockhero\"><div class=\"mockbrand\"><img alt=\"\" src=\"../assets/brand/logo-mark.svg\"> Housing Accountability Project</div>\n<div data-overview-title></div><p>Follow housing funding, explore reported results, and see what’s still unknown.</p>\n<nav aria-label=\"Explore Tucson research\"><a href=\"../housing-projects.html\">Projects</a><a href=\"../funding-explorer.html\">Funding</a><a href=\"../questions-records.html\">Questions</a><a href=\"#sources\">Browse the evidence</a></nav><p class=\"mockhelp\"><a href=\"../housing-help.html\">Find housing help</a></p></header><section class=\"mockfinding\"><p class=\"mockeyebrow\">Selected findings</p><h2>What the records say</h2><div class=\"mockcards\">\n<article><h3>$1.5 million reallocated</h3><p>Tucson adopted a CDBG category transfer on October 6, 2026. It moved existing resources; it was not a new award or verified spending.</p><a href=\"../findings.html#f-001\">Read the CDBG record</a></article><article><h3>Milagro apartment count differs</h3><p>City Housing reported 63 apartments and City Planning listed 66. The records do not resolve the difference or verify current vacancies.</p><a href=\"../findings.html#f-004\">Read the Milagro record</a></article><article><h3>Two Amazon projects, not one</h3><p>The 59-apartment Flats development and the 30-studio motel conversion are separate. Their counts describe different projects.</p><a href=\"../findings.html#f-011\">Read the Amazon projects record</a></article></div></section>",
  "phoenix": "<header class=\"mockhero\"><div class=\"mockbrand\"><img alt=\"\" src=\"../assets/brand/logo-mark.svg\"> Housing Accountability Project</div>\n<div data-overview-title></div><p>Follow housing funding, explore reported results, and see what’s still unknown.</p>\n<nav aria-label=\"Explore Phoenix research\"><a href=\"projects.html\">Projects</a><a href=\"records.html#view-funding\">Funding</a><a href=\"questions.html\">Questions</a><a href=\"#sources\">Browse the evidence</a></nav><p class=\"mockhelp\"><a href=\"housing-help.html\">Find housing help</a></p></header><section class=\"mockfinding\"><p class=\"mockeyebrow\">Selected findings</p><h2>What the records say</h2><div class=\"mockcards\">\n<article><h3>53 apartments reported completed</h3><p>Phoenix’s draft FY2025–26 report lists 25th @ Bell as complete. It does not verify occupancy or vacancies.</p><a href=\"projects/25th-at-bell.html#BELL-01\">Read the Bell record</a></article>\n<article><h3>132 and 105 apartments planned</h3><p>A June 17, 2026 City Council report describes two separate Moreland phases. These are planned counts, not completions.</p><a href=\"projects/moreland.html#scope\">Read the Moreland record</a></article>\n<article><h3>$43.1 million financing closing</h3><p>Phoenix IDA reports a December 2025 closing for Moreland I. That does not establish City spending or final cost.</p><a href=\"records.html#PHX-WEB-009\">Read the financing record</a></article></div></section>",
  "panel": "<section class=\"mockresearch\"><div class=\"mockrow\"><div><p class=\"mockeyebrow\">Full research</p><h2>Go deeper</h2></div><button id=\"show-all\" type=\"button\">Show all research</button></div><p class=\"mockintro\">Original findings, dates and qualifications are kept here.</p><details class=\"mockgroup\"><summary><strong>Dated updates</strong><span>Planning, housing counts, public input and earlier findings</span></summary><div class=\"mockcontent\"></div></details><details class=\"mockgroup\"><summary><strong>Projects, funding &amp; housing need</strong><span>Reported results, project plans, funding records and context</span></summary><div class=\"mockcontent\"></div></details><details class=\"mockgroup\"><summary><strong>Open questions</strong><span>What the evidence still cannot answer</span></summary><div class=\"mockcontent\"></div></details><section id=\"overview-sources\" class=\"mocksources\"><p class=\"mockeyebrow\">Original records</p><h2>Sources &amp; methods</h2><p>Find the original documents and page references. Check each record’s date and what it can establish.</p><a class=\"mockprimary\" href=\"https://housingaccountabilityproject.org/phoenix/records.html\" target=\"_blank\" rel=\"noopener noreferrer\">Browse the evidence</a><details class=\"mockgroup\"><summary><strong>Source notes &amp; research method</strong><span>Read the full citations, record IDs and research qualifications</span></summary><div class=\"mockcontent\"></div></details></section><details class=\"mockgroup\"><summary><strong>Original overview guide</strong><span>Opening notes, navigation, and examples from the original snapshot</span></summary><div class=\"mockcontent\"></div></details></section>",
  "evidence": {
    "tucson": "../evidence.html#sources-section",
    "phoenix": "records.html"
  }
};

(() => {
  const root = document.getElementById('main');
  const city = document.body.classList.contains('tucson-overview') ? 'tucson' :
    document.body.classList.contains('phoenix-overview') ? 'phoenix' : '';
  if (!root || !city) return;
  const read = root.querySelector(`.${city}-overview-reading`);
  const jump = root.querySelector(`#${city}-page-contents`);
  const library = read?.querySelector(':scope > .city-evidence-library');
  const full = library?.querySelector(':scope > .city-full-research');
  const guide = read?.querySelector(':scope > .city-reading-guide');
  const archivedHero = root.querySelector('.city-overview-hero');
  const title = archivedHero?.querySelector('h1');
  const snapshot = [...(archivedHero?.querySelectorAll('.city-hero-date') ?? [])]
    .find(paragraph => paragraph.querySelector('time'));
  if (!read || !jump || !full || !guide || !title || !snapshot) return; // Intact original page if the structure differs.

  const destination = document.createElement('template');
  destination.innerHTML = hapOverviewCopy[city] + hapOverviewCopy.panel;
  const fragment = destination.content;
  const hero = fragment.querySelector('.mockhero');
  hero.querySelector('[data-overview-title]').replaceWith(title);
  snapshot.dataset.overviewSnapshot = '';
  hero.append(snapshot);
  const panel = fragment.querySelector('.mockresearch');
  const [updates, projects, questions, sources, guideBox] = panel.querySelectorAll('.mockcontent');
  const sourcePanel = panel.querySelector('#overview-sources');
  const original = [...root.children].filter(n => !n.contains(read));
  const readChildren = [...read.children];
  const fullChildren = [...full.children];

  const projectsId = city === 'tucson' ? new Set(['dashboard']) : new Set(['delivery', 'planned', 'funding', 'need']);
  const updateIds = new Set(['latest-updates', 'correction-history', 'research', 'findings']);
  const route = (node, box) => box.append(node);
  for (const node of fullChildren) {
    if (projectsId.has(node.id)) route(node, projects);
    else if (node.id === 'questions') route(node, questions);
    else if (['records', 'methodology', 'sources'].includes(node.id)) route(node, sources);
    else if (updateIds.has(node.id) || node.classList.contains('update-archive')) route(node, updates);
    else route(node, guideBox);
  }
  if (city === 'tucson') {
    route(guide.querySelector('#guide-projects'), projects);
    route(guide.querySelector('#guide-questions'), questions);
  }
  for (const node of readChildren) {
    if (node === library) {
      const label = library.querySelector(':scope > summary');
      const preserved = document.createElement('p');
      preserved.id = label.id;
      preserved.textContent = label.textContent;
      route(preserved, guideBox);
    } else if (node.id === 'phoenix-source-notes-nov19') route(node, sources);
    else if (node.id) route(node, updates);
    else route(node, guideBox);
  }
  for (const node of original) route(node, guideBox);
  route(jump, guideBox);
  sourcePanel.querySelector('.mockprimary').setAttribute('href', hapOverviewCopy.evidence[city]);

  // Old Phoenix Sources & Methods bookmarks should land on the new visible panel.
  const formerSources = sources.querySelector('#sources');
  if (formerSources) {
    formerSources.removeAttribute('id');
    sourcePanel.id = 'sources';
  }
  fragment.querySelector('.mockhero a[href="#sources"]').setAttribute('href', '#' + sourcePanel.id);
  root.replaceChildren(fragment);
  root.classList.add('mockmain');
  document.body.classList.add('hap-compact-ready');

  const groups = [...root.querySelectorAll('.mockgroup')];
  const button = root.querySelector('#show-all');
  const refresh = () => {
    const all = groups.every(group => group.open);
    button.textContent = all ? 'Collapse all research' : 'Show all research';
  };
  button.addEventListener('click', () => {
    const open = !groups.every(group => group.open);
    groups.forEach(group => { group.open = open; });
    refresh();
  });
  groups.forEach(group => group.addEventListener('toggle', refresh));

  function reveal() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
    const target = document.getElementById(id);
    if (!target || !root.contains(target)) return;
    for (let p = target.parentElement; p && p !== root; p = p.parentElement) {
      if (p.tagName === 'DETAILS') p.open = true;
    }
    // Rebuilding these overviews moves the source sections. Restore the
    // keyboard starting point as well as the scroll position for a deep link.
    if (!target.matches('[tabindex],a[href],button,input,select,textarea,summary')) {
      // The last Tucson source section has no interactive children.
      // A regular tab stop lets Chromium leave the disclosure in reading order.
      target.tabIndex = city === 'tucson' && id === 'methodology' ? 0 : -1;
    }
    target.focus({preventScroll:true});
    requestAnimationFrame(() => target.scrollIntoView({block: 'start'}));
  }
  addEventListener('hashchange', reveal);
  root.addEventListener('click', event => {
    const a = event.target.closest('a[href^="#"]');
    if (a && a.hash === location.hash) reveal();
  });
  let closed = null;
  addEventListener('beforeprint', () => {
    if (closed !== null) return;
    closed = [...root.querySelectorAll('details:not([open])')];
    closed.forEach(group => { group.open = true; });
  });
  addEventListener('afterprint', () => {
    closed?.forEach(group => { group.open = false; });
    closed = null;
  });
  reveal();
})();
