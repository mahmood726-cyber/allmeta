'use strict';
// Small-sample intervals for the pooled means (validation/multivariate-few-studies/refined.js). Reference values: metafor 5.2-1
// rma.mv(y, V, mods = ~ 0 + o, random = ~ o | s, struct = "UN"), H2 and Jackson-Riley limits computed from that fit in R.
const test = require('node:test'), assert = require('node:assert/strict');
const R = require('../../../validation/multivariate-few-studies/refined.js');
const y1 = [.47, .20, .40, .26, .56], y2 = [-.32, -.60, -.12, -.31, -.39], v1 = [.0075, .0057, .0021, .0029, .0148];
const v2 = [.0077, .0008, .0014, .0015, .0304], cv = [.0030, .0009, .0007, .0009, .0072];
const rows = y1.map((y, i) => ({ y: [y, y2[i]], v: [v1[i], v2[i]], cov: cv[i] }));
const fit = { G: [[0.0117330250706, 0.0119159628638], [0.0119159628638, 0.0326513321956]] };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);

test('scaling factor, Jackson-Riley limits and the unscaled fit equal R', () => {
  const r = R.compute(rows, fit, 95);
  assert.equal(r.status, 'ok'); near(r.H2, 1.02973059876, 1e-7);
  near(r.refined.means[0].est, 0.353428169946, 1e-8); near(r.refined.means[1].est, -0.339215179200, 1e-8);
  near(r.refined.means[0].lower, 0.215720460149, 1e-7); near(r.refined.means[0].upper, 0.491135879744, 1e-7);
  near(r.refined.means[1].lower, -0.544916055033, 1e-7); near(r.refined.means[1].upper, -0.133514303366, 1e-7);
  near(r.study.means[0].se ** 2, 0.00346316137942, 1e-9); near(r.study.means[1].se ** 2, 0.00772731292980, 1e-9);
  near(r.study.difference.se ** 2, 0.00346316137942 + 0.00772731292980 - 2 * 0.00282892875421, 1e-9);
  assert.deepEqual([r.refined.df, r.study.df], [8, 4]);
});
test('the joint F statistic equals metafor, and scales with H2', () => {
  const r = R.compute(rows, fit, 95);
  near(r.study.joint.F, 54.430790669732730, 1e-4);
  near(r.refined.joint.F, r.study.joint.F / r.H2, 1e-9);
  near(Math.pow(1 + 2 * r.study.joint.F / 8, -4), 0.000021962051868, 1e-9);      // F(2, 8) upper tail, metafor's p with dfs = "contain"
});
test('refusals', () => {
  assert.equal(R.compute(rows, fit, 0).status, 'refused');
  assert.equal(R.compute(rows.slice(0, 1), fit, 95).status, 'refused');
  assert.equal(R.compute(rows.map((r) => ({ ...r, y: [1, 2] })), fit, 95).status, 'refused');
  assert.equal(R.compute(rows, { G: [[-1, 0], [0, 0]] }, 95).status, 'refused');
});
