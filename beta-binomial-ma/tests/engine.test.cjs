// beta-binomial-ma engine unit tests: likelihood against a naive reference, derivatives, refusals, boundary.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const E = require("../../shared/beta-binomial-ma.js");
const rows = (a) => a.map((r, i) => ({ label: "S" + (i + 1), events_T: r[0], n_T: r[1], events_C: r[2], n_C: r[3] }));

// Naive reference: product form summed term by term (no closed forms, no regime switch).
function naiveLL(data, b0, b1, g) {
  let ll = 0;
  for (const r of data) for (const [y, n, x] of [[r[0], r[1], 1], [r[2], r[3], 0]]) {
    const mu = 1 / (1 + Math.exp(-(b0 + b1 * x)));
    let s = 0;
    for (let i = 1; i <= Math.min(y, n - y); i++) s += Math.log((n - Math.min(y, n - y) + i) / i);
    for (let k = 0; k < y; k++) s += Math.log(mu + k * g);
    for (let k = 0; k < n - y; k++) s += Math.log(1 - mu + k * g);
    for (let k = 0; k < n; k++) s -= Math.log(1 + k * g);
    ll += s;
  }
  return ll;
}

test("log-likelihood equals the naive product form (both summation regimes)", () => {
  const data = [[3, 2000, 7, 1990], [0, 150, 1, 160], [12, 900, 30, 905], [0, 40, 0, 41]];
  const P = E.prepare(rows(data));
  for (const g of [0, 1e-7, 1e-4, 0.003, 0.05, 0.4, 3]) for (const [b0, b1] of [[-4, 0.3], [-2.5, -1.2], [-6, 2]]) {
    const a = E.loglik(P.arms, b0, b1, g), b = naiveLL(data, b0, b1, g);
    assert.ok(Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(b)), `g=${g} b=(${b0},${b1}): ${a} vs ${b}`);
  }
});

test("analytic gradient and Hessian match central differences", () => {
  const P = E.prepare(rows([[3, 2000, 7, 1990], [0, 150, 1, 160], [12, 900, 30, 905]]));
  const p = [-4, 0.4, 0.02], h = 1e-6, e = E.evalAll(P.arms, ...p);
  for (let i = 0; i < 3; i++) {
    const a = p.slice(), b = p.slice(); a[i] += h; b[i] -= h;
    const fd = (E.loglik(P.arms, ...a) - E.loglik(P.arms, ...b)) / (2 * h);
    assert.ok(Math.abs(fd - e.grad[i]) <= 1e-5 * Math.max(1, Math.abs(fd)), `grad ${i}: ${e.grad[i]} vs ${fd}`);
    for (let j = 0; j < 3; j++) {
      const fdh = (E.evalAll(P.arms, ...a).grad[j] - E.evalAll(P.arms, ...b).grad[j]) / (2 * h);
      assert.ok(Math.abs(fdh - e.hess[i][j]) <= 1e-4 * Math.max(1, Math.abs(fdh)), `hess ${i}${j}: ${e.hess[i][j]} vs ${fdh}`);
    }
  }
});

test("double-zero studies are kept and change the fit", () => {
  const withDz = [[2, 50, 4, 50], [1, 40, 3, 42], [0, 30, 0, 30], [0, 25, 0, 26], [0, 60, 0, 58], [3, 80, 5, 78]];
  const f = E.fit(rows(withDz)), g = E.fit(rows(withDz.filter((r) => r[0] + r[2] > 0)));
  assert.strictEqual(f.k, 6);
  assert.strictEqual(f.double_zero, 3);
  assert.notStrictEqual(f.loglik, g.loglik);
});

test("at the rho = 0 boundary the fit is the closed-form binomial MLE and the KKT condition holds", () => {
  const d = [[5, 100, 10, 100], [5, 100, 10, 100], [5, 100, 10, 100], [5, 100, 10, 100]];
  const f = E.fit(rows(d));
  assert.strictEqual(f.boundary, true);
  assert.strictEqual(f.rho, 0);
  assert.ok(Math.abs(f.theta - (Math.log(20 / 380) - Math.log(40 / 360))) < 1e-9);
  assert.ok(f.grad[2] <= 0, "score for rho at 0 must be <= 0");
});

test("profile CI contains the MLE and is wider than the Wald CI on a sparse example", () => {
  const f = E.fit(rows([[0, 20, 2, 20], [0, 25, 1, 24], [1, 30, 3, 30]]));
  assert.ok(f.profile.lo < f.theta && f.theta < f.profile.hi);
  assert.ok(f.profile.lo < f.wald.lo, "profile lower bound extends below Wald on this skewed likelihood");
  // the profile deviance at each bound equals qchisq(.95, 1)
  const P = E.prepare(rows([[0, 20, 2, 20], [0, 25, 1, 24], [1, 30, 3, 30]]));
  for (const b of [f.profile.lo, f.profile.hi]) {
    const r = E.profileAt(P.arms, b, [f.b0, b, f.gamma]);
    assert.ok(Math.abs(2 * (f.loglik - r.e.ll) - E.CHI1_95) < 1e-6);
  }
});

test("refusals carry a reason and never a number", () => {
  const cases = {
    "not a whole number": [[1.5, 20, 2, 20], [1, 30, 3, 30]],
    "exceed": [[25, 20, 2, 20], [1, 30, 3, 30]],
    "negative": [[-1, 20, 2, 20], [1, 30, 3, 30]],
    "No events in any arm": [[0, 20, 0, 20], [0, 30, 0, 30]],
    "every treatment arm": [[0, 20, 2, 20], [0, 30, 1, 30]],
    "every control arm": [[2, 20, 0, 20], [1, 30, 0, 30]],
    "Every treatment participant": [[20, 20, 15, 20], [30, 30, 20, 30]],
    "At least 2 studies": [[2, 20, 3, 20]],
    "at least one participant": [[0, 0, 1, 10], [1, 10, 2, 10]],
    "not a number": [[NaN, 10, 1, 10], [1, 10, 2, 10]],
  };
  for (const [msg, d] of Object.entries(cases)) {
    const f = E.fit(rows(d));
    assert.strictEqual(f.ok, false, msg);
    assert.ok(f.error.includes(msg), `${msg}: ${f.error}`);
    assert.strictEqual(f.theta, undefined);
  }
});

test("R script export names both reference packages", () => {
  const s = E.rScript(rows([[1, 10, 2, 10], [0, 12, 1, 11]]));
  assert.match(s, /betabin\(cbind\(y, n - y\) ~ trt, ~ 1/);
  assert.match(s, /family = betabinomial/);
  assert.match(s, /y = c\(1, 0, 2, 1\)/);
});
