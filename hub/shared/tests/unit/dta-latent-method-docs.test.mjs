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

test('the PR description replacement scopes the method and comparison claims and reports the current test count', () => {
  const description = readFileSync(new URL('../../../../dta-glmm/PR-1184-description.md', import.meta.url), 'utf8');
  assert.match(description, /default[^.]*all-studies[^.]*log-sum-exp[^.]*200[^.]*3,200/i);
  assert.match(description, /Only R-compatibility mode[^.]*\{\s*mode:\s*"r"\s*\}[^.]*30-point[^.]*underflow/i);
  assert.match(description, /saved R fits[^.]*log-likelihood is no lower[^.]*only in R-compatibility mode/i);
  assert.match(description, /not a guarantee for arbitrary data/i);
  assert.match(description, /not directly comparable/i);
  const readme = readFileSync(new URL('../../../../dta-glmm/README.md', import.meta.url), 'utf8');
  for (const row of readme.split(/\r?\n/).filter(line => /^\| (Default all-studies|Saved R compatibility) \|/.test(line))) {
    assert.ok(description.includes(row), `missing verified fixture row: ${row}`);
  }
  const tests = readFileSync(new URL('./dta-latent-class.test.mjs', import.meta.url), 'utf8');
  const count = [...tests.matchAll(/^test\(/gm)].length;
  assert.ok(description.includes(`dta-latent-class.test.mjs\` contains ${count} tests`));
  assert.doesNotMatch(description, /5 tests|14\s*s(?:econds)?\b/);
});
