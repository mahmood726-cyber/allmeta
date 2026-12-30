// Ahmadmeta vs RoBMA 5.0.0 fault register, lane A. SHARED (neighbouring) fault in Pairwiseai/app.js metaRegression(),
// the single-covariate meta-regression behind the "Sample Size" meta-regression of the main analysis
// (results.metareg, bubble plot) and the covariate-adjusted analysis. Fixed 26 Dec 2026 (the numbers below change for
// every data set). The reference was confirmed in R 4.5 with metafor 4.8-0, which also gives the per-estimator values
// in fixtures/pairwise-metareg-metafor.json (rma(yi, sei, mods = ~ x, method = ...), SE scaled by max(1, Knapp-Hartung)).
//
// RoBMA 5.0.0 (F1): centring that does not belong to the model that is reported. Here:
//   1. The slope and intercept are weighted least squares at the INTERCEPT-ONLY tau2 (weights u = 1/(v + tau2_0)),
//      not at the residual tau2 of the meta-regression.
//   2. Q_E is the residual sum of squares under those random-effects weights, not under 1/v, so it is far too small;
//      the "residual tau2" max(0, (Q_E - (k - 2)) / c) is then 0 and R2 = 100% whenever tau2_0 > 0.
//   3. The slope's SE is 1 / sqrt(sum S (x - m)^2) with S = 1/(v + residual tau2) but m the mean of x under the OTHER
//      weights u (a sum of squares about a mean that is not its own weighted mean is too large); on the data below the
//      reported SE is 0.1065 against 0.1215.
// Data below: before the fix the function reported slope 0.2904 (SE 0.1065), intercept 0.319, residual tau2 0, Q_E 6.54, R2 100%.
// Reference (numpy GLS on the uncentred design [1, x]), DL estimator,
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

const B = { y: [.1, -.4, .8, .3, .9, -.2, .5, 1.3, .05, .6, -.5, .7], se: A.se, x: [1200, 340, 560, 90, 4100, 770, 230, 150, 980, 60, 410, 2000] };
const R = JSON.parse(readFileSync(new URL('../fixtures/pairwise-metareg-metafor.json', import.meta.url), 'utf8'));
for (const [name, d] of [['A', A], ['B', B]]) for (const m of Object.keys(R[name])) {
  test(`Pairwiseai metaRegression: data ${name}, ${m} equals metafor`, () => {
    const r = P.metaRegression(d.y, d.se.map((s) => s * s), d.x, 'x', m), ref = R[name][m];
    const tol = m === 'EB' ? 2e-5 : 1e-7;   // metafor's EB scoring stops short of the root its PM reaches
    assert.equal(r.tau2_method, m);
    close(r.tau2_residual, ref.tau2, tol, 'residual tau2');
    close(r.intercept, ref.b0, tol, 'intercept');
    assert.ok(Math.abs(r.slope / ref.b1 - 1) < tol, `slope: page ${r.slope}, metafor ${ref.b1}`);
    assert.ok(Math.abs(r.se_slope / ref.se - 1) < tol, `SE: page ${r.se_slope}, metafor ${ref.se}`);
    close(r.Q_E, ref.QE, tol, 'Q_E');
    close(r.I2_residual, ref.I2, tol * 10, 'residual I2');
    close(r.R2, ref.R2, 1e-4, 'R2');
  });
}

test('Pairwiseai metaRegression: a covariate that never varies is refused, not divided by zero', () => {
  const r = P.metaRegression(A.y, A.se.map((s) => s * s), A.x.map(() => 5), 'x', 'REML');
  assert.equal(r.available, false);
});

// metafor 4.8-0 (control = list(threshold = 1e-9, ...)): variances far below the spread of the outcomes. The search for tau2 stopped at
// 1e10 times the largest variance, so ML, REML, EB, PM and PMM gave 0.
const TINY = { REML: 3999.99999999, ML: 2399.99999999, DL: 3999.99999999, HE: 3999.99999999, HS: 2399.99999999, HSk: 3999.99999999, SJ: 3999.99999999, PM: 3999.99999999, PMM: 5071.90720879, EB: 3999.99999999 };
test('Pairwiseai metaRegression: tau2 is found when the variances are tiny beside the spread of the outcomes', () => {
  for (const [m, tau2] of Object.entries(TINY)) {
    const r = P.metaRegression([0, 100, 0, 100, 0], Array(5).fill(1e-8), [0, 1, 2, 3, 4], 'x', m);
    assert.ok(Math.abs(r.tau2_residual / tau2 - 1) < 1e-8, `${m}: page ${r.tau2_residual}, R ${tau2}`);
    close(r.intercept, 40, 1e-8, 'intercept');
  }
});

test('Pairwiseai metaRegression: GENQ has no version for a covariate, so REML is used and named', () => {
  const v = A.se.map((s) => s * s), a = P.metaRegression(A.y, v, A.x, 'x', 'GENQ'), b = P.metaRegression(A.y, v, A.x, 'x', 'REML');
  assert.equal(a.tau2_residual, b.tau2_residual); assert.equal(a.tau2_method, 'REML'); assert.match(a.tau2_note, /REML.*GENQ/);
});
