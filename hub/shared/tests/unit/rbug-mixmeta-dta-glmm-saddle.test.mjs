// mixmeta 1.2.2 register row 1 (a structured covariance fit that stops at a false optimum and
// still says "converged"), tested on the bivariate binomial model of dta-glmm (shared/dta-glmm.js).
//
// A zero on the diagonal of the Cholesky factor of the between-study covariance (a variance of 0,
// or a correlation of +-1) is a stationary point of the likelihood by symmetry, whether or not it
// is a maximum. Newton's method can stop there with a gradient below 1e-9 and report "converged".
// Each data set below is a simulated set of 4 to 6 small studies with high accuracy and zero cells
// on which the engine on main stopped at such a point (variance of logit sensitivity = 0).
// Reference: R 4.5.1, lme4::glmer(cbind(true, n - true) ~ 0 + sens + spec + (0 + sens + spec | study),
// binomial, bobyqa) from 6 starting values; `lme4` is the highest log-likelihood of the 6, and the
// same value was found by a Nelder-Mead search of the engine's own Laplace likelihood from 28 starts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "shared/dta-glmm.js"));
const rows = (a) => a.map(([tp, fn, fp, tn]) => ({ tp, fn, fp, tn }));

// mainLogLik: what the engine on main returned (converged = true, variance of logit sensitivity 0)
const CASES = [
  { id: "zeros_k5", data: [[19, 0, 0, 24], [19, 1, 3, 13], [16, 0, 0, 21], [21, 0, 0, 10], [8, 0, 2, 15]], mainLogLik: -9.58575, lme4: -8.73952, theta: [2.0133, 1.5621, 0], fixef: [5.8648, 3.6193] },
  { id: "g37", data: [[32, 0, 1, 52], [33, 0, 1, 48], [45, 0, 6, 11], [23, 0, 0, 14], [16, 0, 0, 15], [18, 1, 35, 18]], mainLogLik: -17.83789, lme4: -15.92975, theta: [5.6275, 2.3562, 0], fixef: [11.8995, 3.0205] },
  { id: "g52", data: [[15, 0, 0, 9], [27, 1, 3, 20], [29, 0, 0, 14], [20, 0, 0, 7], [24, 1, 7, 20]], mainLogLik: -11.55906, lme4: -10.71389, theta: [1.3865, 1.5152, 0], fixef: [4.8568, 3.0721] },
  { id: "g93", data: [[19, 0, 0, 18], [17, 0, 0, 19], [18, 0, 1, 13], [13, 0, 0, 20], [16, 2, 0, 17], [15, 1, 0, 15]], mainLogLik: -8.6923, lme4: -8.39813, theta: [0.8973, -1.3757, 0], fixef: [3.8377, 5.3853] },
  { id: "g82", data: [[16, 1, 14, 31], [43, 0, 2, 53], [53, 0, 5, 14], [52, 2, 0, 38]], mainLogLik: -16.17437, lme4: -16.02465, theta: [0.3399, -1.6428, 0], fixef: [4.122, 2.4711] },
  { id: "g83", data: [[48, 1, 1, 12], [29, 0, 0, 29], [12, 0, 0, 51], [16, 0, 1, 14], [43, 1, 0, 7]], mainLogLik: -7.75865, lme4: -7.69031, theta: [0.1649, 0.8538, 0], fixef: [4.3326, 4.1657] },
];

for (const c of CASES) {
  test(`${c.id}: the reported log-likelihood is not below lme4's (main: ${c.mainLogLik}, lme4: ${c.lme4})`, () => {
    const f = G.fit(rows(c.data), { nAGQ: 1 });
    assert.ok(f.logLik >= c.lme4 - 1e-3, `log-likelihood ${f.logLik} is ${(c.lme4 - f.logLik).toFixed(4)} below lme4 ${c.lme4} (converged = ${f.converged})`);
    // the same optimum: between-study variances from lme4's theta, loosely (glmer stops early; flat likelihood)
    const vA = c.theta[0] ** 2, vB = c.theta[1] ** 2 + c.theta[2] ** 2;
    assert.ok(Math.abs(f.between.varSens - vA) < 0.05 * Math.max(1, vA), `variance of logit sensitivity ${f.between.varSens} vs lme4 ${vA}`);
    assert.ok(Math.abs(f.between.varSpec - vB) < 0.05 * Math.max(1, vB), `variance of logit specificity ${f.between.varSpec} vs lme4 ${vB}`);
    assert.ok(Math.abs(f.logitSens.estimate - c.fixef[0]) < 0.02 * Math.max(1, c.fixef[0]), `logit sensitivity ${f.logitSens.estimate} vs lme4 ${c.fixef[0]}`);
    assert.ok(Math.abs(f.logitSpec.estimate - c.fixef[1]) < 0.02 * Math.max(1, c.fixef[1]), `logit specificity ${f.logitSpec.estimate} vs lme4 ${c.fixef[1]}`);
  });
}

test("the log-likelihood reported is the engine's own likelihood at the reported parameters", () => {
  for (const c of CASES) {
    const s = rows(c.data), f = G.fit(s, { nAGQ: 1 });
    assert.ok(Math.abs(G.logLikAt(s, f.par, 1) - f.logLik) < 1e-8, c.id);
  }
});

test("a fit whose zero variance is the maximum keeps it, and says it is on the boundary", () => {
  // equal sensitivity (80%) and specificity (90%) in every study: both variances are 0 at the maximum
  const s = rows([[40, 10, 10, 90], [80, 20, 20, 180], [20, 5, 5, 45], [60, 15, 15, 135], [100, 25, 25, 225]]);
  const f = G.fit(s, { nAGQ: 1 });
  assert.ok(f.converged && f.between.onBoundary);
  assert.ok(f.between.varSens < 1e-8 && f.between.varSpec < 1e-8);
  assert.ok(Math.abs(f.sens.estimate - 0.8) < 1e-6 && Math.abs(f.spec.estimate - 0.9) < 1e-6);
  assert.ok(Math.abs(f.logLik - -21.28119) < 1e-4, String(f.logLik));
});
