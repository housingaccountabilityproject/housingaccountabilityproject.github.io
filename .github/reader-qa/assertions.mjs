import assert from 'node:assert/strict';

const text = value => value.normalize('NFKC').replace(/\s+/g, ' ').trim();
const pdfText = value => text(value).replace(/\s/g, '');

export function checkEvidence(expectation, snapshot, mode) {
  const normalize = mode === 'pdf' ? pdfText : text;
  for (const expected of expectation.texts) {
    assert(normalize(snapshot.text).includes(normalize(expected)), `${mode}: approved wording missing: ${expected}`);
  }
  for (const expected of expectation.links) {
    if (mode === 'pdf') {
      assert(snapshot.links.some(link => link.href === expected.href), `pdf: wrong clickable destination: ${expected.label}`);
    } else {
      assert(snapshot.links.some(link => text(link.label) === expected.label && link.href === expected.href),
        `browser: wrong link: ${expected.label}`);
    }
  }
}

export function checkNegativeControls(expectation, snapshot, mode) {
  const primary = expectation.texts[0];
  const normalize = mode === 'pdf' ? pdfText : text;
  for (const replacement of ['', 'Unapproved replacement']) {
    const changed = normalize(snapshot.text).replace(normalize(primary), replacement);
    assert.throws(() => checkEvidence(expectation, {...snapshot,text:changed}, mode), /approved wording missing/);
  }
  for (const expected of expectation.links) {
    const wrongLinks = snapshot.links.map(link => link.href === expected.href
      ? {...link,href:'https://example.invalid/wrong-record'} : link);
    assert.throws(() => checkEvidence(expectation, {...snapshot,links:wrongLinks}, mode), /wrong/);
  }
}
