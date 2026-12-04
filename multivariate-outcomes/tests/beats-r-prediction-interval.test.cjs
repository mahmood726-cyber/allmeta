// Beats-R claim 1 (protocol Section 6, Amendment A2): per-outcome prediction intervals with t(k_j - 1).
// mvmeta reports no prediction interval; metafor's default predict() on rma.mv(struct = "UN") returns none, and with
// tau2.levels named it returns a z-based interval. The app reports mu_j +/- qt(.975, k_j - 1) sqrt(tau_j^2 + SE_j^2).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/multivariate-outcomes.js");
const { ORACLE } = require("./compare.cjs");
const Z = 1.959963984540054;

for (const [id, d] of Object.entries(ORACLE.datasets)) {
  test(`${id}: R gives no t-based PI; the app's PI is the t(k_j - 1) interval`, () => {
    const R = d.fits.REML.metafor, MV = d.fits.REML.mvmeta, app = E.fit(d, { method: "REML" });
    assert.equal(MV.has_prediction_interval, false);
    assert.ok(R.predict_default_pi_lb.every((v) => v === null), "metafor default predict() gives no PI for struct UN");
    d.outcomes.forEach((_, j) => {
      // metafor's PI with tau2.levels is z-based: half-width / sqrt(tau2 + se^2) = qnorm(.975)
      const hw = (R.predict_levels_pi_ub[j] - R.predict_levels_pi_lb[j]) / 2;
      assert.ok(Math.abs(hw / Math.sqrt(R.tau2[j] + R.se[j] ** 2) - Z) < 1e-6, "metafor PI is z-based");
      const o = app.outcomes[j];
      assert.equal(o.pi_df, R.k_j[j] - 1);
      const appHw = (o.pi_ub - o.pi_lb) / 2;
      assert.ok(Math.abs(appHw / Math.sqrt(o.tau2 + o.se ** 2) - o.pi_q) < 1e-9);
      assert.ok(o.pi_q > Z, "t(k_j - 1) quantile exceeds z");
      assert.ok(appHw > hw, "app PI is wider than the z-based metafor PI");
      // and equals the t-based interval computed independently in R from metafor's estimates
      assert.ok(Math.abs(o.pi_lb - R.pi_lb[j]) < 1e-3 * R.se[j] + 2 * o.pi_q * 1e-3 * Math.max(R.tau[j], 1e-3));
    });
  });
}

test("C5 (k = 5): the t(4) PI multiplier is 1.417 times the z multiplier (z-based PI 29% narrower)", () => {
  const app = E.fit(ORACLE.datasets.C5);
  const ratio = app.outcomes[0].pi_q / Z;
  assert.ok(ratio > 1.41 && ratio < 1.42, String(ratio)); // qt(.975,4)/qnorm(.975) = 2.776/1.960 = 1.417
});
