// crossed-ma, panel "Covariance structure between levels" (crossed-ma/struct.js): a parameter that the data
// cannot inform must not be printed as an estimate (mixmeta 1.2.2 register row 14: REML returned its starting
// value, "converged", with no warning).
//  1. One row in every outer level, CS / AR / CAR: the correlation is not in the likelihood. The page printed
//     rho = 0.5 (its first starting value) with an empty note, a profile interval of -1 to 1, counted it as a
//     parameter (3) and gave AIC 8.265507. metafor 4.8-0 (webR, R 4.5.1) fixes rho at 0 with a warning:
//     parms 2, AIC 6.265507, BIC 6.157328, logLik -1.132754, the same as ID on these data.
//  2. All rows in one outer level, CS, common mean, REML: only tau2 * (1 - rho) is identified. The page printed
//     tau2 0.0954, rho 0.271, SE of the mean 0.1902, "converged"; the restricted log-likelihood is the same
//     (-1.1327537490) for rho = 0, 0.3, 0.6, 0.9, 0.99 on that ridge, where the SE of the mean runs from 0.10 up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const S = require("../../../../crossed-ma/struct.js");
const y = [0.1, 0.4, 0.2, 0.9, 0.3, 0.5, 0.7, 0.15], v = [0.01, 0.01, 0.012, 0.01, 0.02, 0.02, 0.015, 0.011];
const single = { yi: y, vi: v, inner: ["1", "2", "1", "2", "1", "2", "1", "2"], outer: y.map((_, i) => "o" + i) };
const oneOuter = { yi: y, vi: v, inner: ["1", "2", "3", "4", "5", "6", "7", "8"], outer: y.map(() => "a") };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

for (const struct of ["CS", "AR", "CAR"]) {
  test(`${struct}, one row per outer level: rho is fixed at 0 and said to be, as metafor (parms 2, AIC 6.265507)`, () => {
    const f = S.fit({ ...single, struct });
    const rho = f.params.find(p => p.kind === "rho");
    assert.equal(rho.estimate, 0, "not the starting value 0.5");
    assert.match(rho.note, /fixed at 0/);
    assert.equal(f.parms, 2);
    near(f.logLik, -1.132754, 5e-7, "logLik"); near(f.AIC, 6.265507, 5e-7, "AIC"); near(f.BIC, 6.157328, 5e-7, "BIC");
    near(f.tau2[0], 0.06953523, 5e-7, "tau2");
    const ci = f.profileInterval(f.params.indexOf(rho));
    assert.ok(Number.isNaN(ci.lower) && Number.isNaN(ci.upper), "no interval for a parameter that is not estimated");
    // the off-diagonal of the reported covariance matrix is not tau2 * 0.5
    assert.equal(f.G[0][1], 0);
  });
}

test("with one row per outer level CS, AR, CAR and ID are the same model: same logLik, AIC and BIC", () => {
  const id = S.fit({ ...single, struct: "ID" });
  for (const struct of ["CS", "AR", "CAR"]) {
    const f = S.fit({ ...single, struct });
    near(f.logLik, id.logLik, 1e-9, struct + " logLik"); near(f.AIC, id.AIC, 1e-9, struct + " AIC"); near(f.BIC, id.BIC, 1e-9, struct + " BIC");
    near(f.se[0], id.se[0], 1e-9, struct + " SE");
  }
});

test("HCS and HAR with one row per outer level keep metafor's count (parms 3, AIC 8.156279)", () => {
  for (const struct of ["HCS", "HAR"]) { const f = S.fit({ ...single, struct }); assert.equal(f.parms, 3); near(f.AIC, 8.156279, 5e-7, struct); }
});

test("CS, one outer level, common mean: the restricted likelihood is flat along tau2 * (1 - rho) = constant", () => {
  const c = 0.0695352085369919, ll = [0, 0.3, 0.6, 0.9, 0.99].map(rho => S.logLikAt({ ...oneOuter, struct: "CS" }, [c / (1 - rho)], [rho]).logLik);
  ll.forEach(x => near(x, ll[0], 1e-9, "ridge"));
});

test("CS, one outer level, common mean, REML: refused with the reason, not a point on the ridge", () => {
  assert.throws(() => S.fit({ ...oneOuter, struct: "CS" }), /not identifiable under REML[\s\S]*Use the structure ID/);
  assert.throws(() => S.fit({ ...oneOuter, struct: "CS", rhoW: 0.5 }), /not identifiable under REML/);
  const id = S.fit({ ...oneOuter, struct: "ID" });
  near(id.logLik, -1.1327537490, 1e-9, "ID is identified on the same rows"); near(id.se[0], 0.10176, 5e-6, "SE");
});

test("identified fits are unchanged: CS with two rows per outer level; AR with one outer level", () => {
  const two = { yi: y, vi: v, inner: single.inner, outer: ["a", "a", "b", "b", "c", "c", "d", "d"] };
  const cs = S.fit({ ...two, struct: "CS" });
  near(cs.logLik, -0.5462946726308306, 1e-10, "CS logLik"); assert.equal(cs.parms, 3); assert.equal(cs.params.find(p => p.kind === "rho").note, "");
  const ar = S.fit({ ...oneOuter, struct: "AR" });
  near(ar.logLik, -0.75897614, 5e-8, "AR logLik"); assert.equal(ar.converged, true);
});
