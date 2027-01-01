// Found by the live R comparison (validation/class4, PR for the class-4 pages): with fewer studies than
// coefficients the per-coefficient Q tests have negative degrees of freedom (2 studies, 4-knot spline:
// df = 2 - 3 = -1). dosresmeta::qtest returns NA there (pchisq with df < 0 is NaN). The page returned
// pchisqUpper(Q, -1) from a series that is not defined for a negative shape: 0.057, 0.108 and, for one
// coefficient, 3.06, which is not a probability. Synthetic data (seeded generator of validation/class4/inputs.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
req('../../../../shared/ma-core.js');
const D = req('../../../../shared/dose-response.js');
const rows = (id, t) => ({ id, rows: t.map(([dose, cases, n, logrr, se]) => ({ dose, cases, n, logrr, se, type: 'cc' })) });
const studies = [
  rows('s1', [[0, 61, 1126, 0, null], [0.9545136544118279, 85, 1428, 0.09984627393729316, 0.17274755361387206], [2.012478204879303, 71, 1212, 0.082875741149454, 0.1797034807416434], [2.8591440864884916, 142, 1717, 0.45367272031174144, 0.15814418710514924]]),
  rows('s2', [[0, 62, 1453, 0, null], [1.02645183445274, 55, 1052, 0.21322622214898382, 0.18982298788062335], [2.146196791429126, 43, 680, 0.41507426699975036, 0.20414115749949122], [3.0764919549689287, 82, 897, 0.8141749409017418, 0.17398291679150008], [4.497631678395092, 58, 682, 0.734936449055343, 0.1889229550158921]]),
];
test('Q test p-values: negative degrees of freedom give no p-value, every reported p is a probability', () => {
  const r = D.fitDR(studies, { model: 'rcs', knots: 4, covariance: 'gl', proc: '2stage', method: 'reml' });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.qtest.df, [3, -1, -1, -1]);
  r.qtest.p.forEach((p, i) => {
    if (r.qtest.df[i] < 0) assert.ok(Number.isNaN(p), `df ${r.qtest.df[i]}: p must be NaN, got ${p}`);
    else assert.ok(p >= 0 && p <= 1, `p ${p} outside [0, 1]`);
  });
});
test('pchisqUpper follows R: df < 0 is NaN, df = 0 is a point mass at 0', () => {
  const P = D._internal.pchisqUpper;
  assert.ok(Number.isNaN(P(2, -1)));
  assert.equal(P(2, 0), 0);
  assert.equal(P(0, 0), 1);
  assert.ok(Math.abs(P(3.84145882069412, 1) - 0.05) < 1e-12);
});
