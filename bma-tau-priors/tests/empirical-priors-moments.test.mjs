import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../empirical-priors.js');
const B = require('../../shared/bma-tau.js');

test('Rhodes BMA adapter retains the finite borderline second moment at three studies', () => {
  const prior = E.asBmaPrior(E.rhodes());
  // Constructed numerical input; independent base-R integration with the
  // remaining log-t survival tail gives 0.705860370161222 for the SD of mu.
  const fit = B.fitModel([0.1, 0.15, 1.6], [0.01, 0.02, 0.015], prior);
  assert.equal(fit.ok, true);
  assert.ok(Math.abs(fit.sePost - 0.705860370161222) < 1e-9, String(fit.sePost));
  assert.equal(B.posteriorVarianceFinite(3, prior), true);
  assert.equal(B.posteriorVarianceFinite(2, prior), false);
  assert.equal(B.fitModel([0.1, 0.15], [0.01, 0.02], prior).sePost, Infinity);
  // Pure power tails and a non-integrable logarithmic boundary stay infinite.
  assert.equal(B.posteriorVarianceFinite(3, { tail: 1 }), false);
  assert.equal(B.posteriorVarianceFinite(3, { tail: 1, logTail: 1 }), false);
  assert.equal(B.posteriorVarianceFinite(2, B.halfCauchy(0.5)), false);
  assert.equal(B.posteriorVarianceFinite(4, { tail: 1 }), true);
  assert.equal(B.posteriorVarianceFinite(2, E.asBmaPrior(E.turner())), true);
});

test('empirical posterior uncertainty survives an effect shift with extreme precision', () => {
  const v = Array(8).fill(1e-18), prior = E.rhodes();
  const zero = E.posterior(Array(8).fill(0), v, prior);
  const shifted = E.posterior(Array(8).fill(1), v, prior);
  // Equal-effect likelihood is proportional to (v + tau^2)^(-7/2).
  // Independent base-R integration gives this positive conditional-mixture SD.
  const expected = 3.628041689675428e-10;
  assert.ok(Math.abs(shifted.mu.sd / expected - 1) < 1e-6, String(shifted.mu.sd));
  for (const name of ['mu', 'theta']) {
    assert.ok(Math.abs(shifted[name].sd / zero[name].sd - 1) < 1e-6, name);
  }
  assert.ok(Math.abs(shifted.mu.mean - 1) < 1e-14);
});
