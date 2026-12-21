import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const S = require('../../../../crossed-ma/struct.js');
const ref = JSON.parse(readFileSync(new URL('../../../../crossed-ma/validate/spatial-reference.json', import.meta.url), 'utf8'));
function plane(struct, translated = false) {
  const d = ref.sets.plane3, regions = [...new Set(d.region)];
  return { yi: d.yi, vi: d.vi, inner: d.site, outer: d.region, struct, method: 'REML',
    coords: d.x.map((x, i) => [x + (translated ? regions.indexOf(d.region[i]) * 1e6 : 0), d.y[i]]) };
}
function near(a, b, what) { assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} vs ${b}`); }

test('SPSPH joint fit is invariant to independent translations of its regions', () => {
  const input = plane('SPSPH', true), original = S.fit(plane('SPSPH')), moved = S.fit(input);
  const gradient = S.logLikAt(input, moved.tau2, moved.rho).gradient;
  assert.equal(moved.converged, true);
  assert.ok(Math.abs(gradient[1]) < 1e-6, `joint convergence with range gradient ${gradient[1]}`);
  near(moved.rho[0], original.rho[0], 'range');
  near(moved.logLik, original.logLik, 'log-likelihood');
  near(moved.se[0], original.se[0], 'SE');
  const reference = ref.cases.find(c => c.id === 'plane3-SPSPH-REML-euclidean-z');
  near(moved.rho[0], reference.exact.rho, 'R optimum range');
  assert.equal(moved.atKink, false, 'SPSPH has a continuous first derivative at the cutoff');
});

test('a fixed-range candidate cannot supply a joint convergence flag after a distant start', () => {
  const input = { ...plane('SPSPH'), start: [0.5, 1e6] };
  const fit = S.fit(input), at = S.logLikAt(input, fit.tau2, fit.rho);
  assert.ok(!fit.converged || Math.abs(at.gradient[1]) < 1e-6,
    `converged=${fit.converged}, range gradient=${at.gradient[1]}`);
  assert.equal(fit.atKink, false);
});

test('SPLIN retains a genuine corner maximum with opposing one-sided slopes', () => {
  const input = { ...plane('SPLIN', true), method: 'ML' }, fit = S.fit(input);
  const original = S.fit({ ...plane('SPLIN'), method: 'ML' });
  assert.equal(fit.converged, true);
  assert.equal(fit.atKink, true);
  near(fit.logLik, original.logLik, 'corner log-likelihood');
  const h = fit.rho[0] * 1e-7;
  const left = S.logLikAt(input, fit.tau2, [fit.rho[0] - h]).gradient[1];
  const right = S.logLikAt(input, fit.tau2, [fit.rho[0] + h]).gradient[1];
  assert.ok(left >= -1e-6 && right <= 1e-6, `corner slopes ${left}, ${right}`);
});
