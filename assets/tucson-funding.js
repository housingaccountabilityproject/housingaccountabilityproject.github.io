/* The table, results and direct links all use the original record node. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const info = JSON.parse($('tf-index').textContent);
  const fields = {
    query: $('catalog-search'), filter: $('catalog-filter'), basis: $('catalog-basis'),
    fundingYear: $('catalog-funding-year'), measure: $('catalog-measure'), area: $('catalog-area')
  };
  const grid = $('catalog-grid'), detail = $('tf-detail'), results = $('tf-results');
  const surface = 'catalog-funding-explorer.html';
  const fold = value => value.normalize('NFKC').toLowerCase().replace(/[–—]/g, '-');
  const group = name => name === 'Housing Choice Vouchers' ? 'hcv' : fold(name);
  const make = (tag, text, cls) => {
    const el = document.createElement(tag);
    el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  const records = new Map();
  const entries = [];
  const summaries = new Map();
  const program = $('tf-program');
  function chart() {
    for (const el of document.querySelectorAll('[data-chart]')) el.hidden = el.dataset.chart !== program.value;
  }
  program.addEventListener('change', chart);
  chart();
  if (!window.HAPListBrowser || !window.HAPSearchOptions) return;

  // Leave contextual articles at their old bookmarks. Use short links to those
  // articles in the result grid and the full originals for the printed register.
  const order = [...grid.querySelectorAll('[data-catalog-entry]')].map(el => el.id);
  for (const id of Object.keys(info)) if (!order.includes(id)) order.push(id);
  for (const id of order) {
    const item = info[id], original = $(id);
    const annotation = window.HAPFundingPeriods?.get('tucson', id);
    if (annotation) window.HAPFundingPeriods.decorate(original, annotation);
    let card = original;
    if (original.parentElement !== grid) {
      card = make('article', '', 'card');
      card.id = 'summary-' + id;
      card.dataset.catalogEntry = '';
      card.append(make('p', item.measure, 'meta'),
        make('h3', original.querySelector('h2,h3').textContent), make('p', annotation?.programPeriod.label || item.area));
      grid.append(card);
    }
    const link = make('a', 'View record · ' + (id.startsWith('fund-') ? id.toUpperCase() : item.aliases[0] || item.program), 'tf-open screen-only');
    link.href = '#' + id;
    link.id = 'open-' + id;
    card.append(link);
    const terms = [id, item.program, item.area, item.measure, ...item.aliases, ...item.sources,
      ...item.periods.flat(), original.textContent].join(' ');
    const row = {id, item, original, card, text: fold(terms), numbers: terms.replace(/[$,]/g, '')};
    records.set(id, row);
    summaries.set(card, row);
    entries.push(card);
  }
  grid.classList.add('tf-active');
  const values = Object.values(info);
  function fill(select, list, value = x => x) {
    for (const label of list) select.add(new Option(label, value(label)));
  }
  const unique = items => [...new Set(items)].sort((a,b) => a.localeCompare(b));
  fill(fields.filter, unique(values.map(r => r.program)), group);
  fill(fields.basis, unique(values.flatMap(r => r.periods.map(p => p[0]))));
  fill(fields.measure, unique(values.map(r => r.measure)));
  fill(fields.area, unique(values.map(r => r.area)));
  fill(fields.fundingYear, unique(values.flatMap(r => r.periods.map(p => p[1])).filter(Boolean)).reverse());
  for (const field of Object.values(fields)) field.value = '';
  const notice = window.HAPListBrowser.notice($('tf-pager'));
  const count = $('catalog-count');
  let printing, navigation, active, slot;
  const pager = window.HAPListBrowser.create({
    id: 'catalog', label: 'funding records', entries, count, focusTarget: count,
    empty: $('catalog-empty'), mount: $('tf-pager'),
    onPage: () => { navigation?.commit(); printing?.update(); }
  });
  function state() {
    return {...Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, el.value])),
      page: pager.page(), chart: program.value};
  }
  function restore(saved) {
    closeDetail();
    for (const [key, field] of Object.entries(fields)) {
      field.value = typeof saved[key] === 'string' ? saved[key].slice(0,4096) : '';
      if (field.selectedIndex === -1) field.selectedIndex = 0;
    }
    if ([...program.options].some(o => o.value === saved.chart)) program.value = saved.chart;
    chart();
    filter();
    pager.setPage(saved.page || 1);
    printing?.update();
  }
  const privacy = window.HAPSearchOptions.register({
    surface, mount: document.querySelector('.search-print-toolbar'), state,
    restore: saved => { restore(saved); navigation?.commit(); }
  });
  function filter() {
    privacy.clearLink();
    notice.textContent = '';
    const s = state(), terms = fold(s.query.trim()).split(/\s+/);
    const matches = entries.filter(card => {
      const {item, id, text, numbers} = summaries.get(card);
      if ((s.filter && group(item.program) !== s.filter) || (s.measure && item.measure !== s.measure) ||
          (s.area && item.area !== s.area)) return false;
      if (!item.periods.some(([basis,year]) => (!s.basis || s.basis === basis) && (!s.fundingYear || s.fundingYear === year))) return false;
      return terms.every(term => {
        if (/^fund-pub-\d+$/.test(term) || (records.has(term) && /^(?:ffy|cfp-az)/.test(term))) return term === id;
        if (/^src-\d+$/.test(term)) return item.sources.includes(term.toUpperCase());
        if (/^[fq]-\d+$/.test(term)) return item.aliases.includes(term.toUpperCase());
        if (/^\$[\d,]+(?:\.\d{1,2})?$/.test(term) || /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(term)) {
          const value = Number(term.replace(/[$,]/g, ''));
          return [...text.matchAll(/\$([\d,]+(?:\.\d{1,2})?)/g)].some(m => Number(m[1].replace(/,/g, '')) === value);
        }
        if (/^\$?[\d,]+(\.\d+)?$/.test(term)) return numbers.includes(term.replace(/[$,]/g, ''));
        return text.includes(term);
      });
    });
    pager.update(matches);
    printing?.update();
    document.dispatchEvent(new Event('hapfilterschange'));
  }
  function closeDetail() {
    if (active) {
      slot.replaceWith(active.original);
      active.original.hidden = !pager.current().includes(active.card) && active.original === active.card;
      active = null;
    }
    detail.hidden = true;
    results.hidden = false;
    $('tf-target').replaceChildren();
  }
  function show(id, focus = true) {
    closeDetail();
    active = records.get(id);
    if (!active && !/^fund-pub-/.test(id)) return;
    results.hidden = true;
    detail.hidden = false;
    if (active) {
      slot = document.createComment('record position');
      active.original.replaceWith(slot);
      active.original.hidden = false;
      $('tf-target').append(active.original);
    } else {
      $('tf-target').append(make('p','This funding record is unavailable. Check the ID or search the register.'));
    }
    const target = active?.original || $('tf-target');
    target.tabIndex = -1;
    if (focus) {
      target.focus({preventScroll:true});
      detail.scrollIntoView({block:'start',behavior:'instant'});
    }
  }
  function route() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)).toLowerCase(); } catch { return; }
    if (records.has(id) || id.startsWith('fund-pub-')) show(id);
    else if (!detail.hidden) closeDetail();
  }
  function resetView() {
    if (!detail.hidden || location.hash.startsWith('#hap-search=')) {
      closeDetail();
      history.replaceState({}, '', location.pathname);
    }
  }
  function changed(kind) {
    resetView();
    filter();
    navigation.commit(kind);
  }
  for (const field of Object.values(fields)) {
    const typing = field === fields.query;
    field.addEventListener(typing ? 'input' : 'change', () => changed(typing ? 'typing' : 'filter'));
  }
  function start(query) {
    resetView();
    privacy.reset();
    restore({query});
    navigation.commit();
    fields.query.focus();
  }
  $('catalog-clear').addEventListener('click', () => start(''));
  for (const button of document.querySelectorAll('[data-query]')) button.addEventListener('click', () => start(button.dataset.query));
  $('tf-example').addEventListener('click', () => {
    const home = document.querySelector('[data-amount="HOME"][aria-label*="FY2025"]');
    if (home) start(info[home.hash.slice(1)].sources[0]);
  });
  $('tf-site').href = 'search.html#hap-search=' + encodeURIComponent(JSON.stringify({
    version:1, surface:'category-tucson', state:{scope:'tucson',category:'funding'}
  }));
  const ref = document.referrer && new URL(document.referrer);
  const fromSearch = ref && ref.origin === location.origin && /\/search(?:-all)?\.html$/.test(ref.pathname);
  $('tf-back').addEventListener('click', () => {
    if (history.state?.fundingOrigin) {
      // This control returns to the results. Browser Back instead restores the opener.
      window.addEventListener('popstate', () => {
        count.focus({preventScroll:true});
        requestAnimationFrame(() => count.scrollIntoView({block:'center', behavior:'instant'}));
      }, {once:true});
      return history.back();
    }
    if (fromSearch && history.length > 1) return history.back();
    resetView();
    navigation.replace();
    fields.query.focus();
    $('catalog-title').scrollIntoView({block:'start',behavior:'instant'});
  });
  // Keep ordinary queries and all five filters in this tab, outside the URL.
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        link.origin !== location.origin || link.pathname !== location.pathname || !records.has(link.hash.slice(1))) return;
    event.preventDefault();
    if (!detail.hidden) {
      history.replaceState(history.state, '', link.hash);
    } else {
      navigation.replace();
      history.pushState({fundingOrigin:true}, '', link.hash);
    }
    show(link.hash.slice(1));
  });
  restore(window.HAPSearchOptions.incoming(surface) || {});
  navigation = window.HAPListBrowser.history({key:'catalog',state,restore});
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  route();
  const originals = cards => cards.map(card => summaries.get(card).original);
  printing = window.HAPSearchPrint?.register({
    title:'Tucson & Pima County funding records', privacy,
    results:() => originals(pager.matches()), currentResults:() => originals(pager.current()),
    describe:() => ['Search: ' + fields.query.value, ...Object.values(fields).slice(1).map(field =>
      field.labels[0].textContent + ' · ' + field.selectedOptions[0].textContent)],
    snapshot:'Each figure keeps its own period, financial measure and source. Do not sum unlike measures.'
  });
})();
