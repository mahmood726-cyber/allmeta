// Pins for the metaSEM 2.0 register classes on two engines that are not reached through the
// lane C page specs: HTA/src/engine/advancedMeta.js threeLevel() and crossed-ma/struct.js
// (the "structures" panel of crossed-ma, unstructured between-outcome covariance).
// Run: node --test hub/shared/tests/unit/rbug-msem-c-engines.test.mjs
//
// HOW THE REFERENCE NUMBERS WERE COMPUTED
// Separate dense implementations written for this check, outside the repo:
//  - three-level: V = diag(v) + s3 [same study] + s2 I, restricted (or full) Gaussian
//    log-likelihood by Gaussian elimination, maximised over (log s3, log s2) by Nelder-Mead
//    restarted until the 10th digit stopped changing. I2 per level = s / (s3 + s2 + v_typ),
//    v_typ = (k-1) sum(w) / (sum(w)^2 - sum(w^2)), w = 1/v (Higgins-Thompson typical variance,
//    Cheung 2014) - the definition HTA's threeLevel() reports.
//  - bivariate with missing outcomes: per study S_i (sampling variances with correlation 0.35
//    between the two outcomes of a study) + G (unstructured), restricted log-likelihood with
//    N - p = 19 in the constant, maximised over the Cholesky factor of G.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { AdvancedMetaAnalysis } = require('../../../../HTA/src/engine/advancedMeta.js');
const Struct = require('../../../../crossed-ma/struct.js');

const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.max(Math.abs(want), 1e-12), `${what || ''}: ${got} vs ${want}`);

// study, effect, SE - 16 invented effects in 7 studies.
const D = [['A', 0.31, 0.14], ['A', 0.52, 0.17], ['A', 0.12, 0.21], ['B', -0.08, 0.11], ['B', 0.15, 0.19], ['C', 0.74, 0.25], ['C', 0.41, 0.13], ['C', 0.66, 0.16], ['C', 0.93, 0.3], ['D', 0.05, 0.09], ['E', 0.37, 0.22], ['E', -0.21, 0.18], ['F', 0.58, 0.12], ['F', 0.29, 0.15], ['G', 0.02, 0.2], ['G', 0.44, 0.24]];
const REF3 = {
  REML: { mu: 0.2580732080, se: 0.0926069205, between: 0.0379817243, within: 0.0194625948, I2between: 46.3794, I2within: 23.7657 },
  ML: { mu: 0.2601793379, se: 0.0862063123, between: 0.0303457949, within: 0.0189293964 },
};
const rows3 = (c = 1) => D.map((r, i) => ({ study: r[0], effect_id: i, yi: r[1] * c, vi: (r[2] * c) ** 2 }));

test('HTA threeLevel: REML and ML estimates and per-level I2 equal the independent reference', () => {
  for (const method of ['REML', 'ML']) {
    const r = new AdvancedMetaAnalysis({ method }).threeLevel(rows3(), { method });
    const R = REF3[method];
    near(r.mu, R.mu, 5e-6, method + ' mu'); near(r.se, R.se, 5e-6, method + ' se');
    near(r.tau2Between, R.between, 5e-5, method + ' between'); near(r.tau2Within, R.within, 5e-5, method + ' within');
    if (R.I2between) { near(r.I2Level3, R.I2between, 5e-5, 'I2 level 3'); near(r.I2Level2, R.I2within, 5e-5, 'I2 level 2'); }
  }
});

test('HTA threeLevel (register rows 5, 6): estimates and I2 do not depend on the unit of the outcome', () => {
  const e = new AdvancedMetaAnalysis({ method: 'REML' });
  const base = e.threeLevel(rows3(), { method: 'REML' });
  for (const c of [30000, 1e4, 1e6, 1e-5, 1e-6]) {
    const r = e.threeLevel(rows3(c), { method: 'REML' });
    near(r.mu / c, base.mu, 1e-5, `mu at c=${c}`); near(r.se / c, base.se, 1e-5, `se at c=${c}`);
    near(r.tau2Between / c / c, base.tau2Between, 1e-4, `between at c=${c}`); near(r.tau2Within / c / c, base.tau2Within, 1e-4, `within at c=${c}`);
    near(r.I2Level3, base.I2Level3, 1e-4, `I2 L3 at c=${c}`); near(r.I2Level2, base.I2Level2, 1e-4, `I2 L2 at c=${c}`);
  }
});

// study, y1, v1, y2, v2 - twelve invented studies; three report one outcome only.
const M = [['T1', 0.42, 0.031, -0.61, 0.044], ['T2', 0.11, 0.052, -0.15, 0.038], ['T3', 0.63, 0.024, 0.05, 0.061], ['T4', -0.07, 0.045, null, null], ['T5', 0.35, 0.066, -0.93, 0.072], ['T6', 0.88, 0.038, 0.22, 0.050], ['T7', null, null, -0.80, 0.033], ['T8', 0.51, 0.059, 0.32, 0.047], ['T9', -0.15, 0.041, -0.45, 0.066], ['T10', 0.71, 0.03, -0.52, 0.04], ['T11', 0.02, 0.05, null, null], ['T12', 0.44, 0.036, -0.3, 0.055]];
const long = (c = [1, 1], order = [0, 1]) => {
  const o = { yi: [], vi: [], outer: [], inner: [] };
  M.forEach((r) => order.forEach((j) => { if (r[1 + 2 * j] == null) return; o.yi.push(r[1 + 2 * j] * c[j]); o.vi.push(r[2 + 2 * j] * c[j] * c[j]); o.outer.push(r[0]); o.inner.push(['A', 'B'][j]); }));
  return o;
};
const fitUN = (d, method = 'REML') => Struct.fit({ ...d, struct: 'UN', method, rhoW: 0.35, fixed: 'levels' });
const REFUN = { beta: [0.3494851627, -0.3533601347], tau2: [0.0756351674, 0.1324616810], rho: 0.4775157979, logLik: -7.6631913464, AIC: 25.3263827 };

test('crossed-ma struct UN: bivariate fit with missing outcomes equals the reference; 5 parameters in AIC', () => {
  const f = fitUN(long());
  assert.equal(f.converged, true); assert.equal(f.parms, 5);
  near(f.beta[0], REFUN.beta[0], 1e-6, 'beta A'); near(f.beta[1], REFUN.beta[1], 1e-6, 'beta B');
  near(f.tau2[0], REFUN.tau2[0], 1e-5, 'tau2 A'); near(f.tau2[1], REFUN.tau2[1], 1e-5, 'tau2 B');
  near(f.rho[0], REFUN.rho, 1e-5, 'rho'); near(f.logLik, REFUN.logLik, 1e-8, 'logLik'); near(f.AIC, REFUN.AIC, 1e-7, 'AIC');
});

test('crossed-ma struct UN (register row 104): row order of the outcomes does not change the fit', () => {
  const a = fitUN(long()), b = fitUN(long([1, 1], [1, 0]));
  near(b.rho[0], a.rho[0], 1e-8, 'rho'); near(b.logLik, a.logLik, 1e-9, 'logLik');
  // Levels are listed in order of first appearance, so look each one up by name.
  const ia = b.levels.indexOf('A'), ib = b.levels.indexOf('B');
  assert.deepEqual([ia, ib], [1, 0]);
  near(b.beta[ia], a.beta[0], 1e-8, 'beta A'); near(b.beta[ib], a.beta[1], 1e-8, 'beta B');
  near(b.tau2[ia], a.tau2[0], 1e-7, 'tau2 A'); near(b.tau2[ib], a.tau2[1], 1e-7, 'tau2 B');
});

test('crossed-ma struct UN (register rows 5, 6): a common change of units, and a moderate change of one outcome, leave the fit unchanged', () => {
  const a = fitUN(long());
  // Mixed scales six or more orders of magnitude apart (e.g. [1, 1e-6]) are NOT pinned: there
  // the optimiser stops early and the panel shows its "did not bring the gradient below 1e-10"
  // warning. See LANE_C.md.
  for (const c of [[30000, 30000], [1e6, 1e6], [1e-5, 1e-5], [1e-6, 1e-6], [100, 1], [1, 1e-3]]) {
    const f = fitUN(long(c));
    assert.equal(f.converged, true, `converged at ${c}`);
    for (const j of [0, 1]) { near(f.beta[j] / c[j], a.beta[j], 1e-7, `beta at ${c}`); near(f.tau2[j] / c[j] / c[j], a.tau2[j], 1e-6, `tau2 at ${c}`); }
    near(f.rho[0], a.rho[0], 1e-6, `rho at ${c}`);
  }
});
