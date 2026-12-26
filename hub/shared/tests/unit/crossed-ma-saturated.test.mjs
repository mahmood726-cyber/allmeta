// Synthetic review fixtures, reproduced with R 4.6.0 / metafor 5.2.1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6,
  `${actual} vs ${expected}`);

for (const struct of ["HCS", "DIAG", "UN"]) {
  test(`${struct}: saturated fixed-covariance t inference uses one degree of freedom`, () => {
    // rma.mv(yi, vi, mods=~factor(inner)-1, random=~inner|outer,
    //        struct=struct, method="REML", test="t")
    const f = G.fit({
      yi: [0, 1, 2], vi: [.1, .1, .1], inner: ["1", "2", "3"],
      outer: ["s1", "s2", "s3"], struct, fixed: "levels", method: "REML", test: "t",
    });
    assert.equal(f.ddf, 1);
    [1, 0.1949822290421366, 0.0998319659076187].forEach((p, i) => near(f.pval[i], p));
    for (let i = 0; i < 3; i++) {
      near(f.beta[i], i);
      near(f.se[i], Math.sqrt(.1));
      near(f.lower[i], i - 4.018054738273094);
      near(f.upper[i], i + 4.018054738273094);
    }
    assert.equal(f.QM.df2, 1);
    near(f.QM.p, 0.1777048274559142);
    assert.equal(f.equal.df2, 1);
    near(f.equal.p, 0.2182178902359924);
    // Residual heterogeneity still has no degrees of freedom.
    assert.equal(f.QE.df, 0);
    assert.ok(Number.isNaN(f.QE.p));
  });
}

test("UN: fixed-zero variances do not consume correlation coordinates in the row guard", () => {
  // rma.mv(yi, vi, random=~inner|outer, struct="UN", method="REML")
  const f = G.fit({
    yi: [0, 1, 2, -.5], vi: [.1, .1, .1, .1], inner: ["1", "1", "2", "3"],
    outer: ["s1", "s2", "s1", "s1"], struct: "UN", method: "REML", fixed: "intercept",
  });
  assert.equal(f.converged, true);
  assert.equal(f.chol, true);
  near(f.logLik, -16.81044071133023);
  near(f.beta[0], 0.6911436314459727);
  // R optimize() of the scalar diagonal REML likelihood (tol=1e-12);
  // default nlminb stops about 1.9e-6 away in tau2 on this flat optimum.
  near(f.tau2[0], 0.2247647699100219);
  assert.deepEqual(f.tau2.slice(1), [0, 0]);
  // metafor's IC parameter count still includes all three observed pairs.
  assert.equal(f.parms, 5);
  near(f.AIC, 43.62088142266046);
  near(f.BIC, -2 * f.logLik + 5 * Math.log(3));
  near(f.AICc, -2 * f.logLik + 70);
});
