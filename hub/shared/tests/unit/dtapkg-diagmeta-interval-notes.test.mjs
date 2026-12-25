// DTA package register (24 Dec 2026), lane B: diagmeta rows D6, D8a, D8b, D8d on the panel "Several cutoffs per study"
// (dta-sroc/cutoffs.js, cutoffs-panel.js). The page copies these four behaviours of diagmeta 0.5-1 on purpose, so the
// numbers stay; the panel has to SAY what they are, and give a real interval for the AUC beside R's band areas.
//   D6   within-study term = (number of studies) / (sum of the weights of all study-cutoff rows)   [R/diagmeta.R l.370]
//   D8a  intervals of sensitivity, specificity and the curve contain no between-study variance
//   D8b  the AUC "interval" is the area under the pointwise lower and upper band
//   D8d  the increment is added to every count of every row, zero cell or not
// Expected values are computed here from the counts and from the fitted coefficients.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-sroc/cutoffs.js');
require('../../../../dta-sroc/cutoffs-panel.js');
const rowsOf = (id) => C.EXAMPLES[id].rows.map((r) => ({ study: r[0], cutoff: r[1], TP: r[2], FP: r[3], FN: r[4], TN: r[5] }));
const Z = 1.959963984540054;
const A = C.analyse(rowsOf('schneider.log'), { logCutoff: true });   // diagmeta's own example, default settings

test('D6: the within-study term is k / sum of row weights (as R); the value with the number of rows in its place is given beside it', () => {
  const rows = rowsOf('schneider.log'), k = new Set(rows.map((r) => r.study)).size, nr = rows.length;
  assert.equal(k, 29); assert.equal(nr, 150);
  // inverse-variance weight of a logit proportion with 0.5 added: (neg + .5)(pos + .5) / (n + 1)
  let s0 = 0, s1 = 0; for (const r of rows) { s0 += (r.TN + 0.5) * (r.FP + 0.5) / (r.TN + r.FP + 1); s1 += (r.TP + 0.5) * (r.FN + 0.5) / (r.TP + r.FN + 1); }
  assert.ok(Math.abs(A.fit.varNondiseased - k / s0) < 1e-14 && Math.abs(A.fit.varDiseased - k / s1) < 1e-14, 'as R');
  assert.ok(Math.abs(k / s0 - 0.017538) < 1e-6 && Math.abs(nr / s0 - 0.090715) < 1e-6, `k/sum ${k / s0}, rows/sum ${nr / s0}`);
  // new: the page also carries rows / sum of weights (the reciprocal of the mean weight of a row), 150/29 = 5.17 times larger
  assert.ok(Math.abs(A.fit.varNondiseasedByRows - nr / s0) < 1e-14, 'varNondiseasedByRows ' + A.fit.varNondiseasedByRows);
  assert.ok(Math.abs(A.fit.varDiseasedByRows - nr / s1) < 1e-14, 'varDiseasedByRows ' + A.fit.varDiseasedByRows);
});

test('D6, D8a: what the interval of sensitivity at the optimal cutoff is made of, and the same interval under the two other readings', () => {
  const r = A.regr, x = A.optcut.internal, y = r.alpha1 + r.beta1 * x, vLine = r.varAlpha1 + x * x * r.varBeta1 + 2 * x * r.covAlpha1Beta1;
  const lim = (v) => [1 / (1 + Math.exp(y + Z * Math.sqrt(v))), 1 / (1 + Math.exp(y - Z * Math.sqrt(v)))];
  const shown = lim(vLine + A.fit.varDiseased);
  assert.ok(Math.abs(A.atOptcut.lowerSens - shown[0]) < 1e-12 && Math.abs(A.atOptcut.upperSens - shown[1]) < 1e-12, 'the displayed interval is line + k/sum(w)');
  assert.ok(Math.abs(shown[0] - 0.4853) < 5e-4 && Math.abs(shown[1] - 0.6766) < 5e-4);
  // the parts, for the note
  const P = A.intervalParts;
  assert.ok(P, 'summarise() gives intervalParts');
  assert.ok(Math.abs(P.sens.varLine - vLine) < 1e-14 && Math.abs(P.sens.varWithin - A.fit.varDiseased) < 1e-16);
  // between-study variance of a study's own line at this cutoff (model CICS: intercept and slope effects shared by both groups)
  const S = A.fit.Sigma, vb = S[0][0] + 2 * x * S[0][1] + x * x * S[1][1];
  assert.ok(Math.abs(P.sens.varBetween - vb) < 1e-12 && Math.abs(P.spec.varBetween - vb) < 1e-12, 'between-study variance at the cutoff');
  assert.ok(vb > 20 * vLine, 'in this example the between-study variance is far larger than the variance of the mean line');
  const byRows = lim(vLine + A.fit.varDiseasedByRows), pred = lim(vLine + vb);
  assert.ok(Math.abs(P.sens.byRows[0] - byRows[0]) < 1e-12 && Math.abs(P.sens.byRows[1] - byRows[1]) < 1e-12);
  assert.ok(Math.abs(P.sens.newStudy[0] - pred[0]) < 1e-12 && Math.abs(P.sens.newStudy[1] - pred[1]) < 1e-12);
  assert.ok(Math.abs(byRows[0] - 0.4347) < 5e-4 && Math.abs(byRows[1] - 0.7195) < 5e-4 && Math.abs(pred[0] - 0.202) < 2e-3 && Math.abs(pred[1] - 0.886) < 2e-3);
});

test('D8b: the two numbers R prints beside the AUC are areas under the bands; a delta-method interval for the AUC is given beside the exact area', () => {
  // (1) R's numbers, kept: area under the pointwise lower / upper sensitivity band, by R's trapezoidal rule (not checked again here)
  assert.ok(Math.abs(A.auc.AUCSensLower - 0.6667) < 5e-4 && Math.abs(A.auc.AUCSensUpper - 0.7938) < 5e-4);
  // (2) interval for the AUC itself: gradient of the exact area in the four coefficients (central differences), logit scale
  const r = A.regr, nm = ['alpha0', 'alpha1', 'beta0', 'beta1'], v0 = nm.map((n) => r[n]);
  const f = (v) => C.aucExact({ alpha0: v[0], alpha1: v[1], beta0: v[2], beta1: v[3] }, 'logistic'), a = f(v0);
  const g = v0.map((x, i) => { const h = 1e-5 * Math.max(1, Math.abs(x)), p = v0.slice(), m = v0.slice(); p[i] += h; m[i] -= h; return (f(p) - f(m)) / (2 * h); });
  let va = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) va += g[i] * A.covCommon[i][j] * g[j];
  const sl = Math.sqrt(va) / (a * (1 - a)), lg = Math.log(a / (1 - a)), lo = 1 / (1 + Math.exp(-(lg - Z * sl))), up = 1 / (1 + Math.exp(-(lg + Z * sl)));
  assert.ok(A.aucExactCI, 'summarise() gives aucExactCI');
  assert.ok(Math.abs(A.aucExactCI.se - Math.sqrt(va)) < 1e-6 && Math.abs(A.aucExactCI.lower - lo) < 1e-6 && Math.abs(A.aucExactCI.upper - up) < 1e-6, `${A.aucExactCI.lower} to ${A.aucExactCI.upper} against ${lo} to ${up}`);
  assert.ok(Math.abs(lo - 0.7107) < 1e-3 && Math.abs(up - 0.7564) < 1e-3);
  // (3) parametric bootstrap from the coefficient covariance: 2.5% and 97.5% points within 0.004 of the delta interval
  const V = A.covCommon, L = V.map((row) => row.map(() => 0));
  for (let j = 0; j < 4; j++) { let d = V[j][j]; for (let k = 0; k < j; k++) d -= L[j][k] ** 2; L[j][j] = Math.sqrt(d); for (let i = j + 1; i < 4; i++) { let s = V[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / L[j][j]; } }
  let seed = 5; const u = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed + 0.5) / 2147483648; }, z = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  const bs = []; for (let b = 0; b < 3000; b++) { const e = [z(), z(), z(), z()], v = v0.map((x, i) => x + L[i].reduce((t, w, j) => t + w * e[j], 0)); bs.push(f(v)); }
  bs.sort((p, q) => p - q);
  assert.ok(Math.abs(bs[75] - lo) < 0.004 && Math.abs(bs[2925] - up) < 0.004, `bootstrap ${bs[75]} to ${bs[2925]}`);
  // the band areas are about three times as wide as the interval
  assert.ok((A.auc.AUCSensUpper - A.auc.AUCSensLower) > 2.5 * (up - lo));
  // normal distribution: closed form pnorm((m1 - m0)/sqrt(s0^2 + s1^2)) differentiated by hand
  const N = C.analyse(rowsOf('simA'), { distr: 'normal' }), q = N.regr, m0 = -q.alpha0 / q.beta0, m1 = -q.alpha1 / q.beta1, s0 = 1 / q.beta0, s1 = 1 / q.beta1, den = Math.sqrt(s0 * s0 + s1 * s1), t = (m1 - m0) / den, phi = Math.exp(-t * t / 2) / Math.sqrt(2 * Math.PI);
  // d t / d(alpha0, alpha1, beta0, beta1)
  const dm0 = [-1 / q.beta0, 0, q.alpha0 / q.beta0 ** 2, 0], dm1 = [0, -1 / q.beta1, 0, q.alpha1 / q.beta1 ** 2], ds0 = [0, 0, -1 / q.beta0 ** 2, 0], ds1 = [0, 0, 0, -1 / q.beta1 ** 2];
  const gt = [0, 1, 2, 3].map((i) => phi * ((dm1[i] - dm0[i]) / den - t * (s0 * ds0[i] + s1 * ds1[i]) / (den * den)));
  let vn = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) vn += gt[i] * N.covCommon[i][j] * gt[j];
  assert.ok(Math.abs(N.aucExactCI.se / Math.sqrt(vn) - 1) < 1e-5, `normal: ${N.aucExactCI.se} against ${Math.sqrt(vn)}`);
});

test('D8d: the panel says that the increment went into every row, and how many rows had no zero cell', () => {
  const rows = rowsOf('schneider.log'), noZero = rows.filter((r) => r.TP && r.FP && r.FN && r.TN).length;
  assert.equal(noZero, 134);
  assert.equal(A.fit.rowsWithoutZero, 134);
  // the copy of R: a row without any zero cell still enters as (TN + 0.5)/(N0 + 1)
  const r0 = rows[1]; assert.ok(r0.TP && r0.FP && r0.FN && r0.TN); assert.ok(Math.abs(A.fit.rows[1].spec - (r0.TN + 0.5) / (r0.TN + r0.FP + 1)) < 1e-15);
});

test('the notes of the panel state all four points in words (and nothing changes in the numbers R is compared on)', () => {
  assert.equal(typeof C.intervalNotes, 'function', 'cutoffs-panel.js exports intervalNotes(res)');
  const notes = C.intervalNotes(A), text = notes.join(' ');
  assert.match(text, /as R/i);
  assert.match(text, /29 studies divided by the summed weights of all 150 rows/);            // D6
  assert.match(text, /0\.0175/); assert.match(text, /0\.0907/);                                  // both readings, non-diseased
  assert.match(text, /no between-study variation/i); assert.match(text, /not prediction intervals/i);   // D8a
  assert.match(text, /20\.2% to 88\.6%/);                                                       // sensitivity in a new study at the optimal cutoff
  assert.match(text, /areas under the lower and upper band/i); assert.match(text, /not a confidence interval for the AUC/i);   // D8b
  assert.match(text, /0\.5 was added to every count in all 150 rows/); assert.match(text, /134 rows without a zero cell/);        // D8d
  // unchanged numbers (diagmeta's own example, values as in dta-sroc/validate/cutoffs-reference.json to 4 figures)
  assert.ok(Math.abs(A.optcut.value - 28.1789) < 1e-4 && Math.abs(A.atOptcut.Sens - 0.5841) < 1e-4 && Math.abs(A.atOptcut.Spec - 0.8086) < 1e-4 && Math.abs(A.auc.AUC - 0.73419) < 1e-5);
  // CSV carries the interval of the exact AUC
  const csv = C.toCSV({ res: A, stats: [] });
  assert.match(csv, /AUC,"AUC \(exact area\)",0\.7341\d+,0\.710\d+,0\.756\d+/);
  // with increment 0 the D8d sentence is not shown
  const noz = rowsOf('simA').filter((r) => r.TP && r.FP && r.FN && r.TN), Z0 = C.analyse(noz, { incr: 0 });
  assert.ok(!/was added to every count/.test(C.intervalNotes(Z0).join(' ')));
});
