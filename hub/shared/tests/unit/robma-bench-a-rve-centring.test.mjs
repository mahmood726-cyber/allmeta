// allmeta vs RoBMA 5.0.0 fault register, lane A: rve-meta "Centre predictors at their means".
// RoBMA fault F1: predictors are centred and the intercept is then dropped or misreported, with no warning.
// allmeta analogue: rve-meta is the one page in this lane with a user-facing centring switch. Required: the model
// always keeps its intercept; slopes, their SEs, df and tau2 do not change with the switch; the centred intercept is
// the raw intercept moved to the predictor means (b0 + sum b_j mean_j), is labelled as such in the table, the notes
// and the R script; and a design that is singular without centring stays refused with it.
// Result on unmodified main: the fault is NOT shown on the inputs below (pinned here).
// Reference numbers (beta_raw / beta_centred below): numpy, solve((X'WX), X'Wy) on the raw and on the mean-centred
// design with the working weights written out from their definition, CORR w = 1/(k_j (mean v_j + tau2)) and
// HIER w = 1/(v + tau2 + omega2), at the page's own tau2 / omega2 (those estimators are pinned against robumeta by
// b2-rve-meta-*.test.mjs and rve-hier-r-validation.test.mjs; robumeta itself was not available to this audit).
// Data: 21 simulated effects in 9 clusters (1 to 4 per cluster), predictors year (~2012), dose (~4.6) and a 0/1 dummy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const RVE = require('../../../../shared/rve.js');
const E = require('../../../../shared/rve-extras.js');

const RAW = [['T1', 0.2339, 0.0859, 2009, 4.66, 1], ['T1', 0.9898, 0.0382, 2009, 6.89, 1], ['T1', 0.5175, 0.0425, 2009, 4.18, 1], ['T2', 0.0656, 0.0581, 2017, 5.02, 0],
  ['T3', -0.2429, 0.0769, 2013, 3.9, 0], ['T3', 0.0648, 0.024, 2013, 2.94, 0], ['T3', 0.1197, 0.0463, 2013, 4.83, 0], ['T3', 0.2329, 0.0459, 2013, 4.35, 0],
  ['T4', 0.6408, 0.0881, 2013, 5.34, 1], ['T4', 0.6442, 0.0297, 2013, 4.07, 1], ['T5', 0.8738, 0.0629, 2000, 5.16, 0], ['T5', 1.3831, 0.0575, 2000, 5.78, 0],
  ['T6', -0.0074, 0.0216, 2018, 3.3, 0], ['T6', -0.6376, 0.0935, 2018, 5.29, 0], ['T6', 0.0044, 0.0276, 2018, 3.29, 0], ['T7', 0.4065, 0.0839, 2006, 5.35, 1],
  ['T8', 0.5317, 0.0534, 2009, 4.67, 0], ['T8', 0.3637, 0.041, 2009, 4.28, 0], ['T9', -0.2748, 0.0439, 2017, 4.49, 0], ['T9', -0.3443, 0.086, 2017, 3.91, 0], ['T9', -0.0788, 0.0944, 2017, 3.92, 0]];
const rows = RAW.map(([cluster, yi, vi, ...x]) => ({ cluster, yi, vi, X: [1, ...x] }));
const REF = {
  means: [2011.952380952381, 4.553333333333334, 0.2857142857142857],
  CORR: { beta_raw: [119.33827643633349, -0.05934495258869545, 0.06462125773957643, 0.14418954852296129], beta_centred: [0.2744969187725744, -0.059344952590986676, 0.06462125773261278, 0.14418954852069388] },
  HIER: { beta_raw: [121.30155101838932, -0.060286227175380964, 0.050231514919601546, 0.2467427176227519], beta_centred: [0.3077514648333401, -0.06028622717853806, 0.05023151491139472, 0.2467427176204696] },
};
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: page ${a}, reference ${b}`);
const fitOf = (model, r) => (model === 'CORR' ? RVE.fitCORR(r, { rho: 0.8 }) : RVE.fitHIER(r));

for (const model of ['CORR', 'HIER']) {
  test(`F1 rve-meta ${model}: centring changes only the intercept; slopes, SEs, df and tau2 are the same`, () => {
    const raw = fitOf(model, rows), c = E.centreRows(rows), cen = fitOf(model, c.rows);
    c.means.forEach((m, j) => close(m, REF.means[j], 1e-12, 'predictor mean ' + j));
    raw.beta.forEach((b, j) => close(b, REF[model].beta_raw[j], 1e-8, 'raw beta ' + j));
    cen.beta.forEach((b, j) => close(b, REF[model].beta_centred[j], 1e-9, 'centred beta ' + j));
    for (let j = 1; j < 4; j++) { close(cen.beta[j], raw.beta[j], 1e-9, 'slope ' + j); close(cen.se_robust[j], raw.se_robust[j], 1e-8, 'SE ' + j); close(cen.df[j], raw.df[j], 1e-8, 'df ' + j); }
    close(cen.tau2, raw.tau2, 1e-8, 'tau2');
    if (model === 'HIER') close(cen.omega2, raw.omega2, 1e-7, 'omega2');
    // the centred intercept is the raw fit evaluated at the predictor means, with the matching SE from the raw covariance
    const at = [1, ...c.means];
    close(cen.beta[0], at.reduce((s, a, j) => s + a * raw.beta[j], 0), 1e-8, 'intercept at the means');
    let v = 0; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) v += at[a] * raw.cov_robust[a][b] * at[b];
    close(cen.se_robust[0], Math.sqrt(v), 1e-6, 'SE of the intercept at the means');
    assert.ok(Math.abs(raw.beta[0] - cen.beta[0]) > 100, 'raw intercept (effect at year 0) and centred intercept are very different numbers');
  });
}

test('F1 rve-meta: the centred intercept is named as the effect at the predictor means everywhere it is shown', () => {
  assert.deepEqual(E.coefficientNames(['year', 'dose', 'd'], 4, false), ['(intercept)', 'year', 'dose', 'd']);
  assert.deepEqual(E.coefficientNames(['year', 'dose', 'd'], 4, true), ['(intercept: effect at predictor means)', 'year', 'dose', 'd']);
  assert.deepEqual(E.coefficientNames([], 1, true), ['(intercept)'], 'no predictors: nothing is centred');
  const r = E.toRScript({ rows, names: ['year', 'dose', 'd'], rho: 0.8, model: 'CORR', centred: true, version: 't', generated: 't' });
  assert.match(r, /d\$year_c <- d\$year - mean\(d\$year\)/);
  assert.match(r, /robu\(yi ~ year_c \+ dose_c \+ \w+_c, data = d/);                 // an intercept formula on the centred columns
  assert.doesNotMatch(r, /~ *0 *\+|- *1\b/);
  const u = E.toRScript({ rows, names: ['year', 'dose', 'd'], rho: 0.8, model: 'CORR', centred: false, version: 't', generated: 't' });
  assert.doesNotMatch(u, /_c\b/);
});

test('F1/F3 rve-meta: a singular design is refused with and without centring (centring never makes it "fit")', () => {
  const designs = { 'constant column': (x) => [1, 2], 'a dummy for every level': (x) => [1, x[3], 1 - x[3]], 'collinear': (x) => [1, x[2], 2 * x[2] + 1] };
  for (const [name, mk] of Object.entries(designs)) {
    const r = rows.map((q) => ({ cluster: q.cluster, yi: q.yi, vi: q.vi, X: mk(q.X) }));
    assert.throws(() => RVE.fitCORR(r, { rho: 0.8 }), /singular/, name + ', raw');
    assert.throws(() => RVE.fitCORR(E.centreRows(r).rows, { rho: 0.8 }), /singular/, name + ', centred');
  }
});
