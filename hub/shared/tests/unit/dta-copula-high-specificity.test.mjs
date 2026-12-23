import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-glmm/copula.js');
// Synthetic review input, not research data.
const TP = [50, 57, 64, 71, 78, 85, 52, 59, 66, 73];
const TN = [100, 100, 100, 100, 100, 100, 100, 100, 100, 70];
const data = { TP, TN, FN: TP.map(x => 100 - x), FP: TN.map(x => 100 - x) };

test('beta quantile converges near one even when the probability is below one half', () => {
  // Independently checked with base R 4.6.0 qbeta.
  const actual = C.qbeta(.3876499072700903, 2.3100000000000005, .02333333333333333);
  assert.ok(Math.abs(actual - .9999999997691595) <= Number.EPSILON);
  // Analytic Beta(1,b) inverse exercises near-one roots and endpoint rounding.
  for (const b of [.1, .02, .005]) {
    const expected = -Math.expm1(Math.log1p(-.4) / b);
    assert.ok(Math.abs(C.qbeta(.4, 1, b) - expected) <= Number.EPSILON);
  }
});

test('high-specificity beta/Gaussian starting likelihood agrees with base R', () => {
  const actual = C.negLogLik('beta', 'bvn', C.startValues('beta', data), data);
  assert.ok(Math.abs(actual - 46.7990744116761) < 1e-8, `NLL ${actual}`);
});

for (const copies of [1, 2, 3]) test(`high-specificity beta/Gaussian fit returns estimates for ${copies * 10} studies`, () => {
  const d = Object.fromEntries(Object.entries(data).map(([key, values]) => [key, Array(copies).fill(values).flat()]));
  const fit = C.fit(d, 'beta', 'bvn');
  assert.equal(fit.k, copies * 10);
  assert.ok(fit.par.every(Number.isFinite));
  assert.ok(Number.isFinite(fit.negLogLik));
  assert.ok(fit.negLogLik < copies * 46.7990744116761);
  assert.ok(Math.abs(fit.negLogLik - C.negLogLik('beta', 'bvn', fit.par, d)) < 1e-10);
});
