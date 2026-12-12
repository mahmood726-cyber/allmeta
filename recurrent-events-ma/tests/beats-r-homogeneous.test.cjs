// BR2: exactly homogeneous rate ratios (S5: every study IRR = 0.5). metafor rma.glmm(measure = "IRR") stops with
// "Cannot fit ML model" for both CM.EL and UM.FS. The MLE exists and is known in closed form: at tau = 0 the
// conditional likelihood is a logistic regression with offset log(tT/tC) whose MLE is log(0.5) exactly, and the
// exact reference (R integrate() + dense tau profile, tests/oracle.R) confirms tau2 = 0 is the maximum. The app
// returns that fit.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/recurrent-events-ma.js");
const C = require("./compare.cjs");

const d = C.oracle.datasets.find((x) => x.id === "S5_homogeneous");

test("R: rma.glmm CM.EL and UM.FS both fail on S5", () => {
  assert.match(d.rma_glmm_cmel.error, /Cannot fit ML model/);
  assert.match(d.rma_glmm_umfs.error, /Cannot fit ML model/);
});

test("app: one-stage fit equals the closed form and the exact reference", () => {
  const c = E.fitCMEL(C.rowsOf(d));
  assert.equal(c.ok, true);
  assert.ok(Math.abs(c.mu - Math.log(0.5)) < 1e-8, "mu " + c.mu);
  assert.ok(Math.abs(c.mu - d.exact_cmel.mu) < 1e-6);
  assert.equal(c.tau2, 0);
  assert.equal(d.exact_cmel.tau2, 0);
  assert.ok(Math.abs(c.loglik - d.exact_cmel.loglik) < 1e-6);
  // SE at the boundary: 1 / sqrt(sum m p (1 - p)), p = tT*0.5 / (tT*0.5 + tC)
  const info = d.rows.reduce((s, r) => { const p = 0.5 * r.tT / (0.5 * r.tT + r.tC); return s + (r.eT + r.eC) * p * (1 - p); }, 0);
  assert.ok(Math.abs(c.se - 1 / Math.sqrt(info)) < 1e-8);
});

test("the profile log-likelihood is maximal at tau = 0 (tau > 0 only lowers it)", () => {
  const c = E.fitCMEL(C.rowsOf(d));
  for (const p of c.profile.filter((q) => q.tau > 0)) assert.ok(p.ll <= c.loglik + 1e-10, "tau " + p.tau);
});
