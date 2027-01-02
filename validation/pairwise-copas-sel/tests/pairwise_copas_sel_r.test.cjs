'use strict';
// Pairwiseai Copas / fixed-weight selection / CR2 against R, pinned. Data: validation/pairwise-copas-sel/gen_data.py (seed 20261231),
// R 4.6.0, metafor 5.2.1 (selmodel, ML, rel.tol 1e-14), metasens 1.5.3 (copas), clubSandwich 0.7.1 (vcovCR CR2 + Satterthwaite), as
// printed by the validation-pairwise-copas-sel workflow. Each value was different on main before this change (see the PR).
const test = require('node:test');
const assert = require('node:assert/strict');
const { get } = require('./../load_page.cjs');
const K5 = { y: [0.2036, 1.1001, 0.5199, 0.233, 0.3669], v: [0.08991, 0.099393, 0.010567, 0.013207, 0.031122] };
const K8 = { y: [0.3098, 0.7208, 0.1146, 0.5101, 0.5508, 0.5647, 0.2759, 0.4787], v: [0.007212, 0.0384, 0.141569, 0.033012, 0.118024, 0.110399, 0.063214, 0.045047] };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), what + ': page ' + a + ' vs R ' + b);

test('fixed-weight step selection model equals metafor::selmodel(stepfun, delta fixed, two.sided) (k = 5)', () => {
  const r = get('selectionModel')(K5.y, K5.v, 'step');
  near(r.adjusted.theta, 0.38092067, 1e-5, 'theta'); near(r.adjusted.se, 0.096470637, 1e-5, 'se');
});
test('fixed-weight step selection model equals metafor::selmodel (k = 8, tau2 at its bound)', () => {
  const r = get('selectionModel')(K8.y, K8.v, 'step');
  near(r.adjusted.theta, 0.36700188, 1e-5, 'theta'); near(r.adjusted.se, 0.063419742, 1e-5, 'se');
});
test('one-step fixed-weight model equals metafor::selmodel(stepfun, steps = c(.05, 1), delta = c(1, .5))', () => {
  const r = get('selectionModel')(K5.y, K5.v, 'beta');
  near(r.adjusted.theta, 0.38465083, 1e-5, 'theta'); near(r.adjusted.se, 0.093837509, 1e-5, 'se');
});
test('Copas adjusted estimate and SE equal metasens::copas (tolerances as copas/tests: 1e-4, SE 1e-3)', () => {
  const r = get('copasSelectionModelAdjusted')(K5.y, K5.v);
  assert.equal(r.success, true);
  near(r.theta_adj, 0.41633425, 1e-4, 'TE.adjust'); near(r.se_adj, 0.086352486, 1e-3, 'seTE.adjust');
  near(r.theta_unadj, 0.42599446, 1e-6, 'REML start');
});
test('CR2 equals clubSandwich vcovCR(lm(y ~ 1, weights = 1 / v), type = "CR2", target = v) + Satterthwaite coef_test, one effect per cluster and clusters of 2 and 3', () => {
  const cr2 = get('clubSandwichCR2'), w = K5.v.map(x => 1 / x), W = w.reduce((a, b) => a + b, 0), th = w.reduce((a, x, i) => a + x * K5.y[i], 0) / W;
  const cases = [[[0, 1, 2, 3, 4], 0.1016529816, 2.200761858, 0.04762986569], [[0, 0, 1, 1, 2], 0.04044870821, 1.289565611, 0.03453567881], [[0, 0, 0, 1, 1], 0.1334948195, 1.006888451, 0.1984846136]];
  for (const [cl, se, df, p] of cases) {
    const r = cr2(K5.y, K5.v, cl, th);
    near(r.se_robust_CR2, se, 1e-6, 'se ' + cl); near(r.df, df, 1e-6, 'df ' + cl); near(r.pValue, p, 1e-6, 'p ' + cl);
  }
});
