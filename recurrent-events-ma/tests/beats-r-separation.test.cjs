// BR3: S6, zero events in every treatment arm. The maximum-likelihood log rate ratio is -infinity, so no finite
// estimate exists. metafor rma.glmm(measure = "IRR", model = "UM.FS") nevertheless returns a finite number
// (about -40 with SE about 4e7) without an error; the app refuses the one-stage fit and says why.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/recurrent-events-ma.js");
const C = require("./compare.cjs");

const d = C.oracle.datasets.find((x) => x.id === "S6_separation");

test("R UM.FS returns a finite estimate for an infinite MLE", () => {
  const g = d.rma_glmm_umfs;
  assert.equal(g.error, undefined);
  assert.ok(Number.isFinite(g.beta) && g.beta < -20, "beta " + g.beta);
  assert.ok(g.se > 1e6, "se " + g.se);
});

test("the likelihood has no maximum: it increases monotonically as mu decreases (independent check)", () => {
  const data = d.rows.map((r) => ({ x: r.eT, m: r.eT + r.eC, off: Math.log(r.tT / r.tC) }));
  let prev = -Infinity;
  for (const mu of [0, -2, -5, -10, -20, -40]) {
    const ll = E._cmelLL(data, mu, 0).ll;      // tau = 0; tau > 0 cannot rescue a monotone likelihood
    assert.ok(ll > prev, "mu " + mu); prev = ll;
  }
  assert.ok(prev < 0 && prev > -1e-6, "loglik tends to 0 from below: " + prev);
});

test("app refuses the one-stage fit and names separation", () => {
  const c = E.fitCMEL(C.rowsOf(d));
  assert.equal(c.ok, false);
  assert.match(c.error, /separation/);
  assert.equal(c.mu, undefined);
});
