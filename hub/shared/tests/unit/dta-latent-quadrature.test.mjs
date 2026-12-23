import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const L = require('../../../../dta-glmm/latent.js');
const ref = JSON.parse(readFileSync(new URL('../../../../dta-glmm/validate/latent-class-reference.json', import.meta.url), 'utf8'));
// Numerical stress case, not new clinical data: multiply the saved Pap counts by ten.
const scaled = Object.fromEntries(Object.entries(ref.data).map(([k, v]) => [k, v.map(x => 10 * x)]));

test('scaled Pap counts require converged quadrature for estimates and Hessian SEs', () => {
  const fit = L.fit(scaled, 'norm', 1);
  // Independent R refits reported in the PR review, agreeing at 800 and 1600 nodes.
  assert.ok(Math.abs(fit.estimates[0] - 0.595948) < 1e-4, `prevalence ${fit.estimates[0]}`);
  assert.ok(fit.se && Math.abs(fit.se[0] - 0.065315) < 1e-4, `SE ${fit.se?.[0]}`);
  const high = -L.negLogLik('norm', 1, fit.par, scaled, 'stable', null, 4001);
  assert.ok(Math.abs(fit.logLik - high) < 1e-5, `${fit.logLik} vs ${high}`);
  assert.equal(fit.quadrature.converged, true);
  assert.ok(fit.quadrature.nodes > 200);
});

test('an insufficient quadrature budget refuses to report a fit or standard errors', () => {
  assert.throws(() => L.fit(scaled, 'norm', 1, { maxQuadratureNodes: 200 }), /quadrature.*converg/i);
});
