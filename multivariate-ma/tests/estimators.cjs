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
test('REML BLUP and deviation point values match mvmeta::blup / mixmeta::blup(type="residual"); SEs are the predictor error SEs', () => {
  const e = est.compute(rows, fit, 95).estimators.REML, b = e.blup[0], d = e.ranef[0];
  near(b.blup[0], 0.4175761, 1e-6, 'blup1'); near(b.blup[1], -0.3248929, 1e-6, 'blup2');
  near(d.dev[0], 0.06414791, 1e-6, 'dev1'); near(d.dev[1], 0.014322243, 1e-6, 'dev2');
  // The SEs no longer follow mvmeta::blup (0.08810731, 0.11813656, covariance 0.005184868, PI 0.2448889 / -0.09334953)
  // or mixmeta::blup(type = "residual") (0.06557237): those omit a term (mixmeta 1.2.2 fault register, row 5).
  // Values below: direct algebra at the page's G, (I - A) C (I - A)' + G - A G and G - A G + A C A'
  // (tests/rbug-mixmeta-multivariate-ma-blup-se.cjs checks them against the stacked model, R and simulation).
  near(b.se[0], 0.06976645, 1e-6, 'blup se1'); near(b.se[1], 0.08068795, 1e-6, 'blup se2');
  near(b.lo[0], b.blup[0] - 1.959963984540054 * b.se[0], 1e-12, 'PI lo1'); near(b.hi[1], b.blup[1] + 1.959963984540054 * b.se[1], 1e-12, 'PI hi2');
  near(d.se[0], 0.07521687, 1e-6, 'dev se1'); // metafor ranef at mixmeta's slightly different G: 0.075241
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
test('negative-eigenvalue floor keeps a small positive eigenvalue beside a huge one (no cancellation)', () => {
  const r = est._eigFloor([[1, 0], [0, 1e20]]);
  assert.equal(r.neg, 0); near(r.P[0][0], 1, 1e-12, 'small eigenvalue kept'); near(r.P[1][1], 1e20, 1e-12, 'large');
  const q = est._eigFloor([[2, 1], [1, 2]]); assert.deepEqual(q.P, [[2, 1], [1, 2]]);
  const z = est._eigFloor([[-1, 0], [0, -2]]); assert.equal(z.neg, 2); near(z.P[0][0], Math.sqrt(2.220446049250313e-16), 1e-12, 'floored');
});
test('extreme but valid scales do not throw (2x2 inverse and determinant are scale-safe)', () => {
  for (const s of [1e200, 1e-200]) {
    const rs = [[1, 1, 2, 1, 0], [3, 1, 1, 1, 0], [2, 1, 5, 1, 0]].map(r => ({ y: [r[0] * Math.sqrt(s), r[2] * Math.sqrt(s)], v: [r[1] * s, r[3] * s], cov: r[4] * s }));
    const f = { k: 3, mu: [2 * Math.sqrt(s), 8 / 3 * Math.sqrt(s)], G: [[0, 0], [0, 0]], muVcov: [[s / 3, 0], [0, s / 3]], logLik: 0 };
    const r = est.compute(rs, f, 95);
    assert.equal(r.status, 'ok', String(s));
    for (const m of ['REML', 'MM', 'VC']) { assert.equal(r.estimators[m].status, 'ok', m + ' ' + s); assert.ok(r.estimators[m].blup.every(b => b.se.every(Number.isFinite)), m + ' blup se ' + s); }
  }
});
test('ML at the zero boundary is exact when the ML covariance score at G = 0 is PSD (mvmeta smoking yB+yC, k = 2)', () => {
  const rs = [[0.3904271423816681, 1111.2169189453125, 0.39167171716690063, 1111.2081298828125, 1111.111083984375],
    [1.8256609439849854, 1111.195556640625, 1.6739763021469116, 1111.2105712890625, 1111.111083984375]].map(r => ({ y: [r[0], r[2]], v: [r[1], r[3]], cov: r[4] }));
  const f = engine.fit(rs.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] })));
  const e = est.compute(rs, f, 95).estimators.ML;
  assert.deepEqual(e.G, [[0, 0], [0, 0]]); near(e.logLik, -9.07547126444884, 1e-9, 'ML logLik at 0');
  assert.deepEqual(e.ranef[0].se, [0, 0]);
});
// ---- batch-1 review lessons applied to this panel (P2-1, P2-2, P2-4 analogues) ----
const fs = require('node:fs'), path = require('node:path');
const active = s => s.split('\n').filter(l => !/^\s*#/.test(l)).map(l => l.replace(/\s+#.*$/, ''));
test('exported R script writes the page REML and ML G as full-precision literals (no active R re-fit of G)', () => {
  const r = est.compute(rows, fit, 95), s = est.rScript(rows, 95, r);
  for (const [name, G] of [['G_REML', r.estimators.REML.G], ['G_ML', r.estimators.ML.G]]) {
    const m = s.match(new RegExp('^' + name + ' <- matrix\\(c\\(([^)]*)\\), 2, 2\\)', 'm')); assert.ok(m, name + ' literal');
    assert.deepEqual(m[1].split(',').map(Number), [G[0][0], G[1][0], G[0][1], G[1][1]]);
  }
  const a = active(s);
  assert.ok(!a.some(l => /method = "(reml|ml)"[^)]*\)\s*$/.test(l) && /fits|<- mvmeta\(Y ~ 1, S = S, method = "(reml|ml)"\)$/.test(l)), 'no active REML/ML refit used as an estimate');
  assert.ok(!a.some(l => /\$Psi\s*$/.test(l) && /G_(REML|ML) <-/.test(l)));
  assert.ok(a.filter(l => /rma\.mv\(/.test(l)).every(l => /tau2 = diag\(G_REML\), rho = rho/.test(l)), 'rma.mv fixes the REML G');
  assert.throws(() => est.rScript(rows, 95), /result/);
});
test('level: UI range and compute agree (1 to 99.9, decimals allowed)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const tag = html.match(/<input[^>]*id="est-level"[^>]*>/)[0];
  assert.match(tag, /min="1"/); assert.match(tag, /max="99\.9"/); assert.match(tag, /step="any"/);
  for (const L of [1, 99.9, 97.5, '92.5']) assert.equal(est.compute(rows, fit, L).status, 'ok', String(L));
  for (const L of [0.5, 99.95, 1e-9]) { const r = est.compute(rows, fit, L); assert.equal(r.status, 'refused', String(L)); assert.match(r.reason, /from 1 to 99\.9/); }
});
test('compute refuses rows that are not the rows the fit used', () => {
  const other = rows.map(r => ({ y: [r.y[0] + 1, r.y[1]], v: r.v, cov: r.cov }));
  const r = est.compute(other, fit, 95); assert.equal(r.status, 'refused'); assert.match(r.reason, /not the studies this fit used/);
  assert.equal(est.compute(rows.slice().reverse(), fit, 95).status, 'ok', 'same studies in another order');
});
// ---- section 7: advantages over R (R 4.6.0 / mvmeta 1.0.3 output recorded in lane p18par2 evidence.log) ----
const load5 = f => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')).map(r => ({ y: [r[0], r[2]], v: [r[1], r[3]], cov: r[4] }));
const fitOf = rs => engine.fit(rs.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] })));
test('advantage: the panel states the actual eigenvalue floor and VC iterations/convergence (R summary counts only negative eigenvalues and says "set to 0", shows no iterations)', () => {
  // R summary(mvmeta(method="vc")) on fibrinogen b2+b3: "(Note: Truncated estimate - 2 negative eigenvalues set to 0)" with
  // SDs printed 0.0001 = sqrt(sqrt(eps)): the eigenvalues are set to sqrt(eps), not 0; niter and converged are not printed.
  const fib = load5('fixtures-fibrinogen-b2b3.json'), r = est.compute(fib, fitOf(fib), 95);
  assert.equal(r.estimators.MM.negeigen, 1); assert.equal(r.estimators.VC.negeigen, 2);
  near(r.estimators.VC.G[0][0], Math.sqrt(2.220446049250313e-16), 1e-12, 'VC floor is sqrt(eps), not 0');
  assert.equal(est.describe('MM', r.estimators.MM), 'eigenvalues raised to sqrt(eps): ' + r.estimators.MM.floored + ' (negative: 1)'); assert.ok(r.estimators.MM.floored >= 1);
  assert.equal(est.describe('VC', r.estimators.VC), 'eigenvalues raised to sqrt(eps): 2 (negative: 2); iterations 2, converged');
  assert.equal(est.describe('VC', Object.assign({}, r.estimators.VC, { converged: false, niter: 100 })), 'eigenvalues raised to sqrt(eps): 2 (negative: 2); iterations 100, NOT converged (maximum 100 reached); as in mvmeta and mixmeta, the mean and its SE belong to the previous iteration, not to the covariance shown');
  assert.match(est.describe('ML', r.estimators.ML), /^logLik -?\d+\.\d{4}$/);
});
test('advantage: ML reaches the maximum where default mvmeta(method="ml") stops short while reporting converged (fibrinogen b4+b5)', () => {
  // R default mvmeta(method="ml"): converged = TRUE, logLik -49.14003098; maximum (reference, multi-start + Newton) -49.13991804.
  const fb = load5('fixtures-fibrinogen-b4b5.json'), e = est.compute(fb, fitOf(fb), 95).estimators.ML;
  assert.ok(e.logLik > -49.14003098 + 1e-4, 'above the R default by > 1e-4: ' + e.logLik);
  near(e.logLik, -49.13991804, 1e-8, 'at the maximum');
  const b = est.compute(rows, fit, 95).estimators.ML; // berkey98: R default logLik 5.84065683417739, G11 0.00700440909083
  assert.ok(b.logLik > 5.84065683417739); near(b.G[0][0], 0.00700199850109247, 1e-6, 'berkey98 ML G11 at the maximum');
});
// ---- independent review p18rev2: P1-1 floor note, P2a scale-invariant residual cut-off, P2d blank sweep inputs ----
const scaled = c => rows.map(r => ({ y: [r.y[0] * c, r.y[1] * c], v: [r.v[0] * c * c, r.v[1] * c * c], cov: r.cov * c * c }));
test('P1-1 the note counts every eigenvalue raised to sqrt(eps), negative or small positive (berkey98 x 1e-8)', () => {
  const rs = scaled(1e-8), r = est.compute(rs, fitOf(rs), 95);
  for (const m of ['MM', 'VC']) {
    const e = r.estimators[m];
    near(e.G[0][0], Math.sqrt(2.220446049250313e-16), 1e-12, m + ' floored'); assert.equal(e.floored, 2, m); assert.equal(e.negeigen, 0, m);
    assert.match(est.describe(m, e), /^eigenvalues raised to sqrt\(eps\): 2 \(negative: 0\)/, m);
  }
  const b = est.compute(rows, fit, 95);
  assert.equal(b.estimators.MM.floored, 0); assert.equal(est.describe('MM', b.estimators.MM), 'eigenvalues raised to sqrt(eps): 0 (negative: 0)');
});
test('P2a residuals are scale-invariant: no absolute 100*eps cut-off (berkey98 x 1e-13)', () => {
  // the page fit rescaled exactly (G c^2, mu c, vcov c^2), so the test isolates the residual code from the optimiser
  const c = 1e-13, rs = scaled(c), sq = M => M.map(row => row.map(x => x * c * c));
  const fc = Object.assign({}, fit, { G: sq(fit.G), mu: fit.mu.map(x => x * c), muVcov: sq(fit.muVcov), muSE: fit.muSE.map(x => x * c) });
  const r = est.compute(rs, fc, 95), base = est.compute(rows, fit, 95); assert.equal(r.status, 'ok');
  for (let i = 0; i < rows.length; i++) for (let j = 0; j < 2; j++) {
    assert.ok(r.resid.raw[i][j] !== 0, 'raw ' + i + j);
    near(r.resid.pearson[i][j], base.resid.pearson[i][j], 1e-6, 'pearson ' + i + j);
    near(r.resid.std[i][j], base.resid.std[i][j], 1e-6, 'std ' + i + j);
  }
});
test('P2d blank sweep from / to / step are refused, not read as 0 (plus-ui.js)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'plus-ui.js'), 'utf8');
  assert.ok(!/makeGrid\(Number\(el\('plus-from'\)\.value\)/.test(src), 'Number("") is 0: blank must not become 0');
  const P = require('../plus.js'); assert.match(P.makeGrid(NaN, 0.9, 0.1).error, /must be numbers/);
});
