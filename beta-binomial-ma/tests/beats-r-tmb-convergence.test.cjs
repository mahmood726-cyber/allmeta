// beta-binomial-ma: a certified boundary fit where glmmTMB reports false convergence.
//   node --test beta-binomial-ma/tests/beats-r-tmb-convergence.test.cjs
//
// glmmTMB 1.1.15.2 parameterises overdispersion as log(theta), theta = (1 - rho) / rho, so a boundary MLE
// (rho = 0) sits at theta = infinity and the optimiser stops with "false convergence (8)" (fit$convergence = 1;
// on three of the five also a non-positive-definite Hessian). This is a modest advantage: on these inputs
// glmmTMB's b1 is in fact within 1e-5 of the maximum, but the user is told the fit failed and gets no usable
// standard error when the Hessian is not positive definite. The app returns rho = 0 as an explicit boundary
// result, certifies it (score for rho at 0 <= 0), and matches the independent reference (IND) to 1e-5.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const E = require("../../shared/beta-binomial-ma.js");
const L = require("./compare-lib.cjs");

const CASES = ["hine1989", "gurusamy2011", "syn_k2", "syn_boundary", "syn_sparse_ci"];
for (const name of CASES) {
  test("glmmTMB reports false convergence, the app returns a certified boundary fit: " + name, () => {
    const o = L.ORACLE.fits[name];
    assert.strictEqual(o.tmb.convergence, 1);
    assert.ok([].concat(o.tmb.warnings).some((w) => /false convergence/.test(w)));
    assert.strictEqual(o.ind.rho, 0);
    const f = E.fit(L.rows(L.ORACLE.cases[name]), { profile: false });
    assert.strictEqual(f.ok, true);
    assert.strictEqual(f.boundary, true);
    assert.ok(f.grad[2] <= 0);
    assert.ok(Math.abs(f.theta - o.ind.b1) < 1e-5);
    assert.ok(Math.abs(f.se_theta / o.ind.se_b1 - 1) < 1e-3);
  });
}
