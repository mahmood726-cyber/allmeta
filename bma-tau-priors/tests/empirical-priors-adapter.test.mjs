import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../empirical-priors.js');
const B = require('../../shared/bma-tau.js');

test('Rhodes BMA adapter preserves the unbounded density at the zero boundary', () => {
  const p = E.rhodes(), prior = E.asBmaPrior(p);
  assert.equal(E.density(p, 0), Infinity);
  assert.equal(E.density(p, 0, true), Infinity);
  assert.equal(prior.tauDensity(0), Infinity);
  assert.equal(prior(0), Infinity);
  assert.equal(prior(-1), 0);
  assert.equal(prior.tauDensity(-1), 0);
});

test('Rhodes BMA posterior mode is zero even when an interior local maximum exists', () => {
  // Constructed numerical input, not a research dataset. The log-t density
  // on tau^2 diverges at zero, where the integrated likelihood is positive.
  const y = [0.1, 0.15, 1.6], v = [0.01, 0.02, 0.015];
  const prior = E.asBmaPrior(E.rhodes());
  const fit = B.fitModel(y, v, prior);
  assert.equal(fit.ok, true);
  assert.equal(fit.tau2_post_mode, 0);
  const averaged = B.fit(y, v, [{ name: 'Rhodes', prior }]);
  assert.equal(averaged.ok, true);
  assert.equal(averaged.perModel[0].tau2_mode, 0);
});

test('Turner adapter retains zero boundary density and an interior posterior mode', () => {
  const p = E.turner(), prior = E.asBmaPrior(p);
  assert.equal(E.density(p, 0), 0);
  assert.equal(E.density(p, 0, true), -Infinity);
  assert.equal(prior.tauDensity(0), 0);
  assert.equal(prior(0), 0);
  const fit = B.fitModel([0.1, 0.15, 1.6], [0.01, 0.02, 0.015], prior);
  assert.equal(fit.ok, true);
  assert.ok(Number.isFinite(fit.tau2_post_mode) && fit.tau2_post_mode > 0);
});
