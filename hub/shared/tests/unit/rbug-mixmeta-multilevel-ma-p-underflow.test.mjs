// mixmeta 1.2.2 register row 24 (very small p-values printed as 0), checked on the multilevel-ma panels.
// The likelihood panel printed "Two-sided p-value: 0" and the CHE panel "0.00e+0" when the p-value is below
// the smallest positive double (|z| above about 38.5; here z = 84.9, true p about 1e-1568). A p-value is never
// 0, so both now print a bound. At z = 30 (p = 9.8e-198, R: 2 * pnorm(-30) = 9.813e-198) the value itself is
// printed, as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../../multilevel-ma/plus-engine.js');
const L = require('../../../../multilevel-ma/likelihood-panel.js');
const CHE = require('../../../../multilevel-ma/che-engine.js');

const rows = (se) => [['a', 3.0], ['a', 3.1], ['b', 2.9], ['b', 3.0], ['c', 3.05], ['c', 2.95], ['d', 3.0], ['d', 3.02]]
  .map(([cluster, y]) => ({ cluster, study: cluster, y, te: y, v: se * se, se }));

test('likelihood panel: a p-value that underflows is printed as a bound, not as 0', () => {
  const r = L.fit(rows(0.1), { method: 'REML' });
  assert.ok(Math.abs(r.statistic - 84.9235) < 1e-3, `z ${r.statistic}`);
  assert.equal(r.p, 0);                                  // the stored double
  const shown = Object.fromEntries(L.quantities(r).map((q) => [q.key, L.display(q.key, q.value)]));
  assert.equal(shown.p, '< 1e-300');
  assert.notEqual(shown.p, '0');
  // quantities that really are 0 still print 0 (variance estimates on the boundary, the LRT statistic)
  assert.equal(L.display('sigma2.between', 0), '0');
  assert.equal(L.display('between.lrt', 0), '0');
});

test('likelihood panel: z = 30 prints the value (9.81e-198), unchanged', () => {
  const r = L.fit(rows(0.2830247), { method: 'REML' });
  assert.ok(Math.abs(r.statistic - 30) < 0.01, `z ${r.statistic}`);
  assert.ok(r.p > 1e-200 && r.p < 1e-195, `p ${r.p}`);
  assert.match(L.display('p', r.p), /^\d\.\d+e-19[5-9]$/);
});

test('CHE panel: model-based p that underflows is printed as a bound; small p-values keep their value', () => {
  const r = CHE.fit(rows(0.1), { rho: 0.6, model: 'CHE', method: 'REML' });
  assert.equal(r.modelBased.p, 0);
  assert.equal(CHE.formatP(r.modelBased.p), '< 1e-300');
  assert.equal(CHE.formatP(7.08e-7), '7.08e-7');
  assert.equal(CHE.formatP(0.03456789), '0.03457');
  assert.equal(CHE.formatP(NaN), 'NaN');
});
