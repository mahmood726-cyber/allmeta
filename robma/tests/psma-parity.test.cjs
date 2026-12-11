// RoBMA-PSMA engine vs the independent R cubature reference and metafor::selmodel (robma/VALIDATION_PROTOCOL.md).
// Run: node --test "robma/tests/*.test.cjs"   (the corpus takes a few minutes: k up to 81, 36 models each)
"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const E = require("../../shared/robma-psma.js");
const C = require("./psma-compare.cjs");
const fx = C.loadFixture();

test("fixture is the corpus run, records versions, and states that RoBMA was not run", () => {
  assert.equal(fx.meta.mode, "corpus");
  assert.match(fx.meta.R, /^R version 4\.6\.0/);
  assert.equal(fx.meta.metafor, "5.2.1");
  assert.match(fx.meta.note, /RoBMA not run/);
  assert.deepEqual(fx.datasets.map(d => d.name), ["lehmann2018", "bangertdrowns2004", "baskerville2012", "raudenbush1985",
    "hackshaw1998", "S1-no-selection", "S2-selection", "S3-null", "S4-small-study", "S5-all-significant", "S6-k3"]);
  // the stick-breaking weight construction reproduces the order-statistic means of the cumulative unit Dirichlet
  for (const v of C.asArray(fx.meta.stickCheckMaxAbs)) assert.ok(v < 1e-8, String(v));
});

test("repeat runs give bit-identical marginal likelihoods, probabilities and Bayes factors (no Monte Carlo error)", () => {
  for (const name of ["S6-k3", "S2-selection"]) {
    const D = fx.datasets.find(d => d.name === name);
    const a = E.psma(D.yi, D.sei), b = E.psma(D.yi, D.sei);
    a.models.forEach((m, j) => {
      assert.ok(Object.is(m.logML, b.models[j].logML), `${name} model ${j} logML`);
      assert.ok(Object.is(m.postProb, b.models[j].postProb), `${name} model ${j} postProb`);
      assert.ok(Object.is(m.err, b.models[j].err), `${name} model ${j} err`);
    });
    for (const x of ["effect", "hetero", "bias"]) assert.ok(Object.is(a.inclusion[x].logBf, b.inclusion[x].logBf));
  }
});

for (const D of fx.datasets) {
  test(`Bayesian ensemble agrees with the exact reference: ${D.name} (k = ${D.yi.length}, 77 checks)`, () => {
    const { checks } = C.bayesChecks(E, D);
    assert.equal(checks.length, 77);
    const bad = checks.filter(c => !c.pass);
    assert.deepEqual(bad.map(c => `${c.what}: app ${c.app} ref ${c.ref} diff ${c.diff}`), []);
  });
  test(`ML step-function fits agree with metafor::selmodel or refuse an empty interval: ${D.name}`, () => {
    const checks = C.mlChecks(E, D);
    assert.ok(checks.length >= 6);
    // metafor errors (class "R limitation") have nothing to compare with; the app result there must still be a
    // refusal or a finite converged fit
    for (const c of checks.filter(c => c.cls === "R limitation")) assert.match(String(c.app), /^refused: |converged true$/);
    // "R local maximum": the app fit has a strictly higher likelihood than metafor's (see psma-compare.cjs)
    assert.deepEqual(checks.filter(c => !c.pass && c.cls !== "R limitation" && c.cls !== "R local maximum").map(c => `${c.what}: app ${c.app} ref ${c.ref} diff ${c.diff}`), []);
  });
}
