// Beats-R B4 (amendment A2, post hoc): with default control, metafor's PM (uniroot tol ~1.2e-4) and
// REML/ML (Fisher scoring, threshold 1e-5) stop short of the root of their own estimating equations.
// The check evaluates the equations directly, independently of both implementations:
//   PM:   sum w_i (y_i - mu)^2 - (k - 1) = 0
//   REML: sum w_i^2 (y_i - mu)^2 - sum w_i + sum w_i^2 / sum w_i = 0
//   ML:   sum w_i^2 (y_i - mu)^2 - sum w_i = 0          (w_i = 1 / (v_i + tau2), tau2 > 0)
// Residuals are scaled (PM by k - 1, REML/ML by sum w_i) so they are unit-free.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const h = require("./harness.cjs");

function residual(method, y, v, t2) {
  const w = v.map((x) => 1 / (x + t2));
  const sw = w.reduce((a, b) => a + b, 0), mu = w.reduce((a, wi, i) => a + wi * y[i], 0) / sw;
  if (method === "PM") return (w.reduce((a, wi, i) => a + wi * (y[i] - mu) ** 2, 0) - (y.length - 1)) / (y.length - 1);
  const s2 = w.reduce((a, wi, i) => a + wi * wi * (y[i] - mu) ** 2, 0), sw2 = w.reduce((a, wi) => a + wi * wi, 0);
  return (method === "REML" ? s2 - sw + sw2 / sw : s2 - sw) / sw;
}

test("app tau2 solves the estimating equation; metafor's default-control tau2 often does not", () => {
  const fx = h.loadFixture(), V = h.loadEngine();
  let n = 0, nRoff = 0, worstApp = 0, worstR = 0;
  for (const c of Object.values(fx.cases)) {
    const { data, cfg } = h.caseInput(c);
    const app = V.run(data, cfg);
    h.arr(c.result.specs).forEach((R, i) => {
      const A = app.specs[i];
      if (R.status !== "fit" || A.model !== "RE" || !["PM", "REML", "ML"].includes(A.tau2Method) || !(A.tau2 > 1e-8)) return;
      n++;
      const rApp = Math.abs(residual(A.tau2Method, A.yi, A.vi, A.tau2));
      const rR = Math.abs(residual(A.tau2Method, A.yi, A.vi, R.naive.tau2));
      worstApp = Math.max(worstApp, rApp); worstR = Math.max(worstR, rR);
      assert.ok(rApp < 1e-9, `${c.id}#${R.index} app residual ${rApp}`);
      if (rR > 1e-6 && Math.abs(R.naive.tau2 - A.tau2) > Math.max(1e-6, 1e-5 * A.tau2)) nRoff++;
    });
  }
  assert.ok(nRoff > 0);
  console.log(`PM/REML/ML specifications with tau2 > 0: ${n}; metafor default off-root beyond tolerance: ${nRoff}; ` +
    `worst scaled residual app ${worstApp.toExponential(2)}, metafor default ${worstR.toExponential(2)}`);
});
