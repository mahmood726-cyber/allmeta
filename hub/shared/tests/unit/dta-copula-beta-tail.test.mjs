import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-glmm/copula.js');

test('beta quantiles preserve small roots even above the probability median', () => {
  // Beta(a, 1) has the exact inverse CDF p ** (1/a).
  for (const [p, a] of [[.6, .01], [.9, .001], [.99, .0001], [.4, .01]]) {
    const expected = p ** (1 / a);
    const actual = C.qbeta(p, a, 1);
    assert.ok(Math.abs(actual / expected - 1) < 1e-9,
      `qbeta(${p}, ${a}, 1): ${actual} vs ${expected}`);
  }
});

test('beta/Gaussian likelihood with small shape parameters agrees with base R', () => {
  // Synthetic counts, not research data. Independent base R 4.6.0:
  // eigen-derived 15x15 Gauss-Legendre rule, qnorm/pnorm for Gaussian
  // conditional probabilities, qbeta and dbinom(log=TRUE), log-sum-exp.
  const data = { TP: [1, 5, 10], FN: [99, 95, 90], TN: [1, 5, 10], FP: [99, 95, 90] };
  const actual = C.negLogLik('beta', 'bvn', [.001, .001, .9, .9, .9], data);
  const expected = 795.1988175336121;
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} vs ${expected}`);
});
