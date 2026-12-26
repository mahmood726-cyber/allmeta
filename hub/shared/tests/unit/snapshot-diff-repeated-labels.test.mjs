// Snapshot diff kept one row per study label, so a change in, or the loss of, any earlier row of a study with several
// outcomes or arms was reported as "no semantic changes".
// Run from the repository root: node --test hub/shared/tests/unit/snapshot-diff-repeated-labels.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../../../../shared/snapshot-diff.js');
const row = (label, est) => ({ label, est, se: 0.1 });
const sum = (a, b) => { const s = D.diffJson({ studies: a }, { studies: b }).summary; return [s.studiesAdded, s.studiesRemoved, s.studiesChanged]; };

test('a change in the first of two rows with one label is found and named', () => {
  const a = [row('Smith 2020', 0.1), row('Smith 2020', 0.3)], b = [row('Smith 2020', 0.9), row('Smith 2020', 0.3)];
  assert.deepEqual(sum(a, b), [0, 0, 1]);
  assert.match(D.renderHtml(D.diffJson({ studies: a }, { studies: b })), /Smith 2020 \(row 1\)\.est/);
});
test('a lost or an extra row with a repeated label is counted', () => {
  assert.deepEqual(sum([row('S', 0.1), row('S', 0.3)], [row('S', 0.3)]), [0, 1, 0]);
  assert.deepEqual(sum([row('S', 0.3)], [row('S', 0.1), row('S', 0.3)]), [1, 0, 0]);
  assert.deepEqual(sum([], [row('S', 0.1), row('S', 0.3)]), [2, 0, 0]);
});
test('re-ordering, also of rows that share a label, is still no difference', () => {
  assert.deepEqual(sum([row('S', 0.1), row('T', 1), row('S', 0.3)], [row('S', 0.3), row('S', 0.1), row('T', 1)]), [0, 0, 0]);
});
test('single labels are compared as before', () => {
  assert.deepEqual(sum([row('S', 0.1), row('T', 1)], [row('S', 0.2), row('U', 1)]), [1, 1, 1]);
});
