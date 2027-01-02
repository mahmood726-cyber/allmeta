// Related-package fault register, lane "sel": step-function selection models.
// Register rows (related_packages_register.csv): weightr 190 (unsorted cut-points, weights not reordered),
// 192 (Q-test p-value with k instead of k-1 df), 194 (a single step equal to 1 crashes); selectMeta 201 (alpha
// ignored), 202 (search limited to -10..10 in outcome units), 203 (3 studies crash).
// These tests pin what the allmeta engines do on the same inputs. Expected values are derived here from the
// model's formulas (an independent log-likelihood written below, score equations, closed-form chi-square tails);
// no engine output is copied as truth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const Shared = require('../../../../shared/selmodel.js');
const Panel = require('../../../../pubbias-tests/selmodel-panel.js');
const Fixed = require('../../../../pubbias-tests/fixed-weights.js');
const SingleArm = require('../../../../proportion-ma/single-arm.js');

// BCG log risk ratios (metadat dat.bcg, 4 decimals), sign reversed so that benefit is positive.
const Y = [0.8893, 1.5854, 1.3481, 1.4416, 0.2175, 0.7861, 1.6209, -0.0120, 0.4694, 1.3713, 0.3394, -0.4459, 0.0173];
const V = [0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0730, 0.0124, 0.5325, 0.0714];

// Independent log-likelihood of the one-sided step model (Vevea & Hedges 1995), written from the formula:
// p_i = 1 - Phi(y_i / s_i); interval j is (steps[j-1], steps[j]]; weight delta[j];
// l = sum_i [ log delta_j(i) + log phi(y_i; mu, v_i + tau2) - log sum_j delta_j P(p in interval j) ].
// The normal distribution used by this likelihood is written here, not taken from the page (second review, reviewer D:
// with Panel.pnorm and Panel.qnorm a fault in those would have cancelled out).
//   upper tail, 0 <= z < 3:  1/2 - phi(z) (z + z^3/3 + z^5/(3*5) + z^7/(3*5*7) + ...)
//   upper tail, z >= 3:      phi(z) / (z + 1/(z + 2/(z + 3/(z + ...))))   (continued fraction for Mills' ratio)
//   upper-tail quantile:     bisection on that function
const phiDens = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
function PhiUp(z) {
  if (z < 0) return 1 - PhiUp(-z);
  if (z < 3) { let term = z, sum = z; for (let n = 1; n < 200; n++) { term *= z * z / (2 * n + 1); sum += term; if (term < 1e-18 * sum) break; } return 0.5 - phiDens(z) * sum; }
  let cf = z; for (let n = 60; n >= 1; n--) cf = z + n / cf;
  return phiDens(z) / cf;
}
function qnormUp(p) { // z with PhiUp(z) = p, 0 < p < 1
  let lo = -40, hi = 40;
  for (let i = 0; i < 200; i++) { const mid = 0.5 * (lo + hi); if (PhiUp(mid) > p) lo = mid; else hi = mid; }
  return 0.5 * (lo + hi);
}

test('the test\'s own normal tail and quantile agree with tabulated values', () => {
  // standard values: P(Z > 0) = .5, P(Z > 1) = .158655253931457, P(Z > 1.959963984540054) = .025,
  // P(Z > 3) = .001349898031630, P(Z > 5) = 2.866515718791940e-7; z(.025) = 1.959963984540054, z(.5) = 0, z(.975) = -z(.025)
  const close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(b), 1e-3), a + ' against ' + b);
  close(PhiUp(0), 0.5); close(PhiUp(1), 0.158655253931457); close(PhiUp(1.959963984540054), 0.025);
  close(PhiUp(3), 0.00134989803163009); close(PhiUp(5), 2.86651571879194e-7); close(PhiUp(-1), 1 - 0.158655253931457);
  close(qnormUp(0.025), 1.959963984540054); close(qnormUp(0.975), -1.959963984540054); assert.ok(Math.abs(qnormUp(0.5)) < 1e-12);
  // the tail is continuous where the two formulas meet
  assert.ok(Math.abs(PhiUp(3 - 1e-9) - PhiUp(3)) < 1e-11);
});

function stepLogLik(y, v, steps, delta, mu, tau2) {
  let ll = 0;
  for (let i = 0; i < y.length; i++) {
    const s = Math.sqrt(v[i]), eta = Math.sqrt(v[i] + tau2), p = PhiUp(y[i] / s);
    let j = 0; while (j < steps.length - 1 && p > steps[j]) j++;
    let A = 0, prev = 0; // P(p <= a) = P(Y >= s * z_a) for each cut a
    for (let m = 0; m < steps.length; m++) {
      const cum = steps[m] >= 1 ? 1 : PhiUp((s * qnormUp(steps[m]) - mu) / eta);
      A += delta[m] * (cum - prev); prev = cum;
    }
    const r = (y[i] - mu) / eta;
    ll += Math.log(delta[j]) - 0.5 * Math.log(2 * Math.PI) - Math.log(eta) - 0.5 * r * r - Math.log(A);
  }
  return ll;
}

test('row 190: cut-points given out of order give the same fit, with each weight on its own interval', () => {
  const a = Panel.fit(Y, V, { type: 'stepfun', steps: [0.025, 0.5] });
  const b = Panel.fit(Y, V, { type: 'stepfun', steps: [0.5, 0.025] });
  assert.deepEqual(b.steps, [0.025, 0.5, 1]);
  for (const q of ['mu', 'tau2', 'll']) assert.ok(Math.abs(a[q] - b[q]) < 1e-9, q);
  b.delta.forEach((d, j) => assert.ok(Math.abs(d.estimate - a.delta[j].estimate) < 1e-7));
  // z = y / sqrt(v): 1.56 3.59 2.09 10.19 0.96 9.46 3.43 -0.19 1.98 5.08 3.05 -0.61 0.06, so 8 studies have
  // z > 1.96 (p <= .025), 3 have 0 < z < 1.96 and 2 have z < 0 (p > .5)
  assert.deepEqual(b.intervals, [8, 3, 2]);
  // the reported maximum is the value of the independent likelihood at the reported estimates, with the weights
  // in sorted-interval order; with the two free weights exchanged (the weightr fault) the likelihood is lower
  const d = b.delta.map((x) => x.estimate);
  assert.ok(Math.abs(stepLogLik(Y, V, b.steps, d, b.mu, b.tau2) - b.ll) < 1e-8);
  assert.ok(stepLogLik(Y, V, b.steps, [d[0], d[2], d[1]], b.mu, b.tau2) < b.ll - 1e-3);
  // and it is a maximum: no nearby point in mu or tau2 is higher
  for (const h of [-1e-3, 1e-3]) {
    assert.ok(stepLogLik(Y, V, b.steps, d, b.mu + h, b.tau2) <= b.ll + 1e-10);
    assert.ok(stepLogLik(Y, V, b.steps, d, b.mu, b.tau2 + h) <= b.ll + 1e-10);
  }
  // the legacy shared engine sorts as well
  const s1 = Shared.fit(Y, V, { steps: [0.025, 0.5] }), s2 = Shared.fit(Y, V, { steps: [0.5, 0.025] });
  assert.ok(Math.abs(s1.mu - s2.mu) < 1e-9 && Math.abs(s1.delta[1] - s2.delta[1]) < 1e-9 && Math.abs(s1.delta[2] - s2.delta[2]) < 1e-9);
});

test('row 190: fixed weights with cut-points out of order are refused, not silently re-paired', () => {
  assert.throws(() => Fixed.fit(Y, V, { steps: [0.5, 0.025, 1], delta: [0.7, 1, 0.4] }), /increasing order/);
  assert.throws(() => Fixed.fit(Y, V, { steps: [0.025, 0.5, 1], delta: [1, 0.7] }), /3 p-value intervals.*2 weights/);
  // in order, the estimate maximises the independent likelihood for exactly these weights
  const r = Fixed.fit(Y, V, { steps: [0.025, 0.5, 1], delta: [1, 0.7, 0.4] });
  assert.ok(Math.abs(stepLogLik(Y, V, r.steps, r.delta, r.mu, r.tau2) - r.logLik) < 1e-9);
  for (const h of [-1e-4, 1e-4]) {
    assert.ok(stepLogLik(Y, V, r.steps, r.delta, r.mu + h, r.tau2) < r.logLik);
    assert.ok(stepLogLik(Y, V, r.steps, r.delta, r.mu, r.tau2 + h) < r.logLik);
  }
});

test('row 194: a single step equal to 1 is the model without selection (fixed weights) or a plain refusal (estimated weights)', () => {
  const r = Fixed.fit(Y, V, { steps: [1], delta: [1] });
  // ML random effects: sum w (y - mu) = 0 and sum w^2 ((y - mu)^2 - (v + tau2)) = 0, w = 1 / (v + tau2)
  let s1 = 0, s2 = 0, sw = 0;
  for (let i = 0; i < Y.length; i++) { const w = 1 / (V[i] + r.tau2); sw += w; s1 += w * (Y[i] - r.mu); s2 += w * w * ((Y[i] - r.mu) ** 2 - (V[i] + r.tau2)); }
  assert.ok(Math.abs(s1) / sw < 1e-10 && Math.abs(s2) / (sw * sw) < 1e-10, `score ${s1} ${s2}`);
  assert.ok(Math.abs(r.se - Math.sqrt(1 / sw)) / r.se < 0.2); // same order as the usual SE (it allows for tau2 being estimated)
  // any single weight gives the same fit: only ratios of weights matter
  const q = Fixed.fit(Y, V, { steps: [1], delta: [0.3] });
  assert.ok(Math.abs(q.mu - r.mu) < 1e-12 && Math.abs(q.tau2 - r.tau2) < 1e-12);
  assert.throws(() => Panel.fit(Y, V, { type: 'stepfun', steps: [1] }), /at least one cut-point below 1/);
  assert.throws(() => Panel.fit(Y, V, { type: 'stepfun', steps: [] }), /at least one cut-point/);
});

test('row 203: three studies give a fit or a worded refusal, never a crash', () => {
  const y = Y.slice(0, 3), v = V.slice(0, 3);
  const r = Panel.fit(y, v, { type: 'stepfun', steps: [0.025] });
  assert.ok(Number.isFinite(r.mu) && r.k === 3);
  assert.throws(() => Panel.fit(y, v, { type: 'stepfun', steps: [0.025, 0.5] }), /too small to fit the selection model \(needs at least 4/);
  const ctx = vm.createContext({ console, Math, Number, Array, Object, JSON, Error }); ctx.globalThis = ctx;
  for (const f of ['shared/ma-core.js', 'shared/copas-core.js', 'shared/andrews-kasy.js', 'shared/trimfill.js', 'limit-ma/plus-opt.js', 'limit-ma/plus-selmodel.js', 'limit-ma/plus.js'])
    vm.runInContext(read(f), ctx, { filename: f });
  const ak = ctx.AlmAndrewsKasy.fit(y, v.map(Math.sqrt), {});
  assert.equal(ak.refused, true); assert.match(ak.reason, /at least 4 studies are needed and 3 were given/);
  const lim = ctx.AlmLimitPlus.compute({ te: y, se: v.map(Math.sqrt) }, null);
  assert.ok(['ok', 'refused'].includes(lim.selection.status));
  assert.equal(ctx.AlmLimitPlus.compute({ te: [0.9, 0.1, 0.5], se: [0.2, 0.2, 0.2] }, null).selection.status, 'ok');
});

test('rows 201, 202: the p-value threshold is used as given, and nothing is searched in fixed outcome units', () => {
  // 201: moving the cut-point moves studies between intervals and changes the fit
  const a = Fixed.fit(Y, V, { steps: [0.025, 1], delta: [1, 0.5] }), b = Fixed.fit(Y, V, { steps: [0.20, 1], delta: [1, 0.5] });
  const p = Y.map((y, i) => PhiUp(y / Math.sqrt(V[i])));
  assert.deepEqual(a.counts, [p.filter((x) => x <= 0.025).length, p.filter((x) => x > 0.025).length]);
  assert.deepEqual(b.counts, [p.filter((x) => x <= 0.20).length, p.filter((x) => x > 0.20).length]);
  assert.notDeepEqual(a.counts, b.counts);
  assert.ok(Math.abs(a.mu - b.mu) > 1e-3);
  // 202: effects in units 1000 times larger (true means near 700, far outside -10..10) and 10000 times smaller
  for (const c of [1e3, 1e-4]) {
    const yc = Y.map((y) => y * c), vc = V.map((v) => v * c * c);
    const f = Fixed.fit(yc, vc, { steps: [0.025, 0.5, 1], delta: [1, 0.7, 0.4] }), f1 = Fixed.fit(Y, V, { steps: [0.025, 0.5, 1], delta: [1, 0.7, 0.4] });
    assert.ok(Math.abs(f.mu / c - f1.mu) < 1e-9 * Math.abs(f1.mu), `fixed mu x${c}`);
    assert.ok(Math.abs(f.se / c - f1.se) < 1e-7 * f1.se, `fixed se x${c}`);
    assert.ok(Math.abs(f.tau2 / (c * c) - f1.tau2) < 1e-8 * f1.tau2, `fixed tau2 x${c}`);
    assert.ok(Math.abs(f.p - f1.p) < 1e-9, `fixed p x${c}`);
    const g = Panel.fit(yc, vc, { type: 'stepfun', steps: [0.025] }), g1 = Panel.fit(Y, V, { type: 'stepfun', steps: [0.025] });
    assert.ok(Math.abs(g.mu / c - g1.mu) < 1e-6 * Math.abs(g1.mu), `panel mu x${c}`);
    assert.ok(Math.abs(g.se / c - g1.se) < 1e-5 * g1.se, `panel se x${c}`);
    assert.ok(Math.abs(g.delta[1].estimate - g1.delta[1].estimate) < 1e-6, `panel delta x${c}`);
    assert.ok(Math.abs(g.LRTp - g1.LRTp) < 1e-7, `panel LRT p x${c}`);
    // the log-likelihood moves by exactly -k log(c)
    assert.ok(Math.abs(g.ll - (g1.ll - Y.length * Math.log(c))) < 1e-6, `panel logLik x${c}`);
  }
});

test('row 192: Q-test p-values use k - 1 degrees of freedom', () => {
  // three means 1.0, 1.5, 2.0 with SE 0.2 each: Q = (0.25 + 0 + 0.25) / 0.04 = 12.5; with k - 1 = 2 df the upper
  // tail is exp(-Q/2) = 0.0019305 exactly; with k = 3 df it would be 0.0058
  const r = SingleArm.fit([{ mean: 1.0, sd: 1, n: 25 }, { mean: 1.5, sd: 1, n: 25 }, { mean: 2.0, sd: 1, n: 25 }], { sm: 'MRAW', method: 'DL' });
  assert.ok(Math.abs(r.Q - 12.5) < 1e-12); assert.equal(r.dfQ, 2);
  assert.ok(Math.abs(r.pQ - Math.exp(-6.25)) < 1e-12);
  // the heterogeneity page computes its Q p-value from the same df it prints
  const het = read('heterogeneity/index.html');
  assert.match(het, /const df = k - 1/);
  assert.match(het, /const pQ = df > 0 \? chiSqSF\(Q0, df\) : NaN/);
  // limit-ma: residual heterogeneity of the limit model has k - 2 df
  assert.match(read('limit-ma/plus.js'), /Qresid=.*df:k-2,p:chisqSF\(limit\.Q_resid,k-2\)/);
});
