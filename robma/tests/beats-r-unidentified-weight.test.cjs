// Beats-R claim: where a selection weight is not identified (an interval with no observed p-value), the app refuses
// the ML step-function fit with the reason, while metafor::selmodel (5.2.1) returns numbers. The numbers metafor
// returns are not a maximum of the likelihood (cases where metafor itself stopped with an error, e.g. k = 3, are not
// counted here): with an empty interval j the weight delta_j enters only the
// normalising constants A_i (increasing in delta_j), so halving metafor's delta_j strictly raises the likelihood.
"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const E = require("../../shared/robma-psma.js");
const C = require("./psma-compare.cjs");
const fx = C.loadFixture();

const cases = [];
for (const D of fx.datasets) C.asArray(D.ml).forEach((R, i) => {
  const counts = C.asArray(R.counts);
  if (counts.some(c => c === 0) && !R.error) cases.push({ D, R, wf: E.WEIGHT_FUNCTIONS[i], empty: counts.map((c, j) => c === 0 ? j : -1).filter(j => j >= 0) });
});

test("the corpus contains empty-interval cases (the claim is shown on real fixture data, not assumed)", () => {
  assert.ok(cases.length >= 3, "cases: " + cases.length);
  assert.ok(cases.some(c => c.D.name === "S5-all-significant"));
});

for (const c of cases) {
  test(`${c.D.name} ${c.wf.id}: metafor returns an estimate, the app refuses with the reason`, () => {
    // R side (from the committed fixture): no error, finite estimates, and its own warning about the empty interval
    assert.equal(c.R.error ?? null, null);
    assert.ok(Number.isFinite(c.R.mu) && Number.isFinite(c.R.logLik));
    assert.ok(C.asArray(c.R.warnings).some(w => /do not contain any observed p-values/.test(w)), "metafor warning present");
    // app side
    const app = E.stepML(c.D.yi, c.D.sei, c.wf);
    assert.equal(app.refused, true);
    assert.match(app.reason, /no observed .*p-value in interval/);
    assert.match(app.reason, /not identified/);
  });
  test(`${c.D.name} ${c.wf.id}: metafor's returned weights are not a likelihood maximum`, () => {
    const delta = C.asArray(c.R.delta).slice();
    const at = E.logLikWF(c.D.yi, c.D.sei, c.wf, c.R.mu, c.R.tau2, delta);
    assert.ok(Math.abs(at - c.R.logLik) < 1e-6, "the app likelihood reproduces metafor's logLik at metafor's estimate");
    const target = c.empty.find(j => j > 0);
    if (target === undefined) return;          // only the reference interval is empty: nothing to halve
    const lowered = delta.slice(); lowered[target] /= 2;
    const higher = E.logLikWF(c.D.yi, c.D.sei, c.wf, c.R.mu, c.R.tau2, lowered);
    assert.ok(higher > at, `halving the empty interval's weight raises logLik: ${higher} > ${at}`);
  });
}
