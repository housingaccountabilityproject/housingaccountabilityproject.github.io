import assert from 'node:assert/strict';

// Independently reviewed additions to the Phoenix regional evidence browser, in display order.
export const creditSource = 'source-PHX-SRC-D16-LIHTC2026';
const december17Sources = [
  'source-PHX-SRC-FM17-HSC',
  'source-PHX-SRC-FM17-HEAT-FINAL',
  'source-PHX-SRC-FM17-HEAT-DEC15',
  'source-PHX-SRC-FM17-AFA1215',
];
export const decemberSourceIds = [creditSource, ...december17Sources];

export function decemberIndexIds(previous, view) {
  const ids = [...previous];
  function insertAfter(anchor, additions) {
    const position = ids.indexOf(anchor);
    assert.notEqual(position, -1, 'Missing reviewed insertion anchor: ' + anchor);
    ids.splice(position + 1, 0, ...additions);
  }
  if (view === 'all') insertAfter('PHX-WEB-036', ['PHX-FM17-002']);
  insertAfter('source-PHX-N19-03-01', [creditSource]);
  insertAfter('source-MC-PLAN-002', december17Sources);
  return ids;
}
