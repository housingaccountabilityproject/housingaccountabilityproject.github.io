/* Amounts and categorized research have separate counts and print scopes. */
(() => {
  'use strict';
  const rows = window.PHXFunding?.rows;
  const $ = id => document.getElementById(id);
  if (!rows?.length || !window.phxFundingMatch || $('search-form').hidden) return;

  const section = $('phx-amounts'), heading = $('phx-amount-heading');
  const previous = $('phx-previous'), next = $('phx-next'), size = 6;
  const research = $('results-title').closest('section');
  const dollars = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD',
    maximumFractionDigits:0});
  const cents = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});
  let matches = [], page = 1, signature, printing = false;

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }
  function entry(row, printed) {
    const item = document.createElement('li');
    const amount = row.amount == null || row.amount === '' ? 'View record' :
      (Number.isInteger(Number(row.amount)) ? dollars : cents).format(row.amount);
    const record = element('a', [amount, row.program, row.area].join(' · '));
    record.href = 'records.html#' + encodeURIComponent(row.id);
    if (!printed) {
      record.id = 'amount-' + row.id;
      record.setAttribute('aria-label', [record.textContent, row.period, row.stage, row.id].join(' · '));
      record.addEventListener('click', () => save(record.id));
    }
    const grant = row.grantYear ? 'Grant FY' + row.grantYear : '';
    const label = [row.id, window.phxFundingAgencyLabel(row), row.period, row.basis, grant, row.stage].filter(Boolean).join(' · ');
    item.append(record, element('p', label));
    if (row.detail && row.detail !== row.stage) item.append(element('p', row.detail));
    if (row.note) item.append(element('p', row.note));
    const citations = [row, ...(row.also || [])];
    const aliases = (row.aliases || '').split(/\s+/).filter(id => id && !citations.some(c => c.source === id));
    if (aliases.length) item.append(element('p', 'Other source IDs · ' + aliases.join(', ')));
    for (const citation of citations) {
      const source = element('a', citation.source + ' · ' + citation.locator);
      source.href = citation.url;
      source.target = '_blank';
      source.rel = 'noopener';
      item.append(source);
    }
    return item;
  }

  // Use the current tab's history entry, just like the category list. The
  // reader's search words never need to travel to the record or its issuer.
  function save(focus) {
    history.replaceState({...history.state, phxAmounts:{signature, page, focus}}, '');
  }
  function showPage(focus) {
    const pages = Math.ceil(matches.length / size);
    const start = (page - 1) * size;
    $('phx-amount-count').textContent = matches.length + (matches.length === 1 ? ' funding record' : ' funding records')
      + ' · Showing ' + (start + 1) + '–' + Math.min(start + size, matches.length);
    $('phx-amount-list').replaceChildren(...matches.slice(start, start + size).map(row => entry(row, false)));
    $('phx-amount-pages').hidden = pages === 1;
    $('phx-page').textContent = 'Page ' + page + ' of ' + pages;
    previous.disabled = page === 1;
    next.disabled = page === pages;
    if (focus) {
      heading.focus({preventScroll:true});
      heading.scrollIntoView({block:'start'});
      save(heading.id);
    }
  }
  function render(restore = false) {
    const category = document.querySelector('[data-category][aria-pressed="true"]').dataset.category;
    const filter = category === 'all' ? '' : $('category-filter').value;
    const query = $('query').value.trim();
    const key = JSON.stringify([category, filter, query]);
    if (key === signature && !restore) return;
    signature = key;
    const active = category === 'funding' || category === 'all' || (category === 'sources' && !filter);
    matches = active && (query || filter) ? rows.filter(row =>
      window.phxFundingPeriod(row, filter) && window.phxFundingMatch(row, query)) : [];
    section.hidden = !matches.length;
    research.hidden = matches.length > 0 && !$('empty').hidden;
    $('phx-jump').hidden = research.hidden;
    if (!matches.length) {
      $('phx-amount-list').replaceChildren();
      return;
    }
    const prior = restore && history.state?.phxAmounts;
    const saved = prior?.signature === signature ? prior : null;
    page = saved?.page > 0 && saved.page <= Math.ceil(matches.length / size) ? saved.page : 1;
    showPage(false);
    if (saved?.focus) $(saved.focus)?.focus({preventScroll:true});
  }
  previous.addEventListener('click', () => { page--; showPage(true); });
  next.addEventListener('click', () => { page++; showPage(true); });
  // Category changes, restored links and resets all update the live count.
  new MutationObserver(() => render()).observe($('count'), {childList:true});
  window.addEventListener('popstate', () => render(true));
  window.addEventListener('pageshow', e => { if (e.persisted) render(true); });
  render(performance.getEntriesByType('navigation')[0]?.type === 'back_forward');

  $('phx-amount-print').addEventListener('click', () => {
    printing = true;
    try { window.print(); } finally { printing = false; }
  });
  window.addEventListener('beforeprint', () => {
    if (!matches.length || document.body.classList.contains('show-print-view')) return;
    const sheet = $('print-sheet'), list = document.createElement('ul');
    const start = (page - 1) * size, shown = matches.slice(start, start + size);
    if (printing || research.hidden) sheet.replaceChildren();
    list.className = 'phx-amount-list';
    list.append(...shown.map(row => entry(row, true)));
    sheet.append(element('h2', 'Phoenix & Maricopa County · Funding Explorer'),
      element('p', $('phx-amount-count').textContent + ' · Current funding page only'), list);
  });
})();
