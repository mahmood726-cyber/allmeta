// BR1: metafor's default predict(rma(...)) prediction interval uses z; the app's uses t(k-1) (Cochrane Handbook v6.5).
// Evidence: the R fixture's default PI equals mu +/- qnorm(.975)*sqrt(tau2+se^2), and equals the CI whenever tau2 = 0
// (a prediction interval identical to the confidence interval); the app reproduces the t(k-1) interval instead.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/recurrent-events-ma.js");
const C = require("./compare.cjs");
const Z = 1.959963984540054;

const fits = [];
for (const d of C.oracle.datasets) {
  const res = E.analyse(C.rowsOf(d));
  for (const [name, ref, app] of [["poisson", d.rma_poisson, res.poisson], ["nb", d.rma_nb, res.nb]]) {
    if (ref && !ref.error) fits.push({ id: d.id + " " + name, ref, app });
  }
}

test("R default PI is the z interval (so it is not the t(k-1) interval)", () => {
  assert.ok(fits.length >= 10);
  for (const f of fits) {
    const s = Math.sqrt(f.ref.tau2 + f.ref.se * f.ref.se);
    assert.ok(Math.abs(f.ref.pi_default_lb - (f.ref.mu - Z * s)) < 1e-8, f.id);
    assert.ok(Math.abs(f.ref.pi_default_ub - (f.ref.mu + Z * s)) < 1e-8, f.id);
  }
});

test("when tau2 = 0, R's default PI equals its CI; the app's PI is wider", () => {
  const zero = fits.filter((f) => f.ref.tau2 === 0);
  assert.ok(zero.length >= 5);
  for (const f of zero) {
    assert.ok(Math.abs(f.ref.pi_default_lb - f.ref.ci_lb) < 1e-10, f.id);
    assert.ok(f.app.pi_lb < f.app.ci_lb - 1e-3 && f.app.pi_ub > f.app.ci_ub + 1e-3, f.id);
  }
});

test("app PI equals the t(k-1) interval computed in R (1e-6)", () => {
  for (const f of fits) {
    assert.ok(Math.abs(f.app.pi_lb - f.ref.pi_t_lb) < 1e-6, f.id);
    assert.ok(Math.abs(f.app.pi_ub - f.ref.pi_t_ub) < 1e-6, f.id);
  }
});

test("k = 2: the t(1) interval is 6.48 times wider than R's default", () => {
  const f = fits.find((x) => x.id === "S4_k2 poisson");
  const wApp = f.app.pi_ub - f.app.pi_lb, wR = f.ref.pi_default_ub - f.ref.pi_default_lb;
  assert.ok(Math.abs(wApp / wR - 12.706204736174705 / Z) < 1e-6);
  // R's default "prediction interval" here is the CI itself (tau2 = 0).
  assert.equal(f.ref.pi_default_lb, f.ref.ci_lb);
});
