// A row of the Snapshot diff must show what differs: 12034 against 12035 read "1.203e+4 | 1.204e+4", 1050 against 1050.2
// read "1.050e+3" twice, and arm1.n and arm2.n of a study were both named "n".
// Run from the repository root: node --test hub/shared/tests/unit/snapshot-diff-shown-values.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../../../../shared/snapshot-diff.js');
const cells = (a, b) => [...D.renderHtml(D.diffJson(a, b)).matchAll(/class="d-(path|before|after)">([^<]*)</g)].map((m) => m[2]);

test('large and small numbers are shown as they are', () => {
  assert.deepEqual(cells({ n: 12034 }, { n: 12035 }), ['n', '12034', '12035']);
  assert.deepEqual(cells({ n: 1050 }, { n: 1050.2 }), ['n', '1050', '1050.2']);
  assert.deepEqual(cells({ p: 0.0005 }, { p: 0.0005001 }), ['p', '0.0005', '0.0005001']);
});
test('two values that differ are never shown as the same number', () => {
  const c = cells({ mu: -0.3 }, { mu: -0.30000000000004 });
  assert.notEqual(c[1], c[2]);
});
test('rounding noise is still hidden when the values are far apart', () => {
  assert.deepEqual(cells({ mu: 0.1 + 0.2 }, { mu: 0.5 }), ['mu', '0.3', '0.5']);
});
test('a nested study field keeps its full name', () => {
  const s = (n1, n2) => ({ studies: [{ label: 'Dr. Lee 2020', arm1: { n: n1 }, arm2: { n: n2 }, est: 1 }] });
  assert.deepEqual(cells(s(10, 20), s(11, 21)).filter((x) => /Lee/.test(x)), ['Dr. Lee 2020.arm1.n', 'Dr. Lee 2020.arm2.n']);
});
