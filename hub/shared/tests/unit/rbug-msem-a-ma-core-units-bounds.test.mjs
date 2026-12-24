// metaSEM 2.0 fault register, classes M3 (unit invariance), M5 (variance component at the boundary), M4 (bad
// inputs) and register row 56 (a variance of 1e9 or more treated as missing), tested on the shared engine
// shared/ma-core.js and the Q-profile interval shared/heterogeneity-ci.js. These tests pin that the engine does NOT
// show the faults on the tested inputs; they pass on unmodified main.
//
// metaSEM: Hox02 with effects x 30000 gives tau2 ~ 0 and I2 ~ 0 with status "converged" (fixed start value 0.1);
// Hox02 / 1e5 leaves tau2 at the absolute lower bound 1e-10; reml() can return a negative variance.
//
// Data: a fresh Hox02-like set (k = 20, sampling variances about 0.1, tau2 about 0.1), written out below.
// Reference values at scale 1 were computed independently of the engine, in this file:
//   * DL, HE, HS: the closed forms, coded here from the papers (refDL, refHE, refHS).
//   * REML, ML: the Fisher-scoring fixed point iterated to a relative change of 1e-15 (refLik), started from HE.
//   * PM: bisection on the generalised Q (refPM).
//   * Q = sum w (y - ybar_w)^2 = 37.98330265664503 on 19 df; typical v (Higgins-Thompson) s2 = 0.0982304...
// and are also given as literals so a change of the reference code cannot move them unnoticed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../../../shared/ma-core.js');
const H = require('../../../../shared/heterogeneity-ci.js');

const Y = [0.19, 1.22, 0.16, 0.81, 0.46, 0.33, 0.55, 0.53, 0.2, 1.13, 0.01, 1.41, 0.02, 0.49, 0.69, 0.05, 0.91, -0.34, 0.76, 0.17];
const V = [0.116, 0.117, 0.124, 0.073, 0.061, 0.087, 0.132, 0.1, 0.094, 0.135, 0.119, 0.09, 0.075, 0.078, 0.104, 0.105, 0.099, 0.111, 0.13, 0.099];
const SCALES = [30000, 1e4, 1e6, 1e-5, 1e-6];

// ---- independent reference code (not the engine) ----
const sum = (a) => a.reduce((s, x) => s + x, 0);
function wstats(y, v, t) {
  const w = v.map((x) => 1 / (x + t)), sw = sum(w), mu = sum(w.map((x, i) => x * y[i])) / sw;
  return { w, sw, mu, Q: sum(w.map((x, i) => x * (y[i] - mu) ** 2)) };
}
function refDL(y, v) { const f = wstats(y, v, 0), c = f.sw - sum(f.w.map((x) => x * x)) / f.sw; return Math.max(0, (f.Q - (y.length - 1)) / c); }
function refHE(y, v) { const m = sum(y) / y.length; return Math.max(0, sum(y.map((x) => (x - m) ** 2)) / (y.length - 1) - sum(v) / v.length); }
function refHS(y, v) { const f = wstats(y, v, 0); return Math.max(0, (f.Q - y.length) / f.sw); }
function refLik(y, v, restricted) {
  let t = refHE(y, v);
  for (let it = 0; it < 100000; it++) {
    const f = wstats(y, v, t), sw2 = sum(f.w.map((x) => x * x));
    const next = Math.max(0, sum(f.w.map((x, i) => x * x * ((y[i] - f.mu) ** 2 - v[i]))) / sw2 + (restricted ? 1 / f.sw : 0));
    if (Math.abs(next - t) <= 1e-15 * Math.abs(t)) return next;
    t = next;
  }
  return t;
}
function refPM(y, v) {
  const df = y.length - 1; if (wstats(y, v, 0).Q <= df) return 0;
  let lo = 0, hi = 1; while (wstats(y, v, hi).Q > df) hi *= 2;
  for (let i = 0; i < 300; i++) { const m = (lo + hi) / 2; if (wstats(y, v, m).Q > df) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

const REF = { DL: 0.09814403790889861, PM: 0.10196320855670193, REML: 0.0988581885608805, ML: 0.08850191775725108,
  HE: 0.1044644736842105, HS: 0.0880883054803306, SJ: 0.13469344472147857 };
const REF_Q = 37.98330265664503, REF_I2_REML = 50.1592748693041, REF_QP = [0.01576876476626344, 0.3357018121314159];

test('scale 1: the engine equals the independent reference code and the literals', () => {
  assert.ok(rel(refDL(Y, V), REF.DL) < 1e-12);
  assert.ok(rel(refHE(Y, V), REF.HE) < 1e-12);
  assert.ok(rel(refHS(Y, V), REF.HS) < 1e-12);
  assert.ok(rel(refLik(Y, V, true), REF.REML) < 1e-10);
  assert.ok(rel(refLik(Y, V, false), REF.ML) < 1e-10);
  assert.ok(rel(refPM(Y, V), REF.PM) < 1e-12);
  for (const m of Object.keys(REF)) assert.ok(rel(C.pool(Y, V, { method: m }).tau2, REF[m]) < 1e-9, m);
  const f = C.pool(Y, V, { method: 'REML' });
  assert.ok(rel(f.Q, REF_Q) < 1e-12);
  assert.ok(rel(f.I2, REF_I2_REML) < 1e-9);
  // I2 = tau2 / (tau2 + s2), s2 = (k - 1) sum w / ((sum w)^2 - sum w^2)
  const w = V.map((x) => 1 / x), s2 = 19 * sum(w) / (sum(w) ** 2 - sum(w.map((x) => x * x)));
  assert.ok(rel(f.I2, 100 * REF.REML / (REF.REML + s2)) < 1e-9);
  const q = H.qProfileCI(Y.map((e, i) => ({ est: e, v: V[i] })));
  assert.ok(rel(q.tau2Lo, REF_QP[0]) < 1e-9 && rel(q.tau2Hi, REF_QP[1]) < 1e-9);
});

for (const c of SCALES) {
  test(`M3: effects x ${c}, variances x ${c}^2: tau2/c^2, I2, Q, mu/c, se/c, PI and Q-profile CI unchanged`, () => {
    const y = Y.map((x) => x * c), v = V.map((x) => x * c * c);
    for (const m of ['DL', 'PM', 'REML', 'ML', 'HE', 'HS', 'SJ', 'EB']) {
      const a = C.pool(Y, V, { method: m, knha: true, pi: true }), b = C.pool(y, v, { method: m, knha: true, pi: true });
      assert.ok(rel(b.tau2 / c / c, REF[m === 'EB' ? 'PM' : m]) < 1e-9, `${m} tau2 ${b.tau2 / c / c}`);
      assert.ok(b.tau2 > 0, `${m}: heterogeneity must not collapse to 0`);
      for (const [name, x, x0] of [['I2', b.I2, a.I2], ['Q', b.Q, a.Q], ['mu', b.mu / c, a.mu], ['se', b.se / c, a.se],
        ['ciLo', b.ciLo / c, a.ciLo], ['piLo', b.piLo / c, a.piLo], ['piHi', b.piHi / c, a.piHi]])
        assert.ok(rel(x, x0) < 1e-9, `${m} ${name}: ${x} vs ${x0}`);
    }
    const q = H.qProfileCI(y.map((e, i) => ({ est: e, v: v[i] }))), q0 = H.qProfileCI(Y.map((e, i) => ({ est: e, v: V[i] })));
    assert.ok(rel(q.tau2Lo / c / c, REF_QP[0]) < 1e-9 && rel(q.tau2Hi / c / c, REF_QP[1]) < 1e-9);
    assert.ok(rel(q.I2Lo, q0.I2Lo) < 1e-9 && rel(q.I2Hi, q0.I2Hi) < 1e-9);
  });
}

test('register row 56: sampling variances of 1e9 and more are data, not "missing" (I2 is not forced to 0)', () => {
  // four studies, v = 1.6e9 .. 3.6e9. Reference: the same data divided by 1e4 (v = 16 .. 36).
  const y = [0.3, 5e4, -3e4, 9e4], se = [4e4, 6e4, 5e4, 4.5e4], v = se.map((s) => s * s);
  for (const m of ['DL', 'REML', 'PM']) {
    const big = C.pool(y, v, { method: m }), small = C.pool(y.map((x) => x / 1e4), v.map((x) => x / 1e8), { method: m });
    assert.ok(big.I2 > 20 && rel(big.I2, small.I2) < 1e-9, `${m} I2 ${big.I2}`);
    assert.ok(rel(big.tau2 / 1e8, small.tau2) < 1e-9);
  }
  // DL by hand on the small-unit copy: Q = 3.8597, C = 0.1271, tau2 = (Q - 3)/C = 6.7626 -> I2 = (Q - 3)/Q = 22.27%
  assert.ok(Math.abs(C.pool(y, v, { method: 'DL' }).I2 - 22.27) < 0.01);
});

test('M5: on homogeneous data every estimator returns exactly 0, never a negative variance, and the CI starts at 0', () => {
  // Q = 0.0306 on 4 df: every unconstrained moment estimate is negative (DL: (Q - 4)/C < 0, HE: s2_y - mean v < 0)
  const y = [0.30, 0.31, 0.29, 0.30, 0.32], v = [0.01, 0.04, 0.0225, 0.0144, 0.09];
  assert.ok(sum(y.map((x) => (x - sum(y) / 5) ** 2)) / 4 - sum(v) / 5 < 0);
  for (const m of ['DL', 'PM', 'REML', 'ML', 'HE', 'HS', 'EB']) {
    const f = C.pool(y, v, { method: m, pi: true });
    assert.equal(f.tau2, 0, m); assert.equal(f.I2, 0, m);
    assert.ok(Number.isFinite(f.piLo) && Number.isFinite(f.piHi));
  }
  assert.ok(C.pool(y, v, { method: 'SJ' }).tau2 >= 0);   // SJ is positive by construction
  const q = H.qProfileCI(y.map((e, i) => ({ est: e, v: v[i] })));
  assert.equal(q.tau2Lo, 0); assert.equal(q.I2Lo, 0);
  assert.equal(q.tau2Hi, 0);   // Q = 0.0114 is below the 2.5% point of chi2(4), 0.484: the whole interval is {0}
  // Q = 5.14 on 4 df (between the 2.5% and 97.5% points 0.484 and 11.14): estimate 0.0063 (DL), lower limit 0,
  // upper limit positive; under rescaling the estimate and the upper limit scale and the lower limit stays 0.
  const y2 = [0.10, 0.45, 0.2, 0.33, 0.6], q2 = H.qProfileCI(y2.map((e, i) => ({ est: e, v: v[i] })));
  assert.equal(q2.tau2Lo, 0); assert.ok(q2.tau2Hi > 0.05 && q2.tau2Hi < 1);
  for (const c of [30000, 1e-5]) {
    assert.equal(C.pool(y.map((x) => x * c), v.map((x) => x * c * c), { method: 'REML' }).tau2, 0);
    const qc = H.qProfileCI(y2.map((e, i) => ({ est: e * c, v: v[i] * c * c })));
    assert.equal(qc.tau2Lo, 0); assert.ok(rel(qc.tau2Hi / c / c, q2.tau2Hi) < 1e-9);
    for (const m of ['DL', 'REML', 'ML', 'PM'])
      assert.ok(rel(C.pool(y2.map((x) => x * c), v.map((x) => x * c * c), { method: m }).tau2 / c / c, C.pool(y2, v, { method: m }).tau2) < 1e-8, m);
  }
});

test('M4: REML refuses a negative, zero or missing variance and a missing effect; one study gives no heterogeneity numbers', () => {
  for (const bad of [-0.05, 0, NaN, Infinity]) assert.throws(() => C.tau2REML([0.1, 0.3, 0.5], [0.04, bad, 0.03]), RangeError);
  assert.throws(() => C.tau2REML([0.1, NaN, 0.5], [0.04, 0.05, 0.03]), RangeError);
  const one = C.pool([0.3], [0.01], { method: 'REML', pi: true });
  assert.equal(one.tau2, 0); assert.equal(one.I2, 0); assert.equal(one.piLo, undefined);
  assert.equal(H.qProfileCI([{ est: 0.3, v: 0.01 }]), null);
});
