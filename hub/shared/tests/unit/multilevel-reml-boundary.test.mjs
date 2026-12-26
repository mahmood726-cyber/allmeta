import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { fit } = require('../../../../shared/multilevel-reml.js');

// Synthetic boundary cases: identical effects have zero residual quadratic.
// Adding either positive-semidefinite variance component increases the restricted
// negative log-likelihood, so both estimates are zero (between is fixed for J=1).
for (const [name, variances, singleCluster] of [
  ['equal sampling variances', Array(6).fill(1e12), false],
  ['unequal sampling variances', [1e12, 2e12, 3e12, 4e12, 5e12, 6e12], false],
  ['single cluster', Array(6).fill(1e12), true],
]) {
  test(`exact zero boundary with large ${name}`, () => {
    const rows = variances.map((v, i) => ({
      cluster: String(singleCluster ? 0 : Math.floor(i / 2)), y: 0, v,
    }));
    const result = fit(rows);
    assert.equal(result.sigma2Between, 0, 'between variance');
    assert.equal(result.sigma2Within, 0, 'within variance');
    assert.equal(result.betweenFixed, singleCluster);
    assert.equal(result.mu, 0);
    const info = variances.reduce((sum, v) => sum + 1 / v, 0);
    const se = Math.sqrt(1 / info);
    const logLik = -0.5 * (variances.reduce((sum, v) => sum + Math.log(v), 0)
      + Math.log(info) + (rows.length - 1) * Math.log(2 * Math.PI))
      + 0.5 * Math.log(rows.length);
    assert.ok(Math.abs(result.se - se) <= 1e-12 * se);
    assert.ok(Math.abs(result.logLik - logLik) <= 1e-12);
  });
}
