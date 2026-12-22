import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../../../../heterogeneity/tau2-more-panel.js');
const H = require('../../../../shared/heterogeneity-ci.js');

// Synthetic symmetric inputs: Q(tau2) = k / (1 + tau2), so the PMM root is exact.
// References generated offline with R 4.6.0 stats::qchisq:
// options(digits=17); for (k in c(20000,50000)) print(qchisq(c(.025,.5,.975), k-1))
const cases = [
  { k: 20000, quantiles: [19608.914734548089, 19998.333337284294, 20392.873849970681] },
  { k: 50000, quantiles: [49381.107641277980, 49998.333334913637, 50620.680959586643] }
];

for (const { k, quantiles } of cases) {
  test(`PMM with ${k} studies matches the analytic root using R's median`, () => {
    const yi = Array.from({ length: k }, (_, i) => i % 2 ? 1 : -1);
    const actual = P.estimate(yi, Array(k).fill(1), 'PMM').tau2;
    const expected = k / quantiles[1] - 1;
    assert.ok(actual > 0, 'the positive PMM root must not be clamped to zero');
    assert.ok(Math.abs(actual / expected - 1) <= 1e-6,
      `tau2=${actual}, expected=${expected}`);
  });

  test(`chi-square quantiles with df=${k - 1} match R in both tails and at the median`, () => {
    for (const [i, p] of [.025, .5, .975].entries()) {
      const actual = H.chiSqQuantile(p, k - 1);
      assert.ok(Math.abs(actual - quantiles[i]) <= 1e-7,
        `p=${p}: quantile=${actual}, R=${quantiles[i]}`);
      assert.ok(Math.abs(H.chiSqCDF(quantiles[i], k - 1) - p) <= 1e-9,
        `CDF at R quantile, p=${p}`);
    }
  });
}

test('an exhausted gamma series refuses instead of returning its partial sum', () => {
  assert.throws(() => H.chiSqCDF(2e12, 2e12),
    { name: 'RangeError', message: /gamma.*converge/i });
});
