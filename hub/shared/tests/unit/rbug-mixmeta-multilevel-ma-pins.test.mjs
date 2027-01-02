// Pins for the mixmeta 1.2.2 fault register on multilevel-ma (lane "ml"). These are checks that passed on main:
// the page engines do not show these specific faults on the tested inputs.
//   class A (row 1, false optimum reported as converged): three-level REML (shared/multilevel-reml.js, the plus
//     panel), ML and REML (likelihood panel), CHE and CE working models (che-engine.js) against (a) the optimum of
//     an independent dense likelihood found by a grid plus multistart Nelder-Mead in a scratch run (constants
//     below) and (b) a coarse grid of that dense likelihood computed in this file;
//   class E / G (rows 6, 11, 13): I2 by level, AIC, BIC, AICc, parameter count and the LRT of each variance
//     against metafor 4.8-0 on the school data (mixmeta `school` = dat.konstantopoulos2011);
//   class H (rows 14, 15): one study, one effect per study: refused or flagged, never a start value;
//   class J (row 24): z = 30 prints a p-value that is not 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../../../../shared/multilevel-reml.js');
require('../../../../multilevel-ma/plus-engine.js');
const P = globalThis.AlmMultilevelPlusEngine;
const L = require('../../../../multilevel-ma/likelihood-panel.js');
const CHE = require('../../../../multilevel-ma/che-engine.js');

const SCHOOL = [[11,-0.18,0.118,1976],[11,-0.22,0.118,1976],[11,0.23,0.144,1976],[11,-0.3,0.144,1976],[12,0.13,0.014,1989],[12,-0.26,0.014,1989],[12,0.19,0.015,1989],[12,0.32,0.024,1989],[18,0.45,0.023,1994],[18,0.38,0.043,1994],[18,0.29,0.012,1994],[27,0.16,0.02,1976],[27,0.65,0.004,1976],[27,0.36,0.004,1976],[27,0.6,0.007,1976],[56,0.08,0.019,1997],[56,0.04,0.007,1997],[56,0.19,0.005,1997],[56,-0.06,0.004,1997],[58,-0.18,0.02,1976],[58,0,0.018,1976],[58,0,0.019,1976],[58,-0.28,0.022,1976],[58,-0.04,0.02,1976],[58,-0.3,0.021,1976],[58,0.07,0.006,1976],[58,0,0.007,1976],[58,0.05,0.007,1976],[58,-0.08,0.007,1976],[58,-0.09,0.007,1976],[71,0.3,0.015,1997],[71,0.98,0.011,1997],[71,1.19,0.01,1997],[86,-0.07,0.001,1997],[86,-0.05,0.001,1997],[86,-0.01,0.001,1997],[86,0.02,0.001,1997],[86,-0.03,0.001,1997],[86,0,0.001,1997],[86,0.01,0.001,1997],[86,-0.1,0.001,1997],[91,0.5,0.01,2000],[91,0.66,0.011,2000],[91,0.2,0.01,2000],[91,0,0.009,2000],[91,0.05,0.013,2000],[91,0.07,0.013,2000],[108,-0.52,0.031,2000],[108,0.7,0.031,2000],[108,-0.03,0.03,2000],[108,0.27,0.03,2000],[108,-0.34,0.03,2000],[644,0.12,0.087,1995],[644,0.61,0.082,1995],[644,0.04,0.067,1994],[644,-0.05,0.067,1994]].map(([cluster, y, v]) => ({ cluster: String(cluster), y, v }));

// ---- simulated sets (seeded) ----
function rng(seed) {
  let s = seed >>> 0;
  const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => { let a = 0; while (a === 0) a = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u()); };
  return { u, n };
}
function sim(seed, sizes, tb, tw, vfun, mu) {
  const R = rng(seed), rows = [];
  sizes.forEach((n, c) => { const u = Math.sqrt(tb) * R.n(); for (let j = 0; j < n; j++) { const v = vfun(R, c, j); rows.push({ cluster: 'c' + c, y: (mu || 0.2) + u + Math.sqrt(tw) * R.n() + Math.sqrt(v) * R.n(), v }); } });
  return rows;
}
const vU = (lo, hi) => (R) => lo + (hi - lo) * R.u();
const rep = (n, x) => Array.from({ length: n }, () => x);
// name: [rows, reference optimum of: REML, ML, CHE REML rho 0.4, CE ML rho 0.8]
const SETS = {
  'school': [SCHOOL, -7.958724033710917, -8.394935571262955, -8.833466211323486, -306.5986119701827],
  'between-study variance zero': [sim(3, rep(8, 4), 0, 0.08, vU(0.01, 0.05)), -15.245720442395255, -15.230806889109036, -15.782036119527133, -305.9188261243198],
  'within-study variance zero': [sim(4, rep(8, 4), 0.08, 0, vU(0.01, 0.05)), 3.853519352735198, 3.5179687058569673, 4.179082879056586, -12.484916755348628],
  'two clusters': [sim(5, [6, 7], 0.1, 0.05, vU(0.01, 0.05)), -1.7684069732678467, -2.303266295484571, -1.9555819092594804, -41.69959404076218],
  'one cluster of 60 and five single effects': [sim(7, [60, 1, 1, 1, 1, 1], 0.05, 0.05, vU(0.01, 0.05)), -9.966708525687245, -11.112713585541798, -9.790264855060165, -348.76107212215715],
  'nine single effects and one pair': [sim(9, [1, 1, 1, 1, 1, 1, 1, 1, 1, 2], 0.05, 0.05, vU(0.01, 0.05)), -0.8882588347010412, -0.4837952242574266, -0.9671808981978476, -6.898629486637059],
  'sampling variances from 1e-4 to 10': [sim(10, rep(8, 4), 0.05, 0.05, (R) => 10 ** (-4 + 5 * R.u())), -15.539980471301545, -15.522185162159982, -15.418548419514403, -1555.7284961709042],
  'three clusters of 2, 5 and 11': [sim(18, [2, 5, 11], 0.2, 0.1, vU(0.01, 0.2)), -11.647130521871407, -12.49045748951266, -11.370254120282942, -65.39804521435282],
  'effects near 1e6': [sim(17, rep(8, 4), 0.05, 0.03, vU(0.01, 0.05), 1e6), -5.724104032078465, -5.860601237475247, -5.713602442757666, -91.37164853590836],
  'no heterogeneity simulated': [sim(2, rep(8, 3), 0, 0, vU(0.01, 0.05)), 5.540494137274007, 6.0863802066930965, 6.496047812726889, -11.34611690527107],
  'between-study variance 5': [sim(13, rep(6, 5), 5, 0.01, vU(0.01, 0.05)), -12.612977873531413, -15.05782034257902, -12.079848115517693, -78.22149648605622],
};

// ---- independent dense log-likelihood (Cholesky per cluster), metafor constants ----
function dense(rows, b, w, reml, rho) {
  const off = rows[0].y, by = new Map();
  rows.forEach((r) => { if (!by.has(r.cluster)) by.set(r.cluster, []); by.get(r.cluster).push(r); });
  let logdet = 0, S = 0, Sy = 0, Syy = 0; const k = rows.length;
  for (const a of by.values()) {
    const n = a.length, A = [], Lc = [];
    for (let i = 0; i < n; i++) { A.push([]); Lc.push(new Array(n).fill(0)); for (let j = 0; j < n; j++) A[i].push((i === j ? a[i].v + w : (rho || 0) * Math.sqrt(a[i].v * a[j].v)) + b); }
    for (let j = 0; j < n; j++) {
      let d = A[j][j]; for (let q = 0; q < j; q++) d -= Lc[j][q] ** 2;
      if (!(d > 0)) return -Infinity;
      Lc[j][j] = Math.sqrt(d); logdet += 2 * Math.log(Lc[j][j]);
      for (let i = j + 1; i < n; i++) { let s = A[i][j]; for (let q = 0; q < j; q++) s -= Lc[i][q] * Lc[j][q]; Lc[i][j] = s / Lc[j][j]; }
    }
    const solve = (v) => { const x = []; for (let i = 0; i < n; i++) { let s = v[i]; for (let q = 0; q < i; q++) s -= Lc[i][q] * x[q]; x.push(s / Lc[i][i]); } return x; };
    const z1 = solve(a.map(() => 1)), zy = solve(a.map((r) => r.y - off));
    for (let i = 0; i < n; i++) { S += z1[i] * z1[i]; Sy += z1[i] * zy[i]; Syy += zy[i] * zy[i]; }
  }
  const rss = Syy - Sy * Sy / S;
  return reml ? -0.5 * ((k - 1) * Math.log(2 * Math.PI) + logdet + rss + Math.log(S)) + 0.5 * Math.log(k) : -0.5 * (k * Math.log(2 * Math.PI) + logdet + rss);
}
function gridBest(rows, reml, rho, freeW) {
  let mean = 0, vb = 0, vy = 0; rows.forEach((r) => { mean += (r.y - rows[0].y) / rows.length; vb += r.v / rows.length; });
  rows.forEach((r) => { vy += (r.y - rows[0].y - mean) ** 2 / rows.length; });
  const sc = Math.max(vb, vy), g = [0]; for (let e = -6; e <= 3.001; e += 0.25) g.push(sc * 10 ** e);
  let best = -Infinity;
  for (const b of g) for (const w of (freeW ? g : [0])) best = Math.max(best, dense(rows, b, w, reml, rho));
  return best;
}
const tol = (ref) => 1e-9 * Math.max(1, Math.abs(ref));

for (const [name, [rows, refREML, refML, refCHE, refCE]] of Object.entries(SETS)) {
  test(`class A, ${name}: every engine reports the maximum of the exact likelihood`, () => {
    const s = M.fit(rows), p = P.fit(rows), lr = L.fit(rows, { method: 'REML' }), lm = L.fit(rows, { method: 'ML' });
    const che = CHE.fit(rows, { rho: 0.4, model: 'CHE', method: 'REML' }), ce = CHE.fit(rows, { rho: 0.8, model: 'CE', method: 'ML' });
    // (a) against the stored optimum of the independent optimiser: not below it, and not above it either
    for (const [what, got, ref] of [['shared REML', s.logLik, refREML], ['plus REML', p.logLik, refREML], ['likelihood REML', lr.fitStats.logLik, refREML],
      ['likelihood ML', lm.fitStats.logLik, refML], ['CHE REML rho 0.4', che.logLik, refCHE], ['CE ML rho 0.8', ce.logLik, refCE]])
      assert.ok(Math.abs(got - ref) <= tol(ref), `${what}: ${got} vs reference optimum ${ref}`);
    // (b) the reported value is the dense likelihood at the reported estimates, and no grid point beats it
    assert.ok(Math.abs(dense(rows, s.sigma2Between, s.sigma2Within, true) - s.logLik) <= tol(s.logLik));
    assert.ok(Math.abs(dense(rows, lm.sigma2Between, lm.sigma2Within, false) - lm.fitStats.logLik) <= tol(lm.fitStats.logLik));
    assert.ok(Math.abs(dense(rows, che.tau2, che.omega2, true, 0.4) - che.logLik) <= tol(che.logLik));
    assert.ok(Math.abs(dense(rows, ce.tau2, 0, false, 0.8) - ce.logLik) <= tol(ce.logLik));
    if (rows.length <= 60) {
      assert.ok(gridBest(rows, true, 0, true) <= s.logLik + tol(s.logLik), 'REML grid');
      assert.ok(gridBest(rows, false, 0, true) <= lm.fitStats.logLik + tol(lm.fitStats.logLik), 'ML grid');
      assert.ok(gridBest(rows, true, 0.4, true) <= che.logLik + tol(che.logLik), 'CHE grid');
      assert.ok(gridBest(rows, false, 0.8, false) <= ce.logLik + tol(ce.logLik), 'CE grid');
    }
  });
}

test('classes E and G, school data: I2 by level, fit statistics and LRTs equal metafor 4.8-0', () => {
  const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a} vs ${b}`);
  const r = L.fit(SCHOOL, { method: 'REML' }), m = L.fit(SCHOOL, { method: 'ML' });
  // rma.mv(yi, vi, random = ~ 1 | district/school): sigma2 0.0650619483536 0.0327365170256
  near(r.sigma2Between, 0.0650619483536, 2e-8, 'sigma2 between'); near(r.sigma2Within, 0.0327365170256, 2e-8, 'sigma2 within');
  // fitstats: logLik, AIC, BIC, AICc (REML) -7.95872403371 21.91744806742 27.93944762312 22.38803630272
  near(r.fitStats.logLik, -7.95872403371, 1e-9, 'logLik'); near(r.fitStats.AIC, 21.91744806742, 1e-8, 'AIC');
  near(r.fitStats.BIC, 27.93944762312, 1e-8, 'BIC'); near(r.fitStats.AICc, 22.38803630272, 1e-8, 'AICc'); assert.equal(r.fitStats.parms, 3);
  // ML: -8.39493557126 22.78987114253 28.86592621473 23.25140960406; BIC uses log(k) = log(56) for ML and log(k - p) for REML
  near(m.fitStats.logLik, -8.39493557126, 1e-9, 'ML logLik'); near(m.fitStats.AIC, 22.78987114253, 1e-8, 'ML AIC'); near(m.fitStats.BIC, 28.86592621473, 1e-8, 'ML BIC');
  near(m.fitStats.BIC, -2 * m.fitStats.logLik + 3 * Math.log(56), 1e-10, 'BIC uses log(56)');
  near(r.fitStats.BIC, -2 * r.fitStats.logLik + 3 * Math.log(55), 1e-10, 'REML BIC uses log(55)');
  // I2 by level, 100 * sigma2 / (sum sigma2 + (k - p) / tr(P)): REML 63.32483928 31.86247464; ML 60.42873522 34.39615532
  near(100 * r.I2.between, 63.32483928, 1e-5, 'I2 between'); near(100 * r.I2.within, 31.86247464, 1e-5, 'I2 within');
  near(100 * m.I2.between, 60.42873522, 1e-5, 'ML I2 between'); near(100 * m.I2.within, 34.39615532, 1e-5, 'ML I2 within');
  near(r.I2.between + r.I2.within + r.I2.sampling, 1, 1e-12, 'shares add to 1');
  // anova(full, sigma2 fixed at 0), 1 df: REML 17.77355084 (p 2.4881825e-05) and 48.5155043 (p 3.2768792e-12)
  near(r.between.lrt, 17.77355084, 1e-7, 'LRT between'); near(r.between.pLRT, 2.4881825e-05, 1e-11, 'p between');
  near(r.within.lrt, 48.5155043, 1e-6, 'LRT within'); near(r.within.pLRT / 3.2768792e-12, 1, 1e-6, 'p within');
  near(m.between.lrt, 16.50203348, 1e-7, 'ML LRT between'); near(m.within.lrt, 48.6421468, 1e-6, 'ML LRT within');
  // the reduced models' own AIC and BIC (2 parameters): REML 37.6909989052 41.7056652757; 68.4329523720 72.4476187424
  near(r.reduced[0].AIC, 37.6909989052, 1e-8, 'reduced AIC'); near(r.reduced[0].BIC, 41.7056652757, 1e-8, 'reduced BIC');
  near(r.reduced[1].AIC, 68.4329523720, 1e-8, 'reduced AIC 2'); near(r.reduced[1].BIC, 72.4476187424, 1e-8, 'reduced BIC 2');
  // the LRT is twice the difference of the two log-likelihoods shown
  near(r.between.lrt, 2 * (r.fitStats.logLik - r.reduced[0].logLik), 1e-10, 'LRT = 2 * difference');
});

test('class H: one study: the between-study variance is fixed at 0 and flagged; the panels refuse', () => {
  const rows = sim(101, [8], 0.1, 0.05, vU(0.01, 0.05));
  const f = M.fit(rows);
  assert.equal(f.betweenFixed, true); assert.equal(f.sigma2Between, 0);
  assert.ok(Math.abs(f.logLik - gridBest(rows, true, 0, true)) < 0.05 && f.logLik >= dense(rows, 0, f.sigma2Within * 1.2, true));
  assert.throws(() => L.fit(rows, { method: 'REML' }), /at least two studies/i);
  assert.throws(() => CHE.fit(rows, { rho: 0.4, model: 'CHE', method: 'REML' }), /two studies/i);
});

test('class H: one effect per study throughout: the panels refuse to split the variance', () => {
  const rows = sim(103, rep(12, 1), 0.05, 0.05, vU(0.01, 0.05));
  assert.throws(() => L.fit(rows, { method: 'REML' }), /not separately identifiable/);
  assert.throws(() => P.fit(rows), /not identifiable/);
  assert.throws(() => CHE.fit(rows, { rho: 0.4, model: 'CHE', method: 'REML' }), /cannot be told apart/);
  // the sum of the two variances is identified: the shared engine's sum is the random-effects REML tau2
  const f = M.fit(rows), sum = f.sigma2Between + f.sigma2Within;
  const ce = CHE.fit(rows, { rho: 0.4, model: 'CE', method: 'REML' });
  assert.ok(Math.abs(sum - ce.tau2) < 1e-9, `${sum} vs ${ce.tau2}`);
  assert.ok(Math.abs(f.logLik - ce.logLik) < 1e-9);
});

test('class H: fewer than three rows are refused', () => {
  const rows = sim(102, [2], 0.1, 0.05, vU(0.01, 0.05));
  assert.throws(() => L.fit(rows, { method: 'REML' }), /at least three/i);
  assert.throws(() => CHE.fit(rows, { rho: 0.4, model: 'CHE', method: 'REML' }), /three effect sizes/i);
});

test('class J: z = 30 gives p = 9.8e-198 (R: 2 * pnorm(-30) = 9.813e-198), not 0', () => {
  const rows = [['a', 3.0], ['a', 3.1], ['b', 2.9], ['b', 3.0], ['c', 3.05], ['c', 2.95], ['d', 3.0], ['d', 3.02]].map(([cluster, y]) => ({ cluster, y, v: 0.2830247 ** 2 }));
  const r = L.fit(rows, { method: 'REML' });
  assert.ok(Math.abs(r.statistic - 30) < 0.01);
  assert.ok(r.p > 0 && r.p > 1e-200 && r.p < 1e-195, `p ${r.p}`);
  const che = CHE.fit(rows, { rho: 0.6, model: 'CHE', method: 'REML' });
  assert.ok(che.modelBased.p > 0 && che.modelBased.p < 1e-50, `CHE p ${che.modelBased.p}`);   // SE differs under rho = 0.6
  assert.ok(che.cr2.p > 0);
});
