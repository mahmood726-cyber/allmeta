'use strict';
// Beats-R claim R3 (amendment A2.2): metafor's default predict() for rma.mv uses the normal quantile; with 4 clusters its
// 95% interval for a new effect in a new cluster covers far less than 95%. The app's Bayesian predictive interval,
// which carries the uncertainty in both SDs, is close to nominal in the same simulation.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fx } = require('./compare.cjs');
const { simulate } = require('./coverage-sim.cjs');

test('metafor predict() default for rma.mv is mu +/- qnorm(.975) * sqrt(sigma2_b + sigma2_w + SE^2) (fixture check)', () => {
  const R = fx('exact-oracle.json').reml;
  for (const ds of Object.keys(R)) {
    const r = R[ds], half = 1.959963984540054 * Math.sqrt(r.sigma2[0] + r.sigma2[1] + r.se * r.se);
    assert.ok(Math.abs(r.pi[0] - (r.mu - half)) < 1e-8 && Math.abs(r.pi[1] - (r.mu + half)) < 1e-8, ds);
  }
});

test('R3: coverage with 4 clusters x 3 effects (400 seeded replicates)', () => {
  const s = simulate(400, 20261205), z = s.intervals.z, t = s.intervals.t, b = s.intervals.bayes;
  console.log(JSON.stringify(s.intervals));
  assert.ok(z.wilson[1] < 0.95, `z-PI coverage ${z.coverage} (Wilson upper ${z.wilson[1]})`);
  assert.ok(b.wilson[0] <= 0.95 && b.wilson[1] >= 0.95, `Bayesian PPI coverage ${b.coverage} ${b.wilson}`);
  // Stated limitation, not a claim: the t(k-1) REML interval also under-covers in this design.
  assert.ok(t.coverage < 0.95);
});
