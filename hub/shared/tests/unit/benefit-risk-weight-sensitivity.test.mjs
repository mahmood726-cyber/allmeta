// Weight sensitivity of the benefit-risk page (shared/benefit-risk-v1.js: weightSensitivity).
// Reference: R 4.5 (webR), independent brute-force sweep of the weight on a 1e-5 grid
// (script: benefit-risk-weight-sensitivity.R). The page finds the same switching weights
// exactly, from the crossing of lines; they must agree to the grid step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const BR = require('../../../../shared/benefit-risk-v1.js');

const crit = [
  { id: 'eff', name: 'eff', type: 'benefit', weight: 5, worst: 0, best: 10 },
  { id: 'bleed', name: 'bleed', type: 'harm', weight: 3, worst: 10, best: 0 },
  { id: 'qol', name: 'qol', type: 'benefit', weight: 2, worst: 0, best: 100 },
];
const P = { A: [7, 6, 60], B: [9, 9, 50], C: [5, 2, 80], D: [8, 5, 70] };
const treatments = Object.entries(P).map(([n, v]) => ({ id: n, name: n,
  perf: { eff: { mean: v[0] }, bleed: { mean: v[1] }, qol: { mean: v[2] } } }));

// R: first leader and (cut, new leader) pairs
const R = {
  eff: { first: 'C', cuts: [[0.42308, 'D'], [0.76191, 'B']] },
  bleed: { first: 'B', cuts: [[0.03449, 'D'], [0.38236, 'C']] },
  qol: { first: 'D', cuts: [[0.42858, 'C']] },
};

test('one-way weight sweeps switch where R finds them', () => {
  const r = BR.weightSensitivity({ criteria: crit, treatments, iterations: 10, seed: 1 });
  assert.ok(r.ok);
  for (const sw of r.sweeps) {
    const e = R[sw.id];
    assert.equal(sw.intervals[0].leader, e.first, sw.id + ' first leader');
    assert.equal(sw.intervals.length, e.cuts.length + 1, sw.id + ' number of leaders');
    e.cuts.forEach(([cut, lead], i) => {
      assert.ok(Math.abs(sw.intervals[i].to - cut) < 2e-5, `${sw.id} cut ${i}: ${sw.intervals[i].to} vs ${cut}`);
      assert.equal(sw.intervals[i + 1].leader, lead);
    });
  }
});

test('random weights, two criteria and no SE: P(best) is the length of the interval where each treatment leads', () => {
  // R grid on [0,1]: B 0.2, C 0.5, D 0.3 for eff weight w uniform (Dirichlet(1) with 2 criteria)
  const c2 = crit.slice(0, 2);
  const t2 = treatments.map((t) => ({ ...t, perf: { eff: t.perf.eff, bleed: t.perf.bleed } }));
  const r = BR.weightSensitivity({ criteria: c2, treatments: t2, iterations: 200000, seed: 7 });
  const exp = { A: 0, B: 0.2, C: 0.5, D: 0.3 };
  for (const x of r.randomWeights) {
    const se = Math.sqrt(exp[x.id] * (1 - exp[x.id]) / 200000) || 1e-4;
    assert.ok(Math.abs(x.pBest - exp[x.id]) < 4 * se + 1e-4, `${x.id}: ${x.pBest} vs ${exp[x.id]}`);
  }
});
