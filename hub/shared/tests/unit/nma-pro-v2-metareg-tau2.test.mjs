// nma-pro-v2 meta-regression: the residual between-study variance was always 0 (it started at 0 and was only multiplied), so every
// run was a fixed-effect regression. In network b below the slope had p = 0.00002; metafor gives 0.11.
// Reference: R, metafor 4.8: rma(y, v, mods = ~ I(x - mean(x)), method = m); tau2 without x: rma(y, v, method = m).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro } from './helpers/nma-pro-vm.mjs';

const M = loadNmaPro()('NetworkMetaRegression');
const rows = ([y, v, x]) => y.map((yi, i) => ({ name: 'S' + i, treatment1: 'A', treatment2: 'B', yi, vi: v[i], year: x[i] }));
const DATA = {
  a: [[-.8, -.3, -.55, .1, -.9, .2, -.4], [.04, .02, .09, .03, .05, .06, .01], [1999, 2003, 2008, 2011, 2014, 2018, 2022]],
  b: [[.5, .1, -.2, 1.4], [.01, .02, .015, .03], [.3, .4, .45, .8]],
  c: [[.2, .25, .18, .3, .22], [.1, .12, .09, .2, .15], [50, 55, 61, 64, 70]],
};
// data, method, tau2, tau2 without x, effect at the mean, slope, SE, p
const R = [
  ['a', 'REML', 0.1419654745, 0.1213558457, -0.3750686401, 0.0158049884, 0.0208052579, 0.4474559431],
  ['a', 'DL', 0.1346751689, 0.0896309524, -0.3749483525, 0.0157042855, 0.0203521089, 0.4403339585],
  ['a', 'PM', 0.1409030650, 0.1277965480, -0.3750515958, 0.0157908291, 0.0207398635, 0.4464326678],
  ['b', 'REML', 0.2994141084, 0.4525670894, 0.4502200856, 2.3815111127, 1.5104506589, 0.1148670762],
  ['b', 'DL', 0.3329696133, 0.3335000000, 0.4501986093, 2.3846627992, 1.5868318621, 0.1328951976],
  ['b', 'PM', 0.2975378055, 0.4586282491, 0.4502214244, 2.3813148365, 1.5060652175, 0.1138437722],
  ['b', 'FE', 0, 0, 0.4557557118, 1.6836555360, 0.3977087276, 0.0000230196],
  ['c', 'REML', 0, 0, 0.2211983806, 0.0009959514, 0.0228261917, 0.9651977779],
];

test('meta-regression equals metafor for each estimator the page offers', () => {
  for (const [d, estimator, tau2, tau2Null, mid, slope, se, p] of R) {
    const r = M.analyze(rows(DATA[d]), 'year', { estimator });
    for (const [name, got, want] of [['tau2', r.tau2, tau2], ['tau2 without x', r.tau2Null, tau2Null], ['mean effect', r.intercept, mid], ['slope', r.slope, slope], ['SE', r.slopeSE, se], ['p', r.slopePValue, p]])
      assert.ok(Math.abs(got - want) < 1e-7, `${d} ${estimator} ${name}: page ${got}, R ${want}`);
  }
  assert.ok(Math.abs(M.analyze(rows(DATA.b), 'year', {}).R2 - 33.84094) < 1e-4); // was fixed at 0
  assert.equal(M.analyze(rows(DATA.c), 'year', {}).R2, null); // nothing to explain
});

test('the result does not depend on the unit of the covariate or of the effect', () => {
  const [y, v, x] = DATA.a, base = M.analyze(rows(DATA.a), 'year', {});
  const r = M.analyze(rows([y.map(q => q * 1e5), v.map(q => q * 1e10), x.map(q => q / 1e4)]), 'year', {});
  assert.ok(Math.abs(r.slopePValue - base.slopePValue) < 1e-7);
  assert.ok(Math.abs(r.tau2 / 1e10 - base.tau2) < 1e-7);
});

test('no line is fitted without a usable covariate', () => {
  const d = rows(DATA.a);
  assert.equal(M.analyze(d.map(s => ({ ...s, year: 2010 })), 'year', {}).applicable, false);
  assert.equal(M.analyze(d.map((s, i) => (i ? s : { ...s, year: '' })), 'year', {}).applicable, false); // a blank was read as 0
  assert.equal(M.analyze(d.slice(0, 2), 'year', {}).applicable, false);
});
