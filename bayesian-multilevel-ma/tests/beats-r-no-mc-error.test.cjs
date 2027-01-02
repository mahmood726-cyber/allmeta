'use strict';
// Beats-R claim R1 (protocol section 7, amended A1): no Monte Carlo error. The app agrees with the independent exact
// reference to <= 1e-5 on every pre-registered quantity, while MCMCglmm at its default settings (13000 iterations,
// 3000 burn-in, thin 10: 1000 draws) moves by far more than that from seed to seed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const B = require('../../shared/bayesian-multilevel-ma.js');
const { corpus, PRIORS, Q, fx } = require('./compare.cjs');
const E = fx('exact-oracle.json').exact, M = fx('mcmcglmm-oracle.json');

for (const ds of ['K', 'A']) {
  test(`R1 ${ds}_P4: deterministic app error vs MCMCglmm default-run spread over 5 seeds`, () => {
    const key = `${ds}_P4`, app = B.fit(corpus[ds], PRIORS.P4), ex = E[key];
    const runs = Object.keys(M.defaults).filter((k) => k.startsWith(key + '_seed')).map((k) => M.defaults[k]);
    assert.equal(runs.length, 5);
    const rows = [];
    for (const q of ['mu_mean', 'mu_q025', 'mu_q975', 'sb_q025', 'sb_q975', 'sw_q025', 'pnew_q975']) {
      const appErr = Math.abs(Q[q](app) - ex[q]);
      const est = runs.map((r) => r.q[q].est), errs = est.map((x) => Math.abs(x - ex[q]));
      const spread = Math.max(...est) - Math.min(...est), within2 = runs.filter((r, i) => errs[i] <= 2 * r.q[q].mcse).length;
      rows.push({ q, appErr: +appErr.toExponential(2), mcmcSpread: +spread.toExponential(2), mcmcMaxErr: +Math.max(...errs).toExponential(2), runsWithin2MCSE: within2 + '/5' });
      assert.ok(appErr <= 1e-5 * Math.max(1, Math.abs(ex[q])), `${q}: app error ${appErr}`);
      assert.ok(spread >= 100 * Math.max(appErr, 1e-9), `${q}: MCMC spread ${spread} not >= 100x app error ${appErr}`);
    }
    console.table(rows);
  });
}
test('R1: the app is bit-for-bit reproducible (no seed)', () => {
  const a = B.fit(corpus.K, PRIORS.P4), b = B.fit(corpus.K, PRIORS.P4);
  assert.equal(a.sigmaBetween.lo, b.sigmaBetween.lo);
});
