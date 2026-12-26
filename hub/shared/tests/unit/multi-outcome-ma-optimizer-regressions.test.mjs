import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../../shared/ma-core.js');
const M = require('../../../../shared/multi-outcome-ma.js');
const { cases } = JSON.parse(readFileSync(new URL('./multi-outcome-ma-optimizer-regressions.json', import.meta.url), 'utf8'));

test('K-variate: a singular trial step does not abort a valid four-outcome fit', () => {
  const c = cases.find(c => c.name === 'error-11');
  const f = M.fitKvariate(c.studies, c.K);
  assert.equal(f.ok, true);
  assert.ok(f.mu.every(Number.isFinite) && f.se.every(x => Number.isFinite(x) && x > 0));
  assert.ok(f.neg2LogLikR <= c.base.neg2LogLikR + 1e-6);
});

test('K-variate: compare completed starts and preserve the old single-start solution', () => {
  const c = cases.find(c => c.name === 'regression-54');
  // Evaluate the archived base covariance using the current likelihood, not a rounded claim.
  const ref = M._replLogLik(c.studies, c.base.Sigma_RE, M._muGivenSigma(c.studies, c.base.Sigma_RE, c.K).mu);
  assert.ok(Math.abs(ref - c.base.neg2LogLikR) < 1e-10);
  const f = M.fitKvariate(c.studies, c.K);
  assert.ok(f.neg2LogLikR <= ref + 1e-6, `objective ${f.neg2LogLikR} exceeds base ${ref}`);
  c.base.mu.forEach((mu, k) => assert.ok(Math.abs(f.mu[k] - mu) < 1e-6, `mu${k + 1}`));
  const order = [1, 0, 2];
  const permuted = c.studies.map(s => ({
    y: order.map(k => s.y[k]), se: order.map(k => s.se[k]),
    V: order.map(i => order.map(j => s.V[i][j])),
  }));
  const p = M.fitKvariate(permuted, c.K);
  assert.ok(Math.abs(p.neg2LogLikR - f.neg2LogLikR) < 1e-6);
  order.forEach((k, i) => assert.ok(Math.abs(p.mu[i] - f.mu[k]) < 1e-6));
});
