// allmeta vs RoBMA 5.0.0 fault register, lane A. SHARED (neighbouring) fault in Pairwiseai/app.js metaRegression(),
// the single-covariate meta-regression behind the "Sample Size" meta-regression of the main analysis
// (results.metareg, bubble plot) and the covariate-adjusted analysis. TEST ONLY: this branch is left red on purpose,
// because the fix changes numbers the app shows for every data set (slope, SE, p, residual tau2, R2); see LANE_A.md.
//
// RoBMA 5.0.0 (F1): centring that does not belong to the model that is reported. Here:
//   1. The slope and intercept are weighted least squares at the INTERCEPT-ONLY tau2 (weights u = 1/(v + tau2_0)),
//      not at the residual tau2 of the meta-regression.
//   2. Q_E is the residual sum of squares under those random-effects weights, not under 1/v, so it is far too small;
//      the "residual tau2" max(0, (Q_E - (k - 2)) / c) is then 0 and R2 = 100% whenever tau2_0 > 0.
//   3. The slope's SE is 1 / sqrt(sum S (x - m)^2) with S = 1/(v + residual tau2) but m the mean of x under the OTHER
//      weights u (a sum of squares about a mean that is not its own weighted mean is too large); on the data below the
//      reported SE is 0.1065 against 0.1215.
// Data below: main reports slope 0.2904 (SE 0.1065), intercept 0.319, residual tau2 0, Q_E 6.54, R2 100%.
// Reference (numpy GLS on the uncentred design [1, x], written for this audit; R was not available), DL estimator,
// Knapp-Hartung scale floored at 1 (the function's own choice, max(1, RSS/(k-2)), t on k - 2 df):
//   tau2 0.069489, Q_E 31.0758 (weights 1/v), slope 0.310591 (SE 0.121483), intercept 0.210962, R2 59.85%.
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

const A = { y: [2.4988, 2.0391, 1.5289, 1.2281, 1.0838, 1.8012, 1.988, 2.1084, 2.4532, 2.0091, 1.5269, 1.4854],
  se: [0.1107, 0.331, 0.1674, 0.2329, 0.2247, 0.22, 0.1438, 0.1972, 0.3571, 0.1271, 0.2139, 0.1537],
  x: [6.447, 6.709, 5.493, 4.519, 4.2, 4.167, 5.975, 4.974, 4.557, 5.501, 3.883, 4.838] };
const REF = { tau2: 0.06948898804473781, intercept: 0.21096150063132718, slope: 0.3105910883144937, se_slope: 0.12148253605930585, QE: 31.075751541047786, R2: 59.85473431110191 };

test('Pairwiseai metaRegression (DL): residual heterogeneity is measured after the moderator, with weights 1/v', () => {
  const r = P.metaRegression(A.y, A.se.map((s) => s * s), A.x, 'x', 'DL');
  close(r.Q_E, REF.QE, 1e-8, 'Q_E');
  close(r.tau2_residual, REF.tau2, 1e-8, 'residual tau2');
  close(r.R2, REF.R2, 1e-6, 'R2 (%)');
});

test('Pairwiseai metaRegression (DL): slope, intercept and SE are those of the mixed-effects model at the residual tau2', () => {
  const r = P.metaRegression(A.y, A.se.map((s) => s * s), A.x, 'x', 'DL');
  close(r.slope, REF.slope, 1e-8, 'slope');
  close(r.intercept, REF.intercept, 1e-8, 'intercept (effect at x = 0)');
  close(r.se_slope, REF.se_slope, 1e-8, 'SE of the slope');
});
