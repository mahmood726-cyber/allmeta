import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

test('latent documentation identifies the default and scopes R fit comparisons to compatibility mode', () => {
  const readme = readFileSync(new URL('../../../../dta-glmm/README.md', import.meta.url), 'utf8');
  assert.match(readme, /default[^.]*all-studies[^.]*log-sum-exp/i);
  assert.match(readme, /R fit-comparison tests[^.]*\{\s*mode:\s*"r"\s*\}/i);
});

test('the documented Pap example distinguishes the default objective from saved R', () => {
  const readme = readFileSync(new URL('../../../../dta-glmm/README.md', import.meta.url), 'utf8');
  const ref = JSON.parse(readFileSync(new URL('../../../../dta-glmm/validate/latent-class-reference.json', import.meta.url), 'utf8'));
  const L = createRequire(import.meta.url)('../../../../dta-glmm/latent.js');
  const fit = L.fit(ref.data, 'norm', 1);
  const saved = ref.fits.find(f => f.n === fit.k && f.margin === 'norm' && f.sel === 1);
  assert.equal(fit.mode, 'stable');
  assert.equal(fit.quadrature.converged, true);
  assert.ok(fit.logLik < saved.logLik);
  assert.ok(readme.includes(`Default all-studies | ${fit.quadrature.nodes} | ${fit.logLik.toFixed(6)}`));
  assert.ok(readme.includes(`Saved R compatibility | 30 | ${saved.logLik.toFixed(6)}`));
});
