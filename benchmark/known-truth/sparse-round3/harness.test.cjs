// Development checks of the round 3 harness; only seedBase 20260101 data and planted records, never the official seed.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { part0 } = require('./score-round3.cjs');
const { PCL_ARM, BAR_ARMS, CONDITIONS } = require('./run-round3.cjs');
const ok = (est = 0, lo = -1, hi = 1) => ({ ok: true, est, lo, hi });
const bad = { ok: false, reason: 'planted' };
function world(mutate) {
  const conditions = CONDITIONS.slice(0, 2), reps = Array.from({ length: 1000 }, (_, i) => i + 1), map = new Map();
  for (const c of conditions) for (const rep of reps) {
    map.set(`${c.id}/${rep}/${PCL_ARM}`, ok());
    BAR_ARMS.forEach((a, i) => map.set(`${c.id}/${rep}/${a}`, i === 0 ? ok() : bad));
  }
  if (mutate) mutate(map, conditions);
  return { m: { mode: 'benchmark', conditions, reps }, map };
}
test('grid: 192 settings with ids 6001-6144 and 6201-6248, 1:4 allocation in every one, none balanced', () => {
  assert.equal(CONDITIONS.length, 192);
  assert.deepEqual([CONDITIONS[0].id, CONDITIONS[143].id, CONDITIONS[144].id, CONDITIONS[191].id], [6001, 6144, 6201, 6248]);
  assert.ok(CONDITIONS.every(c => c.alloc === 4 || c.alloc === 0.25));
});
test('part 0 counts an answer from any one bar R arm and passes only with zero exceptions', () => {
  const w = world(); const r = part0(w.m, w.map, 1000);
  assert.equal(r.exceptionCount, 0); assert.equal(r.rAnswered, 2000);
  assert.equal(r.pass, false, 'passes only when all 192 settings are present'); // 2 of 192 settings in this planted world
});
test('part 0 fails when PCL-RE has no answer on a dataset where an R arm answers (planted defect)', () => {
  const w = world((map, cs) => map.set(`${cs[1].id}/17/${PCL_ARM}`, bad));
  const r = part0(w.m, w.map, 1000);
  assert.equal(r.exceptionCount, 1); assert.equal(r.pclFailures, 1); assert.equal(r.pass, false);
});
test('part 0 does not count a dataset on which no R arm answers as an exception, but still counts the candidate failure', () => {
  const w = world((map, cs) => { map.set(`${cs[0].id}/5/${PCL_ARM}`, bad); map.set(`${cs[0].id}/5/${BAR_ARMS[0]}`, bad); });
  const r = part0(w.m, w.map, 1000);
  assert.equal(r.exceptionCount, 0); assert.equal(r.pclFailures, 1); assert.equal(r.pass, false);
});
