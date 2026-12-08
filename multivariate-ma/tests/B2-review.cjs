'use strict';
// B2 review of PR #810 (C11 / B23), further defects found after the PR's own fix commit.
//  (1) the unit standardisation band [2^-20, 2^20] (typical SD) was too wide: inside it the optimizer and the
//      boundary diagnostic still work in absolute units, so data with variances about 1e-9 .. 1e-12 gave a false
//      "boundary maximum" verdict and G off metafor by ~1.6e-6 relative.
// Reference: metafor::rma.mv REML/UN on Berkey 1998 at scale 1 (b2-extreme-scale-reference.json), carried to each
// scale by exact equivariance (mu_j*c_j, G_ab*c_a*c_b), as in B2-C11-B23.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict');
const E = require('../../shared/multivariate-ma.js');
const ref = require('./b2-extreme-scale-reference.json');
const m1 = ref.berkey.metafor_scale1;
const near = (actual, expected, tol, label) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
  `${label}: ${actual} versus ${expected} (tolerance ${tol})`);
const rel = (actual, expected, tol, label) => near(actual, expected, tol * Math.max(1e-300, Math.abs(expected)), label);
const pd = [.47, .20, .40, .26, .56], al = [-.32, -.60, -.12, -.31, -.39];
const vp = [.0075, .0057, .0021, .0029, .0148], va = [.0077, .0008, .0014, .0015, .0304], cv = [.0030, .0009, .0007, .0009, .0072];
// Outcome 1 in units scaled by s1, outcome 2 by s2.
const berkey2 = (s1, s2) => pd.map((_, i) => ({ y: [pd[i] * s1, al[i] * s2], S: [[vp[i] * s1 * s1, cv[i] * s1 * s2], [cv[i] * s1 * s2, va[i] * s2 * s2]] }));

// ---- (1) standardisation band ----------------------------------------------------------
for (const [s1, s2] of [[2e-5, 2e-5], [3e-5, 3e-5], [1e-5, 1], [1, 3e-5]]) {
  test(`B2 review (1) plant: Berkey with outcome units x${s1}, x${s2} equals metafor x scale with an interior verdict`, () => {
    const f = E.fit(berkey2(s1, s2)), s = [s1, s2];
    for (let j = 0; j < 2; j++) {
      rel(f.mu[j] / s[j], m1.mu[j], 1e-6, `mu[${j}]`);
      rel(f.muSE[j] / s[j], m1.muSE[j], 1e-6, `SE[${j}]`);
      for (let k = 0; k < 2; k++) rel(f.G[j][k] / s[j] / s[k], m1.G[j][k], 1e-6, `G[${j}][${k}]`);
    }
    near(f.logLik, m1.logLik - 4 * Math.log(s1 * s2), 1e-6, 'logLik');
    assert.equal(f.diagnostic.verdict, 'interior maximum');
  });
}
test('B2 review (1) control: Berkey at scale 1 and x0.1 is still fitted in its own units (no rescaling)', () => {
  for (const s of [1, 0.1]) assert.equal(E.fit(berkey2(s, s)).optimizer.unitScale, undefined);
});
