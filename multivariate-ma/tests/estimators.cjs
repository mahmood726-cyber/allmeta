'use strict';
// P18 parity batch 2: ML / MM / VC estimators, BLUPs with PI, random-effect deviations, residuals.
// Reference values: mvmeta 1.0.3 / mixmeta 1.2.2 / metafor 5.2-1 on berkey98 (lane p18par2 reference-batch2.R).
const { test } = require('node:test'), assert = require('node:assert/strict');
const engine = require('../../shared/multivariate-ma.js');
const est = require('../estimators.js');
const rows = [[0.47, 0.0075, -0.32, 0.0077, 0.0030], [0.20, 0.0057, -0.60, 0.0008, 0.0009], [0.40, 0.0021, -0.12, 0.0014, 0.0007],
  [0.26, 0.0029, -0.31, 0.0015, 0.0009], [0.56, 0.0148, -0.39, 0.0304, 0.0072]].map(r => ({ y: [r[0], r[2]], v: [r[1], r[3]], cov: r[4] }));
const fit = engine.fit(rows.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] })));
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), what + ': ' + a + ' vs ' + b);
const nearG = (G, R, tol, what) => { near(G[0][0], R[0], tol, what + ' g11'); near(G[0][1], R[1], tol, what + ' g12'); near(G[1][1], R[2], tol, what + ' g22'); };
test('ML estimator matches mvmeta method="ml" (1e-6)', () => {
  const r = est.compute(rows, fit, 95), e = r.estimators.ML;
  assert.equal(r.status, 'ok'); assert.equal(e.status, 'ok');
  nearG(e.G, [0.00700199850109247, 0.00946066480784861, 0.0261445173080872], 1e-6, 'ML');
  near(e.logLik, 5.84065688477507, 1e-6, 'ML logLik');
});
test('MM estimator matches mvmeta method="mm" (1e-9)', () => {
  const e = est.compute(rows, fit, 95).estimators.MM;
  assert.equal(e.status, 'ok'); assert.equal(e.negeigen, 0);
  nearG(e.G, [0.0146573480209217, 0.0215045677050504, 0.0577133457614347], 1e-9, 'MM');
});
test('VC estimator matches mvmeta method="vc" (1e-6), iterations and convergence', () => {
  const e = est.compute(rows, fit, 95).estimators.VC;
  assert.equal(e.status, 'ok'); assert.equal(e.niter, 8); assert.equal(e.converged, true); assert.equal(e.negeigen, 0);
  nearG(e.G, [0.0152354253197709, 0.00805495785456738, 0.0228598026666032], 1e-6, 'VC');
});
test('REML BLUPs, PI and deviations match mvmeta::blup / mixmeta::blup(type="residual")', () => {
  const e = est.compute(rows, fit, 95).estimators.REML, b = e.blup[0], d = e.ranef[0];
  near(b.blup[0], 0.4175761, 1e-6, 'blup1'); near(b.blup[1], -0.3248929, 1e-6, 'blup2');
  near(b.se[0], 0.08810731, 1e-6, 'blup se1'); near(b.se[1], 0.11813656, 1e-6, 'blup se2'); near(b.cov, 0.005184868, 1e-6, 'blup cov');
  near(b.lo[0], 0.2448889, 1e-6, 'PI lo1'); near(b.hi[1], -0.09334953, 1e-6, 'PI hi2');
  near(d.dev[0], 0.06414791, 1e-6, 'dev1'); near(d.dev[1], 0.014322243, 1e-6, 'dev2'); near(d.se[0], 0.06557237, 1e-6, 'dev se1');
});
test('REML residuals match metafor residuals.rma (response, pearson)', () => {
  const s = est.compute(rows, fit, 95).resid;
  near(s.raw[0][0], 0.116571830363026, 1e-6, 'raw11'); near(s.raw[0][1], 0.0192151784592204, 1e-6, 'raw12');
  near(s.pearson[0][0], 0.840562118977381, 1e-6, 'pearson11'); near(s.pearson[0][1], 0.0956567195098131, 1e-6, 'pearson12');
  assert.ok(s.std[0].every(Number.isFinite) && Number.isFinite(s.X2[0]));
});
test('invalid confidence levels are refused', () => {
  for (const L of [0, 100, -5, 150, NaN, 'abc', null]) {
    const r = est.compute(rows, fit, L);
    assert.equal(r.status, 'refused', String(L)); assert.match(r.reason, /confidence level/i);
  }
});
