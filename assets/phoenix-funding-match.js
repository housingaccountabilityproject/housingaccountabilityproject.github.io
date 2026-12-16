/* The Explorer and regional search use the same public record identities. */
(() => {
  'use strict';
  const normalize = text => String(text ?? '').normalize('NFKC').toLowerCase()
    .replace(/[–—]/g, '-').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
  const aliases = {
    CDBG: 'Community Development Block Grant',
    HOME: 'HOME Investment Partnerships',
    ESG: 'Emergency Solutions Grants Emergency Shelter Grants',
    HOPWA: 'Housing Opportunities for Persons With AIDS',
    'Continuum of Care': 'CoC AZ-502',
    'Public Housing Capital Fund': 'CFP',
    'Housing Choice Vouchers': 'HCV',
    'Emergency Rental Assistance': 'ERA',
    'Family Self-Sufficiency': 'FSS',
    'Resident Opportunity and Supportive Services': 'ROSS',
    'Project-based rental assistance': 'PBRA',
    LIHTC: 'Low-Income Housing Tax Credit'
  };
  // Omit a repeated area code only in the display label. Search still uses the full record.
  window.phxFundingAgencyLabel = row =>
    row.area.endsWith(' · ' + row.agency) ? '' : row.agency;
  const recordsById = new Map(), index = new WeakMap();
  for (const row of window.PHXFunding?.rows || []) {
    const ids = [row.id, row.source, ...(row.aliases || '').split(/\s+/), ...(row.also || []).map(c => c.source)];
    for (const id of ids.filter(Boolean)) {
      const key = normalize(id);
      if (!recordsById.has(key)) recordsById.set(key, new Set());
      recordsById.get(key).add(row.id);
    }
  }
  function searchable(row) {
    if (!index.has(row)) {
      const program = aliases[row.program] || aliases[row.program.split('-')[0]] || '';
      const area = row.agency === '049013' ? 'Maricopa Urban County' : '';
      const text = [row.area, row.program, row.period, row.basis, row.stage, row.detail,
        row.agency, row.evidence, row.locator, row.note, row.amount, area, program,
        ...(row.also || []).map(c => c.locator)];
      index.set(row, normalize(text.join(' ')));
    }
    return index.get(row);
  }
  // Year labels on combined reports allow a free search for either year.
  // They cannot support assigning the amount to one of those years.
  window.phxFundingYear = (row, year) => {
    if (!year || String(row.year) === year || row.grantYear === year) return true;
    const span = normalize(row.year).match(/^(\d{4})-(\d{2}|\d{4})$/);
    if (!span) return false;
    const end = span[2].length === 4 ? span[2] : span[1].slice(0,2) + span[2];
    return year === span[1] || year === end;
  };
  // A free year term finds dated observations. The existing Funding period
  // filter admits only explicit period labels, never a vote or a closing date.
  window.phxFundingPeriod = (row, year) => {
    if (!year) return true;
    if (!/^\d{4}$/.test(row.year)) return false;
    if (row.grantYear === year) return true;
    const basis = normalize(row.basis + ' ' + row.period);
    const known = /fiscal year|calendar.year subsidy|program year|grant.year|grant identifier year|\b[cfp]y\s*\d{4}/.test(basis);
    if (['unknown','__unindexed','__unknown'].includes(year)) return !known;
    return known && String(row.year) === year;
  };
  let lastQuery, terms = [];
  window.phxFundingMatch = (row, query) => {
    if (lastQuery !== query) {
      lastQuery = query;
      terms = (normalize(query).replace(/[“”]/g, '"').match(/"[^"]+"|\S+/g) || [])
        .map(word => word.replace(/^"|"$/g, ''));
    }
    return terms.every(term => {
      // A cited identifier in secondary text must never create a funding match.
      if (/^\$[\d,]+(?:\.\d{1,2})?$/.test(term) || /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(term)) {
        return row.amount != null && Number(row.amount) === Number(term.replace(/[$,]/g,''));
      }
      if (recordsById.has(term)) return recordsById.get(term).has(row.id);
      if (/^(?:phx-fund|phx-src|src)-\d+$/.test(term)) return false;
      if (/^year:(?:unknown|(?:19|20)\d\d)$/.test(term))
        return window.phxFundingPeriod(row, term.slice(5));
      if (/^(?:19|20)\d\d$/.test(term)) return window.phxFundingYear(row, term);
      const period = term.match(/^(fy|cy|py)((?:19|20)\d\d)$/);
      if (period) {
        if (period[1] === 'fy' && row.grantYear) return row.grantYear === period[2];
        const basis = normalize(row.basis + ' ' + row.period);
        const kind = {fy:/fiscal|\bfy/, cy:/calendar|\bcy/, py:/program year|\bpy/};
        return kind[period[1]].test(basis) && String(row.year) === period[2];
      }
      return searchable(row).includes(term);
    });
  };
})();
