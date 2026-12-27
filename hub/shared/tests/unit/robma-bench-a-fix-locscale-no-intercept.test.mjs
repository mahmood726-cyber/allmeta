// Ahmadmeta vs RoBMA 5.0.0 fault register, lane A. SHARED fault (F1 and F3) in shared/location-scale.js.
// RoBMA 5.0.0: `~ 0 + x` centres x before dropping the intercept, so it fits y = b (x - mean(x)) and reports b as if
// the model were y = b x; `~ 0 + group` does not give one parameter per level.
// allmeta: AlmLocationScale.fit(yi, vi, X, Z) standardises every non-constant column of the scale design Z,
// (z - mean) / sd, and moves the result back through the intercept column. When Z has NO intercept column
// (scale = ~ 0 + x, or one indicator column per level) nothing is moved back: the model fitted is
// log tau2_i = a (z_i - mean) / sd, but alpha = a / sd and tau2 = exp(z alpha) are returned as if it were
// log tau2_i = alpha z_i. No error, no warning. The header says Z "includes the intercept column" but nothing checks it.
// Reach: the meta-regression page always passes Z = [1, x], so no number on a page is affected today; the fault is in
// the shared API (also reached through shared/distributional-mr.js).
// Reference (numpy, written for this audit): ML profile log-likelihood
//   ll(alpha) = -1/2 [k log(2 pi) + sum log(v_i + tau2_i) + sum (y_i - x_i'b)^2 / (v_i + tau2_i)], b by GLS,
// maximised directly on the raw Z: one parameter (150001-point grid on [-12, 3] then golden section) for Z = [x];
// two parameters (repeated 21 x 21 grid refinement) for the two indicator columns.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const LS = createRequire(import.meta.url)('../../../../shared/location-scale.js');
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: page ${a}, reference ${b}`);

// 12 simulated studies, moderator near 5 (data A of fixtures/robma-bench-a-reference.py on the lane branch)
const A = { y: [2.4988, 2.0391, 1.5289, 1.2281, 1.0838, 1.8012, 1.988, 2.1084, 2.4532, 2.0091, 1.5269, 1.4854],
  se: [0.1107, 0.331, 0.1674, 0.2329, 0.2247, 0.22, 0.1438, 0.1972, 0.3571, 0.1271, 0.2139, 0.1537],
  x: [6.447, 6.709, 5.493, 4.519, 4.2, 4.167, 5.975, 4.974, 4.557, 5.501, 3.883, 4.838] };
const REF_A = { alpha: -0.562521132397612, logLik: -3.7378389220835126, beta: [0.05586094, 0.3420225] };
// what main returns instead: the maximum of the centred model log tau2 = a (x - mean) / sd, a / sd = -0.3566, logLik -12.004

test('F1 location-scale, scale = ~ 0 + x: the model fitted is log tau2 = alpha x (no hidden centring)', () => {
  const v = A.se.map((s) => s * s), X = A.x.map((t) => [1, t]), Z = A.x.map((t) => [t]);
  const f = LS.fit(A.y, v, X, Z);
  close(f.logLik, REF_A.logLik, 1e-6, 'maximised log-likelihood');
  close(f.alpha[0], REF_A.alpha, 1e-4, 'alpha');
  close(f.beta[0], REF_A.beta[0], 1e-4, 'location intercept'); close(f.beta[1], REF_A.beta[1], 1e-4, 'location slope');
  f.tau2.forEach((t, i) => close(t, Math.exp(f.alpha[0] * A.x[i]), 1e-9, 'tau2 of study ' + (i + 1) + ' = exp(alpha x)'));
  // the returned log-likelihood is the likelihood of the returned parameters
  let ll = 0, sw = 0, swx = 0, swy = 0, swxx = 0, swxy = 0;
  const w = v.map((vi, i) => 1 / (vi + f.tau2[i]));
  A.y.forEach((y, i) => { sw += w[i]; swx += w[i] * A.x[i]; swy += w[i] * y; swxx += w[i] * A.x[i] ** 2; swxy += w[i] * A.x[i] * y; });
  const b1 = (sw * swxy - swx * swy) / (sw * swxx - swx * swx), b0 = (swy - b1 * swx) / sw;
  A.y.forEach((y, i) => { ll += -0.5 * (Math.log(2 * Math.PI) + Math.log(v[i] + f.tau2[i]) + w[i] * (y - b0 - b1 * A.x[i]) ** 2); });
  close(f.logLik, ll, 1e-8, 'logLik agrees with the likelihood recomputed at the returned alpha');
});

// 16 simulated studies in two groups of 8 with different heterogeneity (numpy default_rng(77))
const G = { y: [0.4011, 0.4357, 0.4463, 0.5396, -0.0381, 0.3016, 0.5396, 0.0058, 0.1007, 0.3618, -0.1262, -0.0017, 0.3919, 1.1906, 1.278, -0.0745],
  se: [0.1743, 0.1461, 0.1093, 0.1201, 0.1182, 0.1268, 0.1762, 0.0909, 0.1248, 0.175, 0.171, 0.1525, 0.0957, 0.1232, 0.1845, 0.1974],
  g: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1] };
const REF_G = { alpha_cell: [-3.3683618679639022, -1.4062800467016119], logLik: -5.375642139756567, mu: 0.32506546294048827 };

test('F3 location-scale, scale = ~ 0 + group: one log tau2 per level, the same fit as intercept + dummy coding', () => {
  const v = G.se.map((s) => s * s), X = G.y.map(() => [1]);
  const cell = LS.fit(G.y, v, X, G.g.map((g) => [g === 0 ? 1 : 0, g === 1 ? 1 : 0]));
  const treat = LS.fit(G.y, v, X, G.g.map((g) => [1, g]));
  close(treat.logLik, REF_G.logLik, 1e-6, 'intercept + dummy coding: log-likelihood');
  close(treat.alpha[0], REF_G.alpha_cell[0], 1e-3, 'intercept + dummy coding: level 0'); close(treat.alpha[0] + treat.alpha[1], REF_G.alpha_cell[1], 1e-3, 'intercept + dummy coding: level 1');
  close(cell.logLik, REF_G.logLik, 1e-6, 'one column per level: log-likelihood');
  close(cell.alpha[0], REF_G.alpha_cell[0], 1e-3, 'one column per level: level 0'); close(cell.alpha[1], REF_G.alpha_cell[1], 1e-3, 'one column per level: level 1');
  close(cell.beta[0], REF_G.mu, 1e-4, 'pooled mean');
});

test('control: with an intercept column in Z the fit is unchanged by this fix (values of unmodified main)', () => {
  const v = A.se.map((s) => s * s), X = A.x.map((t) => [1, t]);
  const f = LS.fit(A.y, v, X, A.x.map((t) => [1, t]));
  close(f.alpha[0], -0.8036724159036677, 1e-6, 'alpha0'); close(f.alpha[1], -0.40764908414705564, 1e-6, 'alpha1');
  close(f.beta[0], 0.0920533153387384, 1e-6, 'beta0'); close(f.beta[1], 0.3347221464641984, 1e-6, 'beta1'); close(f.logLik, -3.7241485862341315, 1e-8, 'logLik');
});

test('a constant column that is not 1 is a coefficient of its own, not the intercept', () => {
  const v = A.se.map((s) => s * s), X = A.x.map((t) => [1, t]);
  const f = LS.fit(A.y, v, X, A.x.map((t) => [2, t]));
  const g = LS.fit(A.y, v, X, A.x.map((t) => [1, t]));
  close(f.logLik, g.logLik, 1e-6, 'same model as intercept + x'); close(f.alpha[0], g.alpha[0] / 2, 1e-4, 'alpha of the column of 2s'); close(f.alpha[1], g.alpha[1], 1e-4, 'slope');
  assert.throws(() => LS.fit(A.y, v, X, A.x.map((t) => [0, t])), /0 in every study/);
  assert.throws(() => LS.fit(A.y, v, X, A.x.map(() => [1, 2])), /collinear/);
});

test('two intercept columns in the scale design are refused', () => {
  const v = A.se.map((s) => s * s), X = A.x.map((t) => [1, t]);
  assert.throws(() => LS.fit(A.y, v, X, A.x.map(() => [1, 1])), /collinear/);
});
