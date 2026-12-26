// Two edges of the exact smallest-difference (mcid) thresholds: an effect exactly on the mcid, and a subset that
// leaves out the reference. Expected values follow from the two-study star network by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const H = createRequire(import.meta.url)('../../../../HTA/src/engine/nmaThreshold.js');
const rows = (te1, te2) => [{ study: 's1', t1: 'B', t2: 'A', te: te1, se: 0.2 }, { study: 's2', t1: 'C', t2: 'A', te: te2, se: 0.2 }];
const run = (te1, te2, extra) => H.analyse(rows(te1, te2), { optMax: true, mcid: 0.5, reference: 'A', ...extra });

test('an effect exactly on the mcid: the lower threshold is 0', () => {
  const t = run(0.5, 0.3).points[0];
  assert.equal(t.lo, 0); assert.deepEqual(t.loNewKstar, []);
});
test('reference left out of the subset: crossings against it are still found', () => {
  const t = run(0.2, 0.3, { trtSub: ["B", "C"] }).points[1];
  assert.ok(Math.abs(t.hi - 0.2) < 1e-12, `hi ${t.hi}`); assert.deepEqual(t.hiNewKstar, ['C']);
});
