'use strict';
// Beats-R claim R5 (amended A1): with a single cluster the between-cluster SD is not identified. MCMCglmm returns a posterior
// for it without any warning, and that posterior is its prior (2.5% and 50% quantiles within 4 MCSE of the
// inverse-gamma(2, 0.05) prior quantiles of the SD). The app refuses and says why.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const B = require('../../shared/bayesian-multilevel-ma.js');
const { corpus, PRIORS, fx } = require('./compare.cjs');

test('R5: single cluster: MCMCglmm reports the prior as a posterior, silently; the app refuses', () => {
  const M = fx('mcmcglmm-oracle.json'), s = M.singleCluster, pc = M.priorCheckIG;
  const prior = Object.fromEntries(pc.map((r) => [r.p, r.invGamma]));
  assert.deepEqual(s.diag.warnings, []);
  for (const [q, p] of [['sb_q025', 0.025], ['sb_q500', 0.5]]) {
    const d = Math.abs(s.q[q].est - prior[p]);
    assert.ok(d <= 4 * s.q[q].mcse, `${q}: ${s.q[q].est} vs prior ${prior[p]} (MCSE ${s.q[q].mcse})`);
  }
  const app = B.fit(corpus.S3, PRIORS.P4);
  assert.equal(app.ok, false);
  assert.match(app.reason, /not identified/);
});
