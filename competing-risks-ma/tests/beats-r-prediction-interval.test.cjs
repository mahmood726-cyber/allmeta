// B2 (protocol section 7): prediction interval with t(k-1). predict() on a default rma() fit uses qnorm, so its PI
// equals the CI whenever tau2 = 0 and is too narrow for small k. The app uses qt(.975, k-1) and has no PI for k < 2.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const api = require("../../shared/competing-risks-ma.js");
const { oracle } = require("./compare.cjs");

const fits = [];
for (const s of oracle.sets) for (const [key, p] of Object.entries(s.pooled)) if (p.k >= 2 && p.pi_metafor_default) fits.push({ set: s, key, p });

test("metafor's default PI is z-based; the app's PI is t(k-1)-based and wider", () => {
  let n = 0, zeroTau = 0, piEqualsCi = 0;
  for (const { p } of fits) {
    const s = Math.sqrt(p.reml.tau2 + p.reml.se ** 2);
    assert.ok(Math.abs(p.pi_metafor_default.lb - (p.reml.mu - 1.959963984540054 * s)) < 1e-10, "metafor PI is qnorm-based");
    const wT = p.pi_t.ub - p.pi_t.lb, wZ = p.pi_metafor_default.ub - p.pi_metafor_default.lb;
    assert.ok(wT > wZ, "t(k-1) PI is wider");
    if (p.reml.tau2 < 1e-12) { zeroTau++; if (Math.abs(p.pi_metafor_default.lb - p.pi_metafor_default.ci_lb) < 1e-12) piEqualsCi++; }
    n++;
  }
  console.log(`  ${n} pooled fits with k >= 2; tau2 = 0 in ${zeroTau}, where metafor's default PI equals its CI in ${piEqualsCi}`);
  assert.ok(n > 100);
  assert.strictEqual(piEqualsCi, zeroTau);
  assert.ok(zeroTau > 0);
});

test("app PI at k = 2 uses qt(.975, 1) = 12.706 and k = 1 has no PI", () => {
  const p2 = api.pool([0.1, 0.3], [0.04, 0.05], ["a", "b"]);
  const s = Math.sqrt(p2.reml.tau2 + p2.reml.se ** 2);
  assert.ok(Math.abs((p2.pi.ub - p2.reml.mu) / s - 12.706204736174698) < 1e-6);
  const p1 = api.pool([0.1], [0.04], ["a"]);
  assert.strictEqual(p1.pi, null);
  assert.match(p1.pi_reason, /k < 2/);
});
