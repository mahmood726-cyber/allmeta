// rare-events-glmm: an advantage over R that this test demonstrates.
//   node --test rare-events-glmm/tests/cmel-beats-default-r.test.cjs
//
// On these inputs metafor 5.2.1 rma.glmm(measure = "OR", model = "CM.EL") with its DEFAULT settings stops with
// "Cannot fit ML model. Optimizer (nlminb) did not achieve convergence (convergence = 1)" (R 4.6.0, run 29 Nov 2026,
// lane p30take). The page fits them, and its estimate is the true maximum of the exact conditional likelihood:
// the reference values below come from cmel-oracle.R, an INDEPENDENT oracle that does not call rma.glmm (Fisher
// noncentral hypergeometric density from BiasedUrn, integrated against N(0, tau^2) with integrate(rel.tol = 1e-12),
// maximised with optim + a tau = 0 boundary profile). The app's log-likelihood at its estimate equalled the
// oracle's maximum to within 5e-15 in every case.
// Tolerance: log OR 1e-6 absolute (the P30 prereg log-OR tolerance); tau2 1e-6 absolute, or both < 1e-8 (boundary).
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const E = require("../../shared/rare-events-glmm.js");
const rows = (a) => a.map((r, i) => ({ label: "S" + (i + 1), events_T: r[0], n_T: r[1], events_C: r[2], n_C: r[3] }));
const BASE = [[0, 250, 1, 248], [2, 500, 5, 510], [0, 180, 3, 182], [1, 320, 4, 325], [3, 600, 7, 605], [0, 95, 2, 98], [2, 450, 6, 445], [1, 210, 3, 215]];
const CASES = {
  "page default example (8 studies, 3 with a zero arm)": { d: BASE, k: 8, theta: -1.23431274150403, tau2: 0 },
  "default + a study with events in every participant": { d: BASE.concat([[20, 20, 15, 15]]), k: 8, theta: -1.23431274150403, tau2: 0 },
  "one arm with events in every participant": { d: [[5, 20, 3, 20], [10, 10, 6, 12], [4, 15, 2, 15], [7, 18, 7, 19]], k: 4, theta: 0.82592340271489, tau2: 0.0457209895793099 },
  "two studies left after drop00": { d: [[2, 50, 5, 50], [1, 45, 4, 44], [0, 40, 0, 41]], k: 2, theta: -1.16578826, tau2: 0 },
};
for (const [name, c] of Object.entries(CASES)) {
  test("CM.EL fits where metafor's default rma.glmm fails: " + name, () => {
    const f = E.fitConditionalExact(rows(c.d));
    assert.strictEqual(f.ok, true, "the page must fit this input: " + f.error);
    assert.strictEqual(f.k, c.k);
    assert.ok(Math.abs(f.theta - c.theta) <= 1e-6, "log OR " + f.theta + " vs oracle " + c.theta);
    const t2 = Math.max(f.tau2 || 0, 0);
    assert.ok((t2 < 1e-8 && c.tau2 < 1e-8) || Math.abs(t2 - c.tau2) <= 1e-6, "tau2 " + t2 + " vs oracle " + c.tau2);
  });
}
