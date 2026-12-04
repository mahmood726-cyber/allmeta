// Beats-R B1: a specification that leaves a single study is not a meta-analysis. A plain rma() loop
// returns a "pooled" estimate and p-value for it (silently for FE and RE with a Wald test; with only a
// warning for test="knha", which metafor switches to z). The app refuses the specification, states the
// reason and keeps it in the denominator.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const h = require("./harness.cjs");

test("k = 1 specifications: R returns numbers, the app refuses with a reason", () => {
  const fx = h.loadFixture(), V = h.loadEngine();
  let nK1 = 0, nSilent = 0, nWarned = 0;
  for (const c of Object.values(fx.cases)) {
    const { data, cfg } = h.caseInput(c);
    const app = V.run(data, cfg);
    h.arr(c.result.specs).forEach((R, i) => {
      if (R.k !== 1) return;
      nK1++;
      assert.equal(typeof R.naive.estimate, "number", "R naive loop returned an estimate");
      assert.equal(typeof R.naive.pval, "number", "R naive loop returned a p-value");
      const warned = h.arr(R.naive.warnings).length > 0;
      if (warned) nWarned++; else nSilent++;
      const A = app.specs[i];
      assert.equal(A.status, "refused");
      assert.match(A.reason, /^k = 1 < 2 studies$/);
      assert.equal(A.estimate, undefined);
    });
    // refused specifications stay in the denominator
    assert.equal(app.nSpecs, app.nFit + app.nRefused);
    assert.equal(app.nSpecs, c.result.size);
  }
  assert.equal(nK1, 26);
  assert.ok(nSilent > 0, "at least one silent R return");
  console.log(`k=1 specifications: ${nK1}; R returned a number silently in ${nSilent}, with a warning in ${nWarned}; app refused ${nK1}`);
});

test("a single-study 'random-effects' fit in R is just the study itself", () => {
  const fx = h.loadFixture();
  const s = h.arr(fx.cases.S2_small.result.specs).find((x) => x.k === 1 && x.spec.analysis === "RE/REML/wald");
  assert.equal(s.naive.estimate, 0.3);           // the single study's yi
  assert.equal(s.naive.tau2, 0);                 // heterogeneity cannot be estimated
  assert.deepEqual(h.arr(s.naive.warnings), []); // and no warning says so
});
