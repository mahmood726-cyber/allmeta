// benefit-risk, weight sensitivity: two alternatives with equal values are both leaders and both best, as in the main
// SMAA panel (competition ranking, as smaa::smaa.ranks). The first-listed one used to take the whole P(best).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const BR = createRequire(import.meta.url)('../../../../shared/benefit-risk-v1.js');

// Efficacy is worth its full value from 10 on, so Zeta (12) and Alfa (14) have the same value.
const criteria = [
  { id: 'e', name: 'Efficacy', type: 'benefit', weight: 0.6, worst: 0, best: 10 },
  { id: 'h', name: 'Harm', type: 'harm', weight: 0.4, worst: 50, best: 0 },
];
const arm = (n, e, h) => ({ id: n, name: n, perf: { e: { mean: e }, h: { mean: h } } });
const Z = arm('Zeta', 12, 20), A = arm('Alfa', 14, 20), C = arm('Cee', 3, 10);
const run = (treatments) => BR.weightSensitivity({ criteria, treatments, iterations: 20000, seed: 3 });
const p = (r) => Object.fromEntries(r.randomWeights.map((x) => [x.name, x.pBest]));

test('tied alternatives share P(best) under unknown weights, whatever the input order', () => {
  for (const order of [[Z, A, C], [A, Z, C], [C, A, Z]]) {
    const w = p(run(order));
    assert.equal(w.Zeta, w.Alfa);
    // Zeta/Alfa lead while w_e + 0.6 (1 - w_e) > 0.3 w_e + 0.8 (1 - w_e), i.e. w_e > 0.2/0.9; w_e is uniform on (0, 1)
    assert.ok(Math.abs(w.Alfa - 7 / 9) < 0.015, String(w.Alfa));
    assert.ok(Math.abs(w.Cee - 2 / 9) < 0.015, String(w.Cee));
  }
  assert.equal(BR.analyze({ criteria, treatments: [Z, A, C], iterations: 10, seed: 3 }).smaa.filter((x) => x.pBest === 1).length, 2);
});

test('the weight sweep names every tied leader', () => {
  const s = run([Z, A, C]).sweeps[0];
  assert.deepEqual(s.intervals.map((i) => i.leader), ['Cee', 'Zeta = Alfa']);
  assert.ok(Math.abs(s.intervals[0].to - 2 / 9) < 1e-12);
  assert.equal(s.baseLeader, 'Zeta = Alfa');
});

test('a tie between alternatives that never lead changes nothing', () => {
  const r = run([arm('Top', 20, 0), arm('Low1', 2, 40), arm('Low2', 2, 40)]);
  assert.deepEqual(p(r), { Top: 1, Low1: 0, Low2: 0 });
  assert.deepEqual(r.sweeps.map((s) => s.intervals.map((i) => i.leader)), [['Top'], ['Top']]);
});
