// Two exports that are lists (or single values) were reported identical whatever they held, and a
// "studies" field that is not a list threw.
// Run from the repository root: node --test hub/shared/tests/unit/bt-snapshot-diff-top-level.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { diffJson, renderHtml } = createRequire(import.meta.url)('../../../../shared/snapshot-diff.js');
const none = d => /No semantic differences/.test(renderHtml(d));

test('top-level study lists are compared', () => {
  const d = diffJson([{ label: 'a', est: 1 }], [{ label: 'a', est: 2 }, { label: 'b', est: 3 }]);
  assert.equal(d.summary.studiesChanged, 1);
  assert.equal(d.summary.studiesAdded, 1);
});
test('top-level number lists and single values are compared', () => {
  for (const [a, b] of [[[1, 2], [1, 3]], [5, 6], [null, 0]]) assert.equal(none(diffJson(a, b)), false, JSON.stringify([a, b]));
});
test('identical lists and objects stay identical', () => {
  for (const v of [[1, 2], [{ label: 'a', est: 1 }], 5, { a: 1 }]) assert.equal(none(diffJson(v, structuredClone(v))), true);
});
test('a studies field that is not a list is a changed field, not an error', () => {
  for (const other of [{}, 'none', 3]) {
    const d = diffJson({ studies: [{ label: 'a' }] }, { studies: other });
    assert.equal(d.summary.fields, 1);
  }
});
