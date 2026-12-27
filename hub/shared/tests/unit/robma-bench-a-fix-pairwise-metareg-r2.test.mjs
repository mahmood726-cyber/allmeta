// Ahmadmeta vs RoBMA 5.0.0 fault register, lane A. SHARED fault (F1) in Pairwiseai/app.js metaRegressionR2().
// RoBMA 5.0.0: with `~ 0 + x` the moderator is centred and the intercept dropped, so y = b (x - mean(x)) is fitted.
// allmeta: metaRegressionR2(yi, vi, moderator) centres the moderator at its UNWEIGHTED mean and then takes
//   beta1 = sum w (x - xbar) y / sum w (x - xbar)^2
// with y not centred: that is the weighted regression of y on (x - xbar) THROUGH THE ORIGIN, the same model RoBMA fits.
// It is the least-squares slope only when sum w (x - xbar) = 0, i.e. when all weights are equal. The intercept, the
// residual Q, tau2_with and R2 all follow from that slope; tau2_with also divides by the intercept-only DL constant.
// On the data below main returns slope 1.044 (true 0.31), intercept -3.43 (0.21), tau2_with 0.498 > tau2_without
// 0.173 and R2 = 0 (59.9%).  Reach: the function is exported as window.metaRegressionR2 (console / scripted use); no
// button of TruthCert-PairwisePro-v1.0-fast.html calls it.
// Reference (numpy GLS on the uncentred design [1, x], written for this audit; R was not available):
//   DL meta-regression: tau2 = (y'Py - (k - 2)) / tr(P), P = W - W X (X'WX)^-1 X'W at W = diag(1/v);
//   coefficients (X'WX)^-1 X'Wy at W = diag(1/(v + tau2)); intercept-only DL tau2 for the denominator of R2.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
function pairwise() {
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : (typeof k === 'symbol' ? undefined : sink)), apply: () => sink, construct: () => sink });
  const c = { console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
    addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    navigator: { userAgent: 'node', hardwareConcurrency: 1 }, location: { href: 'http://localhost/', search: '', hash: '' }, document: sink, Plotly: sink, performance: { now: () => 0 }, URL,
    Blob: function () {}, Worker: function () {}, alert() {}, matchMedia: () => ({ matches: false }) };
  c.window = c; c.self = c; c.globalThis = c;
  vm.createContext(c);
  for (const f of ['shared/upper-tail.js', 'shared/ma-core.js', 'Pairwiseai/app.js']) vm.runInContext(read(f), c, { filename: f });
  return c;
}
const P = pairwise();
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: page ${a}, reference ${b}`);

// 12 simulated studies: y = 0.2 + 0.3 x + heterogeneity + sampling error, x near 5, unequal SEs
const A = { y: [2.4988, 2.0391, 1.5289, 1.2281, 1.0838, 1.8012, 1.988, 2.1084, 2.4532, 2.0091, 1.5269, 1.4854],
  se: [0.1107, 0.331, 0.1674, 0.2329, 0.2247, 0.22, 0.1438, 0.1972, 0.3571, 0.1271, 0.2139, 0.1537],
  x: [6.447, 6.709, 5.493, 4.519, 4.2, 4.167, 5.975, 4.974, 4.557, 5.501, 3.883, 4.838] };
const REF = { tau2_without: 0.17309385515900147, tau2_with: 0.06948898804476195, intercept: 0.210961500631345, slope: 0.3105910883144874 };
REF.R2 = 1 - REF.tau2_with / REF.tau2_without;   // 0.5985

test('F1 Pairwiseai metaRegressionR2: slope, intercept, residual tau2 and R2 of the DL meta-regression with an intercept', () => {
  const r = P.metaRegressionR2(A.y, A.se.map((s) => s * s), A.x);
  close(r.tau2_without, REF.tau2_without, 1e-9, 'tau2 without the moderator');
  close(r.regression.slope, REF.slope, 1e-8, 'slope');
  close(r.regression.intercept, REF.intercept, 1e-8, 'intercept (effect at x = 0)');
  close(r.tau2_with, REF.tau2_with, 1e-8, 'residual tau2');
  close(r.R2, REF.R2, 1e-8, 'R2');
});

test('F1 Pairwiseai metaRegressionR2: adding a constant to the moderator moves only the intercept', () => {
  const v = A.se.map((s) => s * s), r = P.metaRegressionR2(A.y, v, A.x), s = P.metaRegressionR2(A.y, v, A.x.map((x) => x + 2000));
  close(s.regression.slope, REF.slope, 1e-7, 'slope after the shift');
  close(s.tau2_with, REF.tau2_with, 1e-7, 'residual tau2 after the shift');
  close(s.regression.intercept, REF.intercept - 2000 * REF.slope, 1e-6, 'intercept after the shift');
  close(r.R2, s.R2, 1e-7, 'R2 unchanged');
});

test('F1 Pairwiseai metaRegressionR2: when the moderator carries no trend, the slope is near 0 and R2 is 0 (no spurious slope from a non-zero mean effect)', () => {
  // effects all equal to 5 except noise-free alternation that is unrelated to x; x symmetric about its weighted mean
  const y = [5.1, 4.9, 5.1, 4.9, 5.1, 4.9], v = [0.01, 0.01, 0.04, 0.04, 0.09, 0.09], x = [1, 1, 2, 2, 3, 3];
  const r = P.metaRegressionR2(y, v, x);
  assert.ok(Math.abs(r.regression.slope) < 1e-9, 'slope ' + r.regression.slope);
  close(r.regression.intercept, 5, 1e-9, 'intercept');
  assert.equal(r.R2, 0);
});
