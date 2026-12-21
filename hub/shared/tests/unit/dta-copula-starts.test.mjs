import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const C = createRequire(import.meta.url)('../../../../dta-glmm/copula.js');
// Synthetic counts from review #1184, not a clinical dataset.
const data = { TP: [0, 1, 9, 10], FN: [10, 9, 1, 0], FP: [1, 10, 0, 9], TN: [9, 0, 10, 1] };

test('heterogeneous beta margins start inside the parameter space', () => {
  const start = C.startValues('beta', data);
  assert.ok(start.slice(0, 4).every(x => x > 0 && x < 1), `start: ${start}`);
  assert.ok(C.negLogLik('beta', 'bvn', start, data) < 1e9);
});

test('a beta moment estimate exactly at one is repaired without changing the feasible margin', () => {
  const d = { TP: [0, 5, 10], FN: [10, 5, 0], TN: [6, 8, 7], FP: [4, 2, 3] };
  const start = C.startValues('beta', d);
  assert.ok(start[2] > 0 && start[2] < 1, `variance factor: ${start[2]}`);
  assert.ok(Math.abs(start[3] - (0.01 / 0.7 / 0.3)) < 1e-12);
});

test('heterogeneous beta/Gaussian data fit instead of falsely reporting no variation', () => {
  const fit = C.fit(data, 'beta', 'bvn');
  assert.equal(fit.k, 4);
  assert.equal(fit.atLimit, false);
  assert.ok(fit.par.slice(0, 4).every(x => x > 0 && x < 1));
  // Base R optimize of the exact beta-binomial independence likelihood gives
  // a feasible seed (gamma=0.678694257110668), not a 15-node accuracy guarantee:
  // -2 * sum(lchoose(10,x) + lbeta(x+a,10-x+a) - lbeta(a,a)),
  // x=c(0,1,9,10), a=0.5*(1/gamma-1): nll=15.5349488463902.
  const independence = C.negLogLik('beta', 'bvn', [0.5, 0.5, 0.678694257110668, 0.678694257110668, 0], data);
  assert.ok(Number.isFinite(fit.negLogLik) && fit.negLogLik <= independence + 1e-6);
  assert.equal(fit.quadrature.converged, false);
  assert.equal(fit.se, null);
  assert.equal(fit.AIC, null);
});
