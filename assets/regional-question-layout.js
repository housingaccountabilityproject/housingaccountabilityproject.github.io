/* One screen layout for the two existing trackers. Their records and tools are not regenerated. */
(() => {
  'use strict';
  const make = (tag, text, name) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (name) node.className = name;
    return node;
  };
  const known = 'What we know';
  const needed = 'What’s still needed';
  const record = 'Read the record';
  const later = 'Earlier notes and revisions';
  function arrange() {
    const main = document.querySelector('body.city-site > main#main');
    if (!main) return;
    const tucson = location.pathname.endsWith('/questions-records.html') && document.body.classList.contains('city-tucson');
    const phoenix = location.pathname.endsWith('/phoenix/questions.html') && document.body.classList.contains('city-phoenix');
    if (!tucson && !phoenix) return;
    const hero = main.querySelector(tucson ? ':scope > .hero' : ':scope > .connections-intro');
    const workspace = main.querySelector(tucson ? ':scope > .main-content' : ':scope > .connection-workspace');
    const heading = hero?.querySelector('h1');
    const region = hero?.querySelector(tucson ? '.kicker' : '.eyebrow');
    const search = workspace?.querySelector(tucson ? '#catalog-search' : '#connection-query');
    const searchLabel = workspace?.querySelector(tucson ? 'label[for="catalog-search"]' : 'label[for="connection-query"]');
    const searchBar = search?.closest(tucson ? '.toolbar' : 'form');
    const catalog = tucson ? workspace?.querySelector('[aria-labelledby="catalog-title"]') : null;
    const cards = [...(workspace?.querySelectorAll(tucson ? '[data-catalog-entry]' : '[data-connection-entry]') || [])];
    if (!hero || !heading || !region || !workspace || !searchBar || !searchLabel || !cards.length || (tucson && !catalog)) return;

    main.classList.add('regional-evidence-ready','regional-questions-ready');
    hero.classList.add('regional-evidence-hero');
    workspace.classList.add('regional-evidence-workspace');
    region.classList.add('regional-question-region');
    region.textContent = tucson ? 'Tucson & Pima County' : 'Phoenix & Maricopa County';
    heading.textContent = 'Questions & Records';
    searchLabel.textContent = 'Search questions';

    const notes = make('details', null, 'regional-question-page-notes');
    notes.id = 'tracker-notes';
    notes.append(make('summary', later));
    const links = make('nav',null,'regional-evidence-shortcuts');
    links.setAttribute('aria-label','Question tracker shortcuts');
    for (const [label,target] of [['Search questions',search.id],[later,notes.id]]) {
      const link = make('a',label);
      link.href = '#' + target;
      links.append(link);
    }
    heading.parentElement.append(links);
    links.firstElementChild.addEventListener('click', () => search.focus({preventScroll:true}));
    links.lastElementChild.addEventListener('click', () => { notes.open = true; });
    if (tucson) {
      const context = [...workspace.children].filter(node=>node.matches('.meta,.subnav'));
      const jumpLinks = workspace.querySelector(':scope > .section-links');
      const caveat = workspace.querySelector(':scope > .notice');
      const introduction = catalog.querySelector(':scope > .intro');
      const archive = [...workspace.children].filter(node => node.tagName==='SECTION' && node!==catalog && !node.querySelector('#record-request'));
      notes.append(...context,...archive);
      if (jumpLinks) searchBar.after(jumpLinks);
      if (introduction) searchBar.after(introduction);
      if (caveat) searchBar.after(caveat);
      workspace.append(notes);
      for (const card of cards) {
        const title = card.querySelector(':scope > h3');
        if (!title) continue;
        const status = card.querySelector(':scope > .statusline');
        if (status) title.after(status);
        (status || title).after(make('h4',known,'regional-question-label'));
        const pending = [...card.children].find(node => node.matches('p.limit') || /^Next:/.test(node.textContent.trim()));
        if (pending) pending.before(make('h4', /^Resolved scope:/.test(pending.textContent.trim()) ? 'Scope of answer' : needed, 'regional-question-label'));
        const firstLink = card.querySelector(':scope > .links > a, :scope > .question-index');
        if (firstLink) {
          firstLink.textContent = record;
          firstLink.classList.add('regional-question-record');
        }
        const history = [...card.children].filter(node => node.matches('p.note') || /^November 27 follow-up:/.test(node.textContent.trim()));
        if (history.length) {
          const detail = make('details',null,'regional-question-card-notes');
          detail.append(make('summary',later),...history);
          card.append(detail);
        }
      }
    } else {
      const alert = main.querySelector(':scope > .connections-note');
      if (alert) searchBar.after(alert);
      const snapshot = hero.querySelector('.connection-snapshot');
      const publicationTime = hero.querySelector('#research-publication-time');
      if (snapshot) notes.append(snapshot);
      if (publicationTime) notes.append(publicationTime);
      workspace.append(notes);
      for (const card of cards) {
        const headings = card.querySelectorAll('.question-evidence > h3');
        if (headings.length === 1) {
          headings[0].textContent = known;
          headings[0].classList.add('regional-question-label');
        } else if (headings.length === 2) {
          headings[0].textContent = known;
          headings[1].textContent = needed;
          for (const heading of headings) heading.classList.add('regional-question-label');
        }
        const disclosure = card.querySelector('.tracker-sources > details > summary');
        if (disclosure) {
          disclosure.textContent = record;
          disclosure.classList.add('regional-question-record');
        }
      }
    }
    // City Layout opens disclosures for later hash changes. Also handle the
    // initial fragment, which may have been processed before the layout loaded.
    let target;
    try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); }
    catch { return; }
    if (target?.closest('.regional-question-page-notes,.regional-question-card-notes')) {
      for (let node = target; node && node!==main; node=node.parentElement) {
        if (node.tagName==='DETAILS') node.open = true;
      }
      requestAnimationFrame(() => target.scrollIntoView({block:'start'}));
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',arrange,{once:true});
  else arrange();
})();
