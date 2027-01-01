// H023: adjacent-contrast inversion loses precision or suppresses a valid test.
// R reference uses weighted residual Q and the independent closed form.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../../shared/ma-core.js');
const Q = require('../../../../shared/quantile-ma-v1.js');
const ref = JSON.parse(readFileSync(new URL('./quantile-ma-wald-h023-reference.json', import.meta.url), 'utf8'));

for (const c of ref.cases) {
  test(`H023: ${c.name} retains the diagonal-covariance Wald test`, () => {
    const r = Q.analyze(c.input);
    assert.equal(r.ok, true);
    assert.ok(r.wald, 'all three pooled quantiles are available');
    assert.ok(Math.abs(r.wald.statistic - c.wald.statistic) <= 1e-6,
      `W=${r.wald.statistic}, R=${c.wald.statistic}`);
    assert.equal(r.wald.df, c.wald.df);
    // Relative check prevents a zero or grossly wrong tiny p from passing.
    assert.ok(Math.abs(r.wald.p / c.wald.p - 1) <= 1e-6,
      `p=${r.wald.p}, R=${c.wald.p}`);
    r.profile.forEach((p, i) => {
      assert.equal(p.est, c.input.studies[0].est[i]);
      assert.ok(Math.abs(p.waldSe ** 2 / c.pooledVariances[i] - 1) <= 1e-6);
      assert.ok(Math.abs(p.se / p.waldSe - 1) < 1e-12, 'identical effects retain floored HKSJ variance');
      assert.equal(p.tau2, 0);
      assert.equal(p.i2, 0);
      assert.equal(p.k, 2);
    });
  });
}
