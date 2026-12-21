// Synthetic adversarial fixtures; references reproduced with R 4.6.0 / metafor 5.2.1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");
const oneVariance = {
  yi: [0, 1, -1, .8, -.7, .5, 2, -.5], vi: Array(8).fill(.01),
  inner: ["1", "1", "1", "1", "1", "1", "2", "3"],
  outer: ["s1", "s2", "s3", "s4", "s5", "s6", "s1", "s1"],
  method: "REML", fixed: "intercept",
};

for (const struct of ["HCS", "HAR"]) {
  test(`${struct}: retain metafor's shared correlation with three levels and one free variance`, () => {
    // rma.mv(yi, vi, random=~inner|outer, struct=struct, data=oneVariance)
    const f = G.fit({ ...oneVariance, struct });
    assert.ok(Math.abs(f.logLik - (-162.5891925279235)) < 1e-6);
    assert.equal(f.parms, 3);
    assert.ok(Math.abs(f.AIC - 331.178385055847) < 1e-6);
    assert.ok(Math.abs(f.BIC - (-2 * f.logLik + 3 * Math.log(7))) < 1e-6);
    assert.ok(Math.abs(f.AICc - (-2 * f.logLik + 14)) < 1e-6);
    assert.doesNotMatch(f.params.find(p => p.kind === "rho").note, /fixed at 0/);
  });
}

const un = {
  yi: [.966, -.582, -.255, .129, .397, -.918], vi: Array(6).fill(.1),
  inner: ["a", "b", "a", "c", "b", "c"],
  outer: ["s1", "s1", "s2", "s2", "s3", "s4"],
  struct: "UN", method: "REML", fixed: "intercept",
};

test("UN profile compares alternative correlation-sign maxima even when the first fit is finite", () => {
  const f = G.fit(un);
  // Max of rma.mv(tau2=c(NA, 2.7671573044225615, NA), control=list(
  // cholesky=FALSE, tau2.init=c(1.3948, 2.7672, .7206), rho.init=c(-.9, r, 0)))
  // for r in c(-.9, .9); the old endpoint lies inside the confidence set.
  const ll = f.profileLogLik(1, 2.7671573044225615);
  assert.ok(Math.abs(ll - (-5.773724754317026)) < 1e-6, `profile logLik ${ll}`);
});

test("UN variance interval reaches the likelihood-ratio cutoff on the higher profile branch", () => {
  const f = G.fit(un);
  assert.equal(f.converged, true);
  const ci = f.profileInterval(1);
  // uniroot over the maximum of the two R profile starts above; qchisq(.95, 1)/2.
  assert.ok(Math.abs(ci.upper - 3.88900323254077) < 1e-6, `upper ${ci.upper}`);
  assert.equal(ci.lower, 0);
  assert.equal(ci.unreliable, false);
  assert.ok(Math.abs(f.logLik - f.profileLogLik(1, ci.upper) - 1.920729410347062) < 1e-6);
});
