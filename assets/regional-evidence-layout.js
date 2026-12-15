/* Only the two regional evidence indexes: reuse the published records and controls. */
(() => {
  'use strict';
  function arrangeEvidence() {
    const main = document.querySelector('body.city-site > main#main');
    if (!main) return;
    const path = location.pathname;
    const tucson = /\/evidence\.html$/.test(path) && document.body.classList.contains('city-tucson');
    const phoenix = /\/phoenix\/records\.html$/.test(path) && document.body.classList.contains('city-phoenix');
    if (!tucson && !phoenix) return;
    const hero = main.querySelector(tucson ? ':scope > .hero' : ':scope > .records-intro');
    const workspace = main.querySelector(tucson ? ':scope > .main-content' : ':scope > .records-workspace');
    const search = main.querySelector(tucson ? '#search' : '#record-query');
    const questions = tucson && workspace?.querySelector(':scope > #questions-section');
    const results = phoenix && workspace?.querySelector(':scope > #record-results');
    const cautions = hero?.querySelector(':scope > p:nth-of-type(3)');
    const oldLinks = hero?.querySelector(':scope > p:nth-of-type(2)');
    const intro = hero?.querySelector(':scope > p:nth-of-type(1)');
    if (!hero || !workspace || !search || !cautions || !oldLinks || !intro || !(questions || results)) return;

    const el = (tag, text, className) => {
      const node = document.createElement(tag);
      if (text) node.textContent = text;
      if (className) node.className = className;
      return node;
    };
    const notes = el('section', null, 'regional-evidence-notes');
    notes.id = 'regional-evidence-methods';
    notes.append(el('p', 'Original records', 'regional-evidence-kicker'), el('h2', 'Sources & methods'));
    const guide = el('details', null, 'regional-evidence-guide');
    guide.append(el('summary', 'How to read the evidence'));
    const shortcuts = el('nav', null, 'regional-evidence-shortcuts');
    shortcuts.setAttribute('aria-label', 'Evidence shortcuts');
    for (const [label, target] of [['Search the evidence', search.id], ['Sources & methods', notes.id]]) {
      const link = el('a', label);
      link.href = '#' + target;
      shortcuts.append(link);
    }
    intro.after(shortcuts);
    const caution = el('aside', null, 'regional-evidence-caution');
    caution.append(el('strong', 'Read the stage as well as the number.'), cautions);
    workspace.prepend(caution);
    notes.append(oldLinks, guide);

    if (tucson) {
      const jump = workspace.querySelector(':scope > .page-jump');
      if (jump) guide.append(jump);
      const tail = [...workspace.children].slice([...workspace.children].indexOf(questions) + 1);
      const printRow = workspace.querySelector('#print-all')?.parentElement;
      if (printRow) guide.before(printRow);
      guide.append(...tail);
      workspace.append(notes);
    } else {
      const indexMethod = hero.querySelector('.index-method');
      const publicationHistory = hero.querySelector('#research-publication-time');
      const primer = main.querySelector(':scope > #city-funding-primer');
      const boundary = main.querySelector(':scope > .records-boundary');
      if (indexMethod) guide.append(indexMethod);
      if (publicationHistory) guide.append(publicationHistory);
      if (primer) guide.append(primer);
      if (boundary) guide.append(boundary);
      results.before(notes);
    }
    main.classList.add('regional-evidence-ready');
    hero.classList.add('regional-evidence-hero');
    workspace.classList.add('regional-evidence-workspace');
    // Keep all guide content available in the complete print, without leaving it
    // open when the reader returns to the screen.
    let openedForPrint = false;
    window.addEventListener('beforeprint', () => {
      if (!guide.open) { guide.open = true; openedForPrint = true; }
    });
    window.addEventListener('afterprint', () => {
      if (openedForPrint) guide.open = false;
      openedForPrint = false;
    });
    // City Layout handles subsequent fragments; the moved nodes may have been
    // visible when it handled the initial fragment before we added disclosures.
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
    const target = document.getElementById(id);
    // A cold link may arrive before this generated section exists. Leave a
    // restored history entry or a newer reader navigation at its own position.
    if (target === notes && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') {
      requestAnimationFrame(() => {
        if (location.hash === '#' + notes.id && window.scrollY === 0) {
          notes.scrollIntoView({block:'start'});
        }
      });
    } else if (target && guide.contains(target)) {
      for (let node = target; node && node !== notes; node = node.parentElement) {
        if (node instanceof HTMLDetailsElement) node.open = true;
      }
      requestAnimationFrame(() => target.scrollIntoView({block:'start'}));
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrangeEvidence, {once:true});
  else arrangeEvidence();
})();
