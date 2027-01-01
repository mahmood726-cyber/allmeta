// Engine unit checks that need no fixture.
"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const E = require("../../shared/robma-psma.js");

test("a p-value exactly at a cut-point belongs to the interval (lo, hi] (metafor's convention and the page labels)", () => {
  // y = 0 gives a one-sided p of exactly 0.5; |y/se| = qnorm(0.975) gives a two-sided p of exactly .05 up to rounding
  const wf = E.WEIGHT_FUNCTIONS.find(w => w.id === "wf1s.05.5");
  assert.deepEqual(E.intervalCounts([0, 1, -1], [0.2, 0.2, 0.2], wf), [1, 1, 1]);   // p = .5 -> (.05, .5]; p ~ 3e-7 -> [0, .05]; p ~ 1 -> (.5, 1]
  const one = E.WEIGHT_FUNCTIONS.find(w => w.id === "wf1s.05");
  assert.deepEqual(E.intervalCounts([0, 1], [0.2, 0.2], one), [1, 1]);
});

test("Gauss-Hermite weights sum to sqrt(pi); pnorm/qnorm agree with R to 1e-15", () => {
  for (const n of [7, 11, 21, 41]) {
    const g = E._gaussHermite(n), s = g.lw.reduce((a, l) => a + Math.exp(l), 0);
    assert.ok(Math.abs(s - Math.sqrt(Math.PI)) < 1e-13, `n = ${n}: ${s}`);
  }
  assert.ok(Math.abs(E._pnorm(1.959963984540054) - 0.975) < 1e-15);
  assert.ok(Math.abs(E._qnorm(0.95) - 1.6448536269514722) < 1e-14);
  assert.ok(Math.abs(E._logPhi(-40) - (-804.6084420137538)) < 1e-9);             // R: pnorm(-40, log.p = TRUE)
});

test("the 36 models and their prior probabilities follow the published RoBMA-PSMA split", () => {
  const m = E.buildModels();
  assert.equal(m.length, 36);
  assert.ok(Math.abs(m.reduce((s, x) => s + x.prior, 0) - 1) < 1e-15);
  const by = id => m.filter(x => x.bias === id).reduce((s, x) => s + x.prior, 0);
  assert.ok(Math.abs(by("none") - 0.5) < 1e-15 && Math.abs(by("PET") - 0.125) < 1e-15 && Math.abs(by("PEESE") - 0.125) < 1e-15);
  for (const wf of E.WEIGHT_FUNCTIONS) assert.ok(Math.abs(by(wf.id) - 1 / 24) < 1e-15);
  assert.deepEqual(E.DEFAULT_PRIORS, { muSD: 1, tauScale: 0.15, petScale: 1, peeseScale: 5 });
});

test("inputs that cannot be analysed are refused with a reason", () => {
  assert.throws(() => E.psma([0.1, 0.2], [0.1, 0.1]), /at least 3 studies/);
  assert.throws(() => E.psma([0.1, NaN, 0.2], [0.1, 0.1, 0.1]), /not a finite number/);
  assert.throws(() => E.psma([0.1, 0.2, 0.3], [0.1, 0, 0.1]), /finite and positive/);
  assert.throws(() => E.psma([0.1, 0.2, 0.3], [0.1, 1e-200, 0.1]), /supported numerical range/);
});
