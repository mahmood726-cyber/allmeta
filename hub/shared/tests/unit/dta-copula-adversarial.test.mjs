import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-glmm/copula.js');
const ref = require('../../../../dta-glmm/validate/copula-reference.json');

test('beta/Gaussian multistart escapes the interior local minimum from the review', () => {
  // Synthetic review counts, not research data. The candidate is from independent
  // base R optim using qbeta/pnorm/qnorm/dbinom and the same 15 x 15 rule.
  const d = { TP: [100,100,99,99,100,1,0,99], FN: [0,0,1,1,0,99,100,1],
    FP: [0,1,1,0,0,98,100,90], TN: [100,99,99,100,100,2,0,10] };
  const candidate = [.6489523024,.5999503413,.8563784814,.8473995126,.7174023649];
  const nll = C.negLogLik('beta', 'bvn', candidate, d);
  assert.ok(Math.abs(nll - 32.6698258518317) < 1e-6);
  const fit = C.fit(d, 'beta', 'bvn');
  assert.ok(fit.negLogLik <= nll + 1e-6, `${fit.negLogLik} > known feasible ${nll}`);
  assert.ok(fit.AIC <= 2 * nll + 10 + 2e-6);
  assert.ok(Math.abs(fit.negLogLik - C.negLogLik('beta', 'bvn', fit.par, d)) < 1e-10);
});

test('beta lower-tail quantiles resolve representable roots far below 100 bisections', () => {
  // Beta(a, 1) has the analytic inverse p ** (1/a), independently of R.
  for (const [p, a] of [[.001, .01], [.01, .02], [.1, .001], [.25, .1], [1e-12, 100]]) {
    const expected = Math.pow(p, 1 / a), actual = C.qbeta(p, a, 1);
    if (expected === 0) assert.equal(actual, 0, 'unrepresentable lower tail must underflow to zero');
    else assert.ok(Math.abs(actual / expected - 1) < 1e-10, `${p}, ${a}: ${actual} vs ${expected}`);
  }
  // Symmetric analytic upper tail: Beta(1,b) inverse is 1 - (1-p)**(1/b).
  const p = 1 - 1e-12;
  assert.ok(Math.abs(C.qbeta(p, 1, 100) - (-Math.expm1(Math.log1p(-p) / 100))) < 1e-12);
});

test('OGT beta/Gaussian fixed likelihood agrees with base R in the small-shape tail', () => {
  // Base R 4.6.0, eigen-derived 15-node Gauss-Legendre rule and built-in
  // qbeta/pnorm/qnorm/dbinom; OGT counts are read from the existing reference.
  const actual = C.negLogLik('beta', 'bvn', [.9,.1,.6,.6,.9], ref.data.OGT);
  assert.ok(Math.abs(actual - 1262.2662260015768) < 1e-6, `NLL ${actual}`);
});

test('copula validation documents the actual saved-fit tolerance', () => {
  const saved = ref.fits.find(f => f.data === 'MK2016' && f.margin === 'norm' && f.family === 'bvn');
  const fit = C.fit(ref.data.MK2016, 'norm', 'bvn');
  assert.equal(saved.code, 1);
  assert.ok(Math.abs(fit.negLogLik - saved.min) <= 1e-6);
  const readme = readFileSync(new URL('../../../../dta-glmm/README.md', import.meta.url), 'utf8');
  assert.match(readme, /saved-fit comparison allows an absolute NLL tolerance of 1e-6/);
  assert.match(readme, /not equality to 1e-9/);
});
