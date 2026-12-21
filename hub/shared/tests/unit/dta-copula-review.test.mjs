import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-glmm/copula.js');
const ref = require('../../../../dta-glmm/validate/copula-reference.json');
// Synthetic regression input supplied by the review, not research data.
const heterogeneous = { TP: [95, 5, 95], FN: [5, 95, 5], FP: [40, 20, 30], TN: [60, 80, 70] };

test('heterogeneous beta marginal starts lie strictly inside the parameter space', () => {
  for (const d of [heterogeneous, { TP: heterogeneous.TN, FN: heterogeneous.FP, FP: heterogeneous.FN, TN: heterogeneous.TP }]) {
    const start = C.startValues('beta', d);
    for (const v of start.slice(0, 4)) assert.ok(v > 0 && v < 1, `invalid marginal start ${v}`);
    assert.ok(C.negLogLik('beta', 'bvn', start, d) < 1e10);
  }
});

test('heterogeneous beta/Gaussian data fit instead of being reported as having no variation', () => {
  const fit = C.fit(heterogeneous, 'beta', 'bvn');
  assert.equal(fit.k, 3);
  assert.ok(Number.isFinite(fit.negLogLik));
  // Independent base R: eigen-derived 15-node rule, qbeta/pnorm/qnorm/dbinom,
  // at [.5499462863194202, .6808092733925905, .7951701466231174,
  // .15168053520652577, -.9499999999991436]. The broader marginal starts
  // improve on the former local reference NLL 20.61932100172901.
  assert.ok(fit.negLogLik <= 20.550594270275454 + 1e-6, `NLL ${fit.negLogLik}`);
  assert.ok(fit.negLogLik < C.negLogLik('beta', 'bvn', C.startValues('beta', heterogeneous), heterogeneous));
  for (const v of fit.par.slice(0, 4)) assert.ok(v > 0 && v < 1);
});

for (const margin of ['beta', 'norm']) test(`Clayton rotations at tau zero equal independence with ${margin} margins`, () => {
  const par = margin === 'beta' ? [.8, .7, .1, .2, 0] : [.8, .7, .9, 1.1, 0];
  const independent = C.negLogLik(margin, 'bvn', par, ref.data.MRI);
  for (const family of ['cln', 'cln90', 'cln180', 'cln270']) {
    const actual = C.negLogLik(margin, family, par, ref.data.MRI);
    assert.ok(Math.abs(actual - independent) < 1e-10, `${family}: ${actual} versus independent ${independent}`);
  }
});
