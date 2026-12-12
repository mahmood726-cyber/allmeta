// Break-it review of #797: the fit must not stop at a lower local maximum of the likelihood.
// Reference: R 4.6.0, metafor rma.mv(struct="UN") with its default start, and the best of 100 random-start optim() runs of
// the restricted likelihood (both -33.80730791). Before the fix the app reported a local maximum, log-lik -34.99625.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const E = require("../../shared/multivariate-outcomes.js");
const Y = [[-1.6912, 1.5817, 2.3193], [-0.55026, 1.4619, 3.2804], [-6.5816, 3.5293, -3.6616], [0.96213, null, null], [null, 4.2432, 1.8488], [null, 2.6163, -9.6961], [0.90141, null, null], [1.4539, 2.5082, -3.6]];
const V = [[0.09778, 0.004636, 0.1062], [0.01287, 0.03029, 0.009203], [5.282, 0.1075, 0.0192], [0.197, null, null], [null, 0.1539, 0.02916], [null, 0.5303, 0.596], [0.09522, null, null], [232.6, 1.779, 0.001622]];
const d = E.buildData(["a", "b", "c"], Y.map((y, i) => ({ label: "s" + i, y, v: V[i], r: null })), 0.4);

test("REML reaches R's maximum when the likelihood has two maxima", () => {
  const r = E.fit(d, { method: "REML" });
  assert.equal(r.ok, true, r.error);
  assert.ok(Math.abs(r.logLik - -33.80730791) < 1e-6, "logLik " + r.logLik);
  [-3.208355, 2.646036, -0.175635].forEach((m, j) => assert.ok(Math.abs(r.mu[j] - m) < 1e-4, `mu${j} ${r.mu[j]} vs ${m}`));
  [1.703425, 0.500657, 1.738649].forEach((s, j) => assert.ok(Math.abs(r.outcomes[j].se - s) < 1e-4, `se${j} ${r.outcomes[j].se} vs ${s}`));
  [4.782092, 1.116196, 4.879198].forEach((s, j) => assert.ok(Math.abs(r.outcomes[j].tau - s) < 1e-3, `tau${j} ${r.outcomes[j].tau} vs ${s}`));
});
