// Beats-R candidate 3 of Amendment A7: a profile CI that reaches the parameter limit is flagged as a boundary.
// metafor's confint() returns the limit itself (0 for tau2, -1 / +1 for rho) as an ordinary number with an empty
// lb.sign / ub.sign, so a reader cannot tell "the bound is exactly 0" from "the data cannot exclude 0". The app
// returns {value: limit, boundary: true, devAtLimit} with the profile deviance at the limit (below 3.841).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const E = require(path.join(__dirname, "..", "..", "shared", "multivariate-outcomes.js"));
const { ORACLE, PROF } = require("./compare-profile.cjs");

test("C5 (dat.berkey1998) ML: metafor gives tau_PD lower bound 0 unflagged; the app flags a boundary with its deviance", () => {
  const R = PROF.datasets.C5.ML;
  const mt = R.metafor.tau[0];
  assert.equal(mt.lb, 0);                    // the limit, as a number
  assert.equal(mt.lb_sign, "");              // no flag
  assert.equal(R.independent.tau[0].lb.boundary, true);   // the independent profile: deviance at 0 below the cut
  assert.ok(R.independent.tau[0].lb.D_at_limit < 3.841458820694124);
  const d = ORACLE.datasets.C5;
  const prof = E.profileCI(d, { method: "ML", fit: E.fit(d, { method: "ML" }) });
  assert.equal(prof.tau[0].lb.boundary, true);
  assert.equal(prof.tau[0].lb.value, 0);
  assert.ok(Math.abs(prof.tau[0].lb.devAtLimit - R.independent.tau[0].lb.D_at_limit) < 1e-6);
});

test("C5 ML: metafor gives the correlation CI as exactly -1 to 1 unflagged; the app flags both ends", () => {
  const R = PROF.datasets.C5.ML;
  const mr = R.metafor.rho[0];
  assert.equal(mr.lb, -1); assert.equal(mr.ub, 1);
  assert.equal(mr.lb_sign, ""); assert.equal(mr.ub_sign, "");
  const d = ORACLE.datasets.C5;
  const prof = E.profileCI(d, { method: "ML", fit: E.fit(d, { method: "ML" }) });
  assert.equal(prof.rho[0].lb.boundary, true); assert.equal(prof.rho[0].ub.boundary, true);
  assert.ok(prof.rho[0].lb.devAtLimit < 3.841458820694124 && prof.rho[0].ub.devAtLimit < 3.841458820694124);
});
