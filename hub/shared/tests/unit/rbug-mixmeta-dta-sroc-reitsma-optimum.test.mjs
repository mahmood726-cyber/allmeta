// mixmeta 1.2.2 register row 1 (a covariance fit that stops at a false optimum and still says
// "converged"), tested on the Reitsma REML fit of dta-sroc (shared/dta-bivariate.js, a port of
// mada::reitsma, which uses mvmeta's optimiser).
//
// The fit shown stays the port of mada. What this test asks for is that the page says so when that
// point is not the maximum: the engine restarts the optimiser and reports the highest log-likelihood
// found (fit.optimumCheck), and the page adds a note when it is more than 0.001 above the fit.
//
// References (R 4.5.1 in webR; mada 0.5.12, mvmeta 1.0.3, mixmeta 1.2.2):
//   K4A     mada/mvmeta REML logLik 9.76724 (converged = TRUE, SDs 0.0414 / 1.2539, correlation 1.0000);
//           maximum 10.17702 (direct algebra at SDs 0.8583 / 1.2511, correlation -0.4012, and
//           mixmeta(bscov = "unstr"), which reaches it).
//   CAMP73  mada/mvmeta and mixmeta all stop at 11.75570 (both variances 0, converged); maximum 11.93414
//           (direct algebra at SDs 1.3095 / 1.1364, correlation -1).
//   X157    meta-regression on a binary covariate: mada 22.097363 (converged, variances 1e-8);
//           mixmeta from 27 starting values 22.252810.
// Rows are TP, FP, FN, TN.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const rows = a => a.map(([tp, fp, fn, tn]) => ({ tp, fp, fn, tn }));
const K4A = [[20, 2, 1, 52], [34, 2, 12, 50], [37, 3, 0, 75], [74, 25, 17, 43]];
const CAMP73 = [[23, 7, 9, 61], [27, 4, 7, 23], [54, 11, 14, 74], [62, 0, 0, 82]];
const X157 = [[33, 8, 19, 129], [59, 2, 22, 60], [43, 6, 5, 96], [151, 2, 58, 45], [38, 11, 9, 220], [174, 7, 62, 91]], X157_COV = [0, 1, 0, 1, 0, 1];
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

function page(data, cov, method) {
  const p = loadPage('dta-sroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: s => s.includes('"dta-sroc-v1"') });
  p.el('f-data').value = data.map((r, i) => `S${i + 1}, ${r.join(', ')}` + (cov ? ', ' + (cov[i] ? 'b' : 'a') : '')).join('\n');
  p.el('f-method').value = method || 'reml'; p.el('f-cc').value = 'all'; p.el('f-cov').value = cov ? 'last' : '';
  return p.ctx.__almResults();
}

test('engine: the fit stays the port of mada, and the restart check reports the maximum (K4A)', () => {
  const f = B.fit(rows(K4A), { method: 'reml' });
  near(f.logLik, 9.76724, 1e-5, 'fit logLik = mada'); assert.equal(f.converged, true);
  near(Math.sqrt(f.Psi[0][0]), 0.0414, 1e-4, 'fit SD = mada');
  assert.ok(f.optimumCheck, 'no optimumCheck on the fit');
  near(f.optimumCheck.logLik, 10.17702, 1e-5, 'maximum');
  near(f.optimumCheck.gain, 0.40978, 1e-5, 'gain');
  near(Math.sqrt(f.optimumCheck.Psi[0][0]), 0.8583, 1e-4, 'SD at the maximum'); near(f.optimumCheck.corRandom, -0.4012, 1e-4, 'correlation at the maximum');
});

test('engine: a maximum that mada, mvmeta and mixmeta all miss is found (CAMP73)', () => {
  const f = B.fit(rows(CAMP73), { method: 'reml' });
  near(f.logLik, 11.75570, 1e-5, 'fit logLik = mada'); assert.equal(f.converged, true);
  near(f.optimumCheck.logLik, 11.93414, 1e-5, 'maximum');
});

test('engine: meta-regression (X157): fit = mada 22.097363, check = 22.252810', () => {
  const f = B.fit(rows(X157), { method: 'reml', X: X157_COV.map(v => [1, v]) });
  near(f.logLik, 22.097363, 1e-6, 'fit'); near(f.optimumCheck.logLik, 22.252810, 1e-6, 'maximum');
});

test('engine: the check can be switched off and never changes the fit', () => {
  for (const d of [K4A, CAMP73]) for (const method of ['reml', 'ml']) {
    const a = B.fit(rows(d), { method }), b = B.fit(rows(d), { method, optimumCheck: false });
    assert.equal(b.optimumCheck, undefined);
    assert.deepEqual(a.coef, b.coef); assert.deepEqual(a.Psi, b.Psi); assert.equal(a.logLik, b.logLik);
    assert.ok(a.optimumCheck.gain >= 0);
  }
});

test('page: a note says the REML fit shown is not the maximum and gives the values there (K4A)', () => {
  const r = page(K4A);
  near(r.bivariate.logLik, 9.76724, 1e-5, 'the fit shown is unchanged'); assert.equal(r.bivariate.converged, true);
  const note = r.warnings.find(w => /not the maximum of the likelihood/.test(w));
  assert.ok(note, 'no note: ' + JSON.stringify(r.warnings));
  assert.match(note, /^The REML bivariate fit shown stops where mada::reitsma stops/);
  assert.match(note, /higher by 0\.410 \(10\.177 against 9\.767 shown\)/);
  assert.match(note, /SDs are 0\.858 \(logit sensitivity\) and 1\.251 \(logit false-positive rate\) with correlation -0\.401, against 0\.041, 1\.254 and 1\.000 shown/);
  assert.match(note, /summary sensitivity 86\.7% and specificity 91\.1%, against 80\.0% and 91\.1% shown/);
});

test('page: the same for the meta-regression fit (X157)', () => {
  const r = page(X157, X157_COV);
  const note = r.warnings.find(w => /^The REML meta-regression fit shown/.test(w));
  assert.ok(note, 'no note: ' + JSON.stringify(r.warnings));
  assert.match(note, /higher by 0\.155 \(22\.253 against 22\.097 shown\)/);
});

test('page: no note on the page example, the six mada data sets, or an ML fit that is at its maximum', () => {
  const p = loadPage('dta-sroc/index.html', { shared: ['shared/dta-bivariate.js', 'dta-sroc/example-datasets.js'], pick: s => s.includes('"dta-sroc-v1"') });
  const ex = Object.values(p.ctx.DTA_EXAMPLES).map(e => ({ data: e.data, cov: e.covariate ? 'last' : '' }));
  ex.push({ data: JSON.parse(p.html.match(/const EXAMPLE = ("[^\r\n]+");/)[1]), cov: '' });
  assert.equal(ex.length, 7);
  for (const e of ex) for (const method of ['reml', 'ml']) {
    p.el('f-data').value = e.data; p.el('f-method').value = method; p.el('f-cc').value = 'all'; p.el('f-cov').value = e.cov;
    const r = p.ctx.__almResults();
    assert.ok(r.bivariate && r.bivariate.logLik != null);
    assert.ok(!r.warnings.some(w => /not the maximum/.test(w)), method + ': ' + r.warnings.join(' | '));
  }
  assert.ok(!page(K4A, null, 'ml').warnings.some(w => /not the maximum/.test(w)));
});
