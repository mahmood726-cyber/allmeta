// Pins for the second pass of the DTA package audit (24 Dec 2026): register rows M31 (mada), D9, D10, D12 (diagmeta).
// Expected values are derived in the test (formulas, numerical derivatives), never taken from the page.
// Wording: the pages do not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const U = require('../../../../dta-sroc/uni-panel.js');
const C = require('../../../../dta-sroc/cutoffs.js');

const ZERO_FREE = [{ TP: 47, FN: 9, FP: 101, TN: 738 }, { TP: 126, FN: 51, FP: 272, TN: 1543 }, { TP: 19, FN: 10, FP: 12, TN: 192 },
  { TP: 36, FN: 3, FP: 78, TN: 276 }, { TP: 130, FN: 19, FP: 211, TN: 959 }];

test('M31: Mantel-Haenszel likelihood ratios carry the Greenland-Robins standard error (mada sums the wrong cells)', () => {
  for (const type of ['posLR', 'negLR']) {
    const r = U.pool(ZERO_FREE, { type, method: 'MH', control: 'none' });
    let R = 0, S = 0, P = 0;
    for (const s of ZERO_FREE) {
      const a = type === 'posLR' ? s.TP : s.FN, b = type === 'posLR' ? s.FN : s.TP, c = type === 'posLR' ? s.FP : s.TN, d = type === 'posLR' ? s.TN : s.FP;
      const n1 = a + b, n2 = c + d, N = n1 + n2; R += a * n2 / N; S += c * n1 / N; P += (n1 * n2 * (a + c) - a * c * N) / (N * N);
    }
    assert.ok(Math.abs(r.estimate - Math.log(R / S)) < 1e-12, type + ' estimate');
    assert.ok(Math.abs(r.se - Math.sqrt(P / (R * S))) < 1e-12, type + ' SE');
    // what mada prints is kept apart and is a different number
    assert.ok(Math.abs(Math.sqrt(r.mada.vcov) - r.se) / r.se > 0.5, type + ': mada SE is quoted, not shown as the result');
  }
});

const schneider = () => C.EXAMPLES['schneider.log'].rows.map((r) => ({ study: r[0], cutoff: r[1], TP: r[2], FP: r[3], FN: r[4], TN: r[5] }));

test('D9: normal distribution with equal spread: the interval of the optimal cutoff uses the true gradient', () => {
  const A = C.analyse(schneider(), { distr: 'normal', equalvar: true, model: 'CICS', logCutoff: true });
  const r = A.fit.regr, D = C._dist('normal'), h = 1e-6, num = [];
  for (const nm of ['alpha0', 'alpha1', 'beta']) {
    const p = Object.assign({}, r), m = Object.assign({}, r);
    if (nm === 'beta') { p.beta0 += h; p.beta1 += h; m.beta0 -= h; m.beta1 -= h; } else { p[nm] += h; m[nm] -= h; }
    num.push((C.optimalCutoff(p, D, 0.5).x - C.optimalCutoff(m, D, 0.5).x) / (2 * h));
  }
  const g = A.optcut.gradient;   // d cutoff / d (alpha0, alpha1, beta0, beta1); with equal spread beta0 = beta1
  assert.ok(Math.abs(g[0] - num[0]) < 1e-5 && Math.abs(g[1] - num[1]) < 1e-5 && Math.abs(g[2] + g[3] - num[2]) < 1e-5, 'gradient ' + g + ' vs numerical ' + num);
  // closed form with equal weights: the cutoff is the midpoint of the two means, -(a0 + a1) / (2 b)
  assert.ok(Math.abs(A.optcut.internal - (-(r.alpha0 + r.alpha1) / (2 * r.beta0))) < 1e-9);
  // variance by the delta method on the closed form, with the model's covariance of (alpha0, alpha1, beta)
  const d = [-1 / (2 * r.beta0), -1 / (2 * r.beta0), (r.alpha0 + r.alpha1) / (2 * r.beta0 * r.beta0)];
  const V = [[r.varAlpha0, r.covAlpha0Alpha1, r.covAlpha0Beta0], [r.covAlpha0Alpha1, r.varAlpha1, r.covAlpha1Beta0], [r.covAlpha0Beta0, r.covAlpha1Beta0, r.varBeta0]];
  let v = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) v += d[i] * V[i][j] * d[j];
  assert.ok(Math.abs(A.optcut.se - Math.sqrt(v)) < 1e-8 * Math.sqrt(v), 'SE ' + A.optcut.se + ' vs ' + Math.sqrt(v));
  // R's interval (wrong gradient) is quoted apart and is wider on these data: register 18.7 to 26.5 against 19.4 to 25.6
  assert.ok(A.optcutR.lower < A.optcut.lower - 0.3 && A.optcutR.upper > A.optcut.upper + 0.3);
  assert.equal(A.optcut.lower.toFixed(1), '19.4'); assert.equal(A.optcut.upper.toFixed(1), '25.6');
});

test('D10 (documented, shared with R by model): with equal spread, models DS and CIDS fit a far lower AUC on Schneider 2017', () => {
  const auc = {};
  for (const model of ['CICS', 'DIDS', 'DS', 'CIDS']) auc[model] = C.analyse(schneider(), { distr: 'normal', equalvar: true, model, logCutoff: true }).aucExact;
  assert.ok(auc.CICS > 0.74 && auc.DIDS > 0.74, 'CICS/DIDS ' + auc.CICS + ' ' + auc.DIDS);
  assert.ok(auc.DS < 0.62 && auc.CIDS < 0.62, 'DS/CIDS ' + auc.DS + ' ' + auc.CIDS);   // the same collapse as in R; no note on the page yet
});

test('D12: a cutoff of 0 with log cutoff and a zero cell with increment 0 are refused in words', () => {
  const d = schneider();
  const zero = d.map((r, i) => (i === 0 ? Object.assign({}, r, { cutoff: 0 }) : r));
  assert.throws(() => C.fit(zero, { logCutoff: true }), (e) => e.refusal === true && /no logarithm/.test(e.message));
  assert.throws(() => C.fit(d, { incr: 0 }), (e) => e.refusal === true && /continuity increment/.test(e.message));
});
