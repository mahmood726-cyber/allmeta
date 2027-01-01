// Bug-bench against the metaSEM 2.0 register, lane D, class M8 (model-fit bookkeeping): degrees of freedom of
// likelihood-ratio tests, the number of parameters in AIC / BIC / AICc, and equality constraints counted as ONE
// parameter (metaSEM rows 3, 16, 17, 69-71: tssem2() does not count `a == b` constraints, so df, p, AIC and BIC
// are wrong; anova() reports df = -1).
//
// Pages pinned here do not show that fault on these fresh inputs:
//   meta-regression (interaction LRT, plus-engine.js; all-subsets table, multimodel.js),
//   multilevel-ma (likelihood panel), crossed-ma (covariance structures, struct.js).
//
// References were computed independently of the page code (node, 24 Dec 2026):
//   * mixed-effects meta-regression by ML: profile log-likelihood maximised over tau2 on a log grid (step 0.05 in
//     log10) followed by a golden-section search; ll = -1/2 [k log 2pi + sum log(v+tau2) + RSS_w];
//     parameters = coefficients + 1 (tau2); LRT = 2 (ll_full - ll_reduced), df = difference in coefficients;
//     chi-square upper tail by the incomplete-gamma series.
//   * three-level model: dense block likelihood (V_i = s2b 11' + diag(v + s2w)), maximised by grid + pattern search;
//     the reduced models fix one component at 0; parameters = 1 + 2.
//   * crossed-ma structures: the log-likelihood is re-evaluated here from the page's reported G with a separate
//     2 x 2 block formula (below), and the parameter count is p + (number of distinct variance/correlation labels):
//     ID 1 (two variances constrained equal: ONE parameter), CS 2, DIAG 2, HCS 3, UN 3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a}, reference ${b}`);

const y = [0.12, 0.35, -0.08, 0.41, 0.22, 0.57, 0.03, 0.30, 0.48, 0.15, 0.62, -0.11, 0.27, 0.39];
const v = [0.020, 0.035, 0.015, 0.050, 0.028, 0.060, 0.012, 0.033, 0.045, 0.018, 0.070, 0.025, 0.030, 0.040];
const x1 = [1, 3, 0, 4, 2, 6, 0, 3, 5, 1, 7, 0, 2, 4], x2 = [10, 12, 9, 15, 11, 14, 13, 10, 16, 12, 18, 8, 11, 13];

test('meta-regression: interaction LRT has df 1 and AIC/BIC count the coefficients plus tau2', () => {
  require(path.join(root, 'meta-regression/plus-engine.js'));
  const r = globalThis.AlmMetaPlus.compute({ yi: y, vi: v, mods: x1.map((a, i) => [a, x2[i]]), names: ['dose', 'age'], interaction: true });
  assert.equal(r.status, 'ok');
  assert.equal(r.comparison.df, 1);
  near(r.comparison.LRT, 0.889507929949712, 1e-8, 'LRT');          // 2 (ll_full - ll_reduced), both ML
  near(r.comparison.pval, 0.34561068904348, 1e-8, 'p');           // chi-square(1) upper tail
  near(r.full.AIC, -12.76766630512283, 1e-8, 'AIC full');         // -2 ll + 2 (4 + 1)
  near(r.full.BIC, -9.572379657046538, 1e-8, 'BIC full');         // -2 ll + 5 log 14
});

test('meta-regression all-subsets: df = coefficients + 1 and AIC, BIC, AICc follow from it', () => {
  const MM = require(path.join(root, 'meta-regression/multimodel.js'));
  const a = MM.allSubsets({ y, v, names: ['dose', 'age'], cols: [x1, x2] }, { method: 'ML', crit: 'AICc' });
  const ref = { 'dose': [3, 10.818738635949476], 'dose+age': [4, 10.93907918758656], 'age': [3, 6.6136010985945815], '': [2, 1.7502839261702414] };
  assert.equal(a.models.length, 4);
  for (const m of a.models) {
    const [df, ll] = ref[m.terms.join('+')];
    assert.equal(m.df, df, 'df of ' + m.terms.join('+'));
    near(m.ll, ll, 1e-9, 'logLik');
    near(m.AIC, -2 * ll + 2 * df, 1e-9, 'AIC');
    near(m.BIC, -2 * ll + df * Math.log(14), 1e-9, 'BIC');
    near(m.AICc, -2 * ll + 2 * df * 14 / (14 - df - 1), 1e-9, 'AICc');
  }
});

test('multilevel-ma likelihood panel: 3 parameters, LRT of a variance component on 1 df, reduced model has 2', () => {
  const LK = require(path.join(root, 'multilevel-ma/likelihood-panel.js'));
  const eff = [[.31, .02], [.45, .03], [.12, .025], [.60, .04], [.52, .05], [.05, .015], [-.10, .02], [.33, .03], [.28, .022], [.70, .06], [.41, .035], [.38, .03], [.02, .018], [.15, .02]];
  const cl = ['a', 'a', 'a', 'b', 'b', 'c', 'c', 'c', 'd', 'e', 'e', 'f', 'g', 'g'];
  const rows = eff.map((e, i) => ({ y: e[0], v: e[1], cluster: cl[i] }));
  // independent maxima: ML ll 2.3575071761307447 (s2b .0190253, s2w 0); REML ll 1.9757776697772769 (s2b .0247214, s2w 0)
  const ml = LK.fit(rows, { method: 'ML' }), reml = LK.fit(rows, { method: 'REML' });
  assert.equal(ml.fitStats.parms, 3);
  near(ml.fitStats.logLik, 2.3575071761307447, 1e-9, 'ML logLik');
  near(ml.fitStats.AIC, 1.2849856477385107, 1e-8, 'ML AIC');                 // -2 ll + 2*3
  near(ml.fitStats.BIC, 3.2021576365842854, 1e-8, 'ML BIC');                 // + 3 log 14
  near(ml.fitStats.AICc, 3.684985647738511, 1e-8, 'ML AICc');                // 6*14/(14-4)
  near(ml.between.lrt, 1.6417869976838482, 1e-7, 'LRT s2b = 0');
  near(ml.between.pLRT, 0.20008046117726686, 1e-7, 'p, chi-square(1)');
  near(ml.within.lrt, 0, 1e-9, 'LRT s2w = 0 (estimate on the boundary)');
  near(ml.reduced[0].AIC, -2 * (2.3575071761307447 - 1.6417869976838482 / 2) + 2 * 2, 1e-7, 'reduced AIC counts 2 parameters');
  near(reml.fitStats.logLik, 1.9757776697772769, 1e-9, 'REML logLik');
  near(reml.fitStats.BIC, 3.743292732830057, 1e-8, 'REML BIC uses log(k - p) = log 13');
  near(reml.between.lrt, 2.11618305203784, 1e-7, 'REML LRT s2b = 0 (same fixed effects in both models)');
});

test('crossed-ma structures: equal-variance constraint is one parameter; AIC/BIC use p + distinct labels', () => {
  const S = require(path.join(root, 'crossed-ma/struct.js'));
  const d = [['s1', 'o1', .30, .020], ['s1', 'o2', .10, .030], ['s2', 'o1', .52, .040], ['s2', 'o2', .35, .035], ['s3', 'o1', -.05, .015], ['s3', 'o2', -.20, .025], ['s4', 'o1', .44, .050], ['s4', 'o2', .31, .045],
    ['s5', 'o1', .18, .022], ['s6', 'o2', .02, .030], ['s7', 'o1', .61, .060], ['s7', 'o2', .28, .050], ['s8', 'o1', .25, .018], ['s8', 'o2', .22, .028], ['s9', 'o1', .08, .033], ['s9', 'o2', -.12, .040]];
  // independent log-likelihood of y ~ N(X mu, V + Z G Z'), one mean per outcome, blocks of 1 or 2 rows
  function ll(G, method) {
    const st = [...new Set(d.map((r) => r[0]))], A = [[0, 0], [0, 0]], b = [0, 0], blocks = []; let ld = 0;
    for (const s of st) {
      const g = d.filter((r) => r[0] === s), ix = g.map((r) => (r[1] === 'o1' ? 0 : 1)), V = g.map((r, i) => g.map((_, j) => G[ix[i]][ix[j]] + (i === j ? r[3] : 0))); let Vi;
      if (g.length === 1) { ld += Math.log(V[0][0]); Vi = [[1 / V[0][0]]]; } else { const det = V[0][0] * V[1][1] - V[0][1] * V[1][0]; ld += Math.log(det); Vi = [[V[1][1] / det, -V[0][1] / det], [-V[1][0] / det, V[0][0] / det]]; }
      for (let i = 0; i < g.length; i++) for (let j = 0; j < g.length; j++) { A[ix[i]][ix[j]] += Vi[i][j]; b[ix[i]] += Vi[i][j] * g[j][2]; }
      blocks.push({ g, ix, Vi });
    }
    const det = A[0][0] * A[1][1] - A[0][1] * A[1][0], mu = [(A[1][1] * b[0] - A[0][1] * b[1]) / det, (A[0][0] * b[1] - A[1][0] * b[0]) / det]; let q = 0;
    for (const B of blocks) { const e = B.g.map((r, i) => r[2] - mu[B.ix[i]]); for (let i = 0; i < e.length; i++) for (let j = 0; j < e.length; j++) q += e[i] * B.Vi[i][j] * e[j]; }
    const n = d.length, c1 = d.filter((r) => r[1] === 'o1').length;
    return method === 'ML' ? -0.5 * (n * Math.log(2 * Math.PI) + ld + q) : -0.5 * ((n - 2) * Math.log(2 * Math.PI) + ld + Math.log(det) + q) + 0.5 * Math.log(c1 * (n - c1));
  }
  const labels = { ID: 1, CS: 2, DIAG: 2, HCS: 3, UN: 3 };
  for (const method of ['ML', 'REML']) for (const struct of Object.keys(labels)) {
    const f = S.fit({ yi: d.map((r) => r[2]), vi: d.map((r) => r[3]), inner: d.map((r) => r[1]), outer: d.map((r) => r[0]), struct, method, fixed: 'levels' });
    const mine = ll(f.G, method), parms = 2 + labels[struct], kk = method === 'REML' ? 14 : 16;
    assert.equal(f.parms, parms, `${method} ${struct}: parameters`);
    near(f.logLik, mine, 1e-9, `${method} ${struct}: logLik`);
    near(f.AIC, -2 * mine + 2 * parms, 1e-9, `${method} ${struct}: AIC`);
    near(f.BIC, -2 * mine + parms * Math.log(kk), 1e-9, `${method} ${struct}: BIC`);
    assert.ok(f.QE.df === 14 && f.QE.df > 0 && f.QE.statistic >= 0, 'residual Q has 16 - 2 df and is not negative');
  }
  // ID is DIAG with tau2(o1) == tau2(o2): one parameter fewer, and never a better likelihood
  const id = S.fit({ yi: d.map((r) => r[2]), vi: d.map((r) => r[3]), inner: d.map((r) => r[1]), outer: d.map((r) => r[0]), struct: 'ID', method: 'ML', fixed: 'levels' });
  const dg = S.fit({ yi: d.map((r) => r[2]), vi: d.map((r) => r[3]), inner: d.map((r) => r[1]), outer: d.map((r) => r[0]), struct: 'DIAG', method: 'ML', fixed: 'levels' });
  assert.equal(dg.parms - id.parms, 1);
  assert.ok(dg.logLik >= id.logLik - 1e-9);
});
