'use strict';
// Beats-R claim R4: where REML puts a variance component exactly on the boundary (S1: sigma2_within -> 0), the app reports
// a full posterior for that SD (its 95% upper limit is well above 0) instead of a point at 0. metafor's confint() can
// give a profile interval on request (recorded in the fixture); the default rma.mv summary shows only the point.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const B = require('../../shared/bayesian-multilevel-ma.js');
const { corpus, fx } = require('./compare.cjs');

test('R4: S1 REML within-cluster variance is at the boundary; the posterior is informative', () => {
  const R = fx('exact-oracle.json'), r = R.reml.S1, ex = R.exact.S1_P1;
  assert.ok(r.sigma2[1] < 1e-8, `metafor sigma2_within = ${r.sigma2[1]}`);
  const app = B.fit(corpus.S1), reml = B.remlPanel(corpus.S1);
  assert.equal(reml.boundaryWithin, true);
  assert.ok(app.sigmaWithin.hi > 0.1 && Math.abs(app.sigmaWithin.hi - ex.sw_q975) < 1e-5);
  assert.ok(app.sigmaWithin.median > 0.01);
  console.log('metafor profile CI for sigma2 (fixture):', JSON.stringify(r.profileCI), ' app 95% CrI for sigma_w:', app.sigmaWithin.lo, app.sigmaWithin.hi);
});
