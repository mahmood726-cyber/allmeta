'use strict';
// Author R check of Pairwiseai on main 38c0eadf9 (metafor 5.2-1, meta 8.5-0): faults repaired here, each with the R value.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./r4_extract.cjs');
const PRE = 'const GAUSS_HERMITE_CACHE={}; const AlmTail=new Proxy({},{get:()=>()=>0.5});';
const NAMES = ['glmmMetaAnalysis', 'gaussHermiteNodes', 'lgamma', 'estimateTau2_DL', 'calculatePooledEstimate', 'hermitePolyAndPrev', 'sum',
  'pairwiseDLCoefficient', 'resolveGenQWeights', 'gammainc', 'gamma', 'pchisq', 'estimateTau2_GENQM', 'estimateTau2_GENQ', 'buildSPSSMatrix',
  'jacobiEigenvaluesSymmetric', 'generalizedQUpperTail', 'medianAbsoluteDeviation', 'createChiSquareSamples', 'computeInterceptProjectionStats',
  'createLCG', 'estimateTau2_ProfileLikelihood', 'profileLikelihood'];
const m = load(NAMES, ['glmmMetaAnalysis', 'estimateTau2_GENQM', 'estimateTau2_ProfileLikelihood', 'profileLikelihood', 'generalizedQUpperTail'], PRE);
const sq = (a) => a.map((x) => x * x);

test('single study: profile-likelihood tau2 is 0 (not identifiable), as in metafor REML', () => {
  const r = m.estimateTau2_ProfileLikelihood([0.2], sq([0.2]));
  assert.equal(r.tau2, 0);
});
test('GENQM tau2 equals the exact generalized-Q root (R: k=2 0.330659680897, k=6 0.526189280393)', () => {
  assert.ok(Math.abs(m.estimateTau2_GENQM([-0.1, 0.5], sq([0.2, 0.3])).tau2 - 0.330659680897) < 1e-8);
  assert.ok(Math.abs(m.estimateTau2_GENQM([-0.7, 0.1, 0.4, 0.9, -0.3, 1.1], sq([0.2, 0.3, 0.25, 0.22, 0.18, 0.32])).tau2 - 0.526189280393) < 1e-8);
});
test('generalized-Q upper tail equals the chi-square tail for one eigenvalue', () => {
  assert.ok(Math.abs(m.generalizedQUpperTail(3, [1]) - 0.08326451666355073) < 1e-12);
});
test('profileLikelihood estimate is the continuous REML maximum (metafor REML k=2: 0.115)', () => {
  assert.ok(Math.abs(m.profileLikelihood([-0.1, 0.5], [0.04, 0.09]).estimate - 0.115) < 1e-9);
});
test('GLMM (UM.FS, intercepts maximized outside the quadrature) agrees with metafor::rma.glmm to 1e-4', () => {
  const r = m.glmmMetaAnalysis([12, 20, 8, 31, 5, 18], [68, 70, 72, 69, 55, 62], [18, 17, 15, 23, 10, 21], [62, 73, 65, 77, 50, 59], { nQuad: 61 });
  assert.ok(Math.abs(r.estimate.log - -0.1566773978557442) < 1e-4, 'mu ' + r.estimate.log);
  assert.ok(Math.abs(r.estimate.se - 0.19205538347669762) < 1e-4, 'se ' + r.estimate.se);
  assert.ok(Math.abs(r.tau2 - 0.04436137599850778) < 1e-4, 'tau2 ' + r.tau2);
  assert.ok(Math.abs(r.logLikelihood - -29.64046843851103) < 1e-3, 'll ' + r.logLikelihood);
});
