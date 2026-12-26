// beta-binomial-ma: advantage over aod::betabin (aod 1.3.3, R 4.6.0, default settings).
//   node --test beta-binomial-ma/tests/beats-r-aod-boundary.test.cjs
//
// When the MLE of rho is on the boundary (rho = 0), aod::betabin returns a wrong log odds ratio SILENTLY: optim
// convergence code 0, no warning, rho ~ 1e-10, but b1 off by 0.045 to 0.084 and a log-likelihood 0.004 to 0.027
// below the maximum. At rho = 0 the beta-binomial reduces to the binomial, whose MLE has a closed form
// (b1 = logit(sum y_T / sum n_T) - logit(sum y_C / sum n_C)); the app returns exactly that, with the score for
// rho at 0 non-positive (the KKT condition certifying the boundary maximum), and agrees with the independent R
// reference (IND, tests/oracle.R) to 1e-5. Values come from the committed fixture tests/fixtures/oracle.json.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const E = require("../../shared/beta-binomial-ma.js");
const L = require("./compare-lib.cjs");

const CASES = ["hine1989", "gurusamy2011", "syn_k2"]; // two real metadat datasets and one synthetic k = 2 case
for (const name of CASES) {
  test("aod::betabin is silently wrong at the rho = 0 boundary, the app is exact: " + name, () => {
    const o = L.ORACLE.fits[name], c = L.ORACLE.cases[name];
    // R side: aod reports success ...
    assert.strictEqual(o.aod.code, 0, "aod optim convergence code");
    assert.deepStrictEqual(o.aod.warnings, [], "aod emitted no warning");
    // ... but its estimate is not the maximum
    assert.ok(Math.abs(o.aod.b1 - o.ind.b1) > 0.04, `aod b1 ${o.aod.b1} vs IND ${o.ind.b1}`);
    assert.ok(o.ind.ll - o.aod.ll_ind > 1e-3, `aod log-likelihood short by ${o.ind.ll - o.aod.ll_ind}`);
    // App side: exact closed-form binomial MLE, boundary certified, agrees with IND
    let yT = 0, nT = 0, yC = 0, nC = 0;
    c.forEach((r) => { yT += r[0]; nT += r[1]; yC += r[2]; nC += r[3]; });
    const exact = Math.log(yT / (nT - yT)) - Math.log(yC / (nC - yC));
    const f = E.fit(L.rows(c), { profile: false });
    assert.strictEqual(f.ok, true);
    assert.strictEqual(f.boundary, true);
    assert.ok(f.grad[2] <= 0, "score for rho at 0 must be <= 0");
    assert.ok(Math.abs(f.theta - exact) < 1e-9, `app ${f.theta} vs closed form ${exact}`);
    assert.ok(Math.abs(f.theta - o.ind.b1) < 1e-5);
    assert.ok(f.loglik >= o.ind.ll - 1e-8);
  });
}
