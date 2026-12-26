'use strict';
// mixmeta 1.2.2 register row 5 (fault class C): BLUP standard errors and prediction intervals omit the shrinkage of
// the pooled mean's uncertainty, Var = vcov(mu) + G - G W G instead of (I - A) vcov(mu) (I - A)' + G - G W G with
// A = G W, W = (S_i + G)^-1 (univariate: lambda v + (1 - lambda)^2 Var(mu-hat), as metafor::blup). The page
// transcribed mvmeta::blup, so it printed the same too-wide SEs (Berkey, trial 2 AL: 0.0921 against 0.0276). The
// SE of a deviation (BLUP minus pooled mean) was G - G W G, which leaves out A vcov(mu) A' and is too narrow
// (same cell: 0.0274 against 0.0902 from metafor::ranef).
// Independent checks here: (1) the stacked model, error variance of the linear predictor L y of theta = mu + u,
// L V L' - L Cov(y, theta) - Cov(theta, y) L' + Var(theta), built with full 2k x 2k matrices; (2) R values printed
// by that algebra and by metafor 4.8-0 ranef(rma.mv) at the same G (R 4.5.1 under webR, 24 Dec 2026);
// (3) a seeded simulation with G known.
const { test } = require('node:test'), assert = require('node:assert/strict');
const engine = require('../../shared/multivariate-ma.js');
require('../../shared/stats-qt.js');
const est = require('../estimators.js');
const rows = [[0.47, 0.0075, -0.32, 0.0077, 0.0030], [0.20, 0.0057, -0.60, 0.0008, 0.0009], [0.40, 0.0021, -0.12, 0.0014, 0.0007],
  [0.26, 0.0029, -0.31, 0.0015, 0.0009], [0.56, 0.0148, -0.39, 0.0304, 0.0072]].map(r => ({ y: [r[0], r[2]], v: [r[1], r[3]], cov: r[4] }));
const fit = engine.fit(rows.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] })));
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), what + ': ' + a + ' vs ' + b);

// ---- small dense matrix helpers (test only) ----
const zeros = (r, c) => Array.from({ length: r }, () => new Array(c).fill(0));
const mul = (A, B) => A.map(row => B[0].map((_, j) => row.reduce((s, v, t) => s + v * B[t][j], 0)));
const tr = A => A[0].map((_, j) => A.map(row => row[j]));
const add = (A, B, s) => A.map((row, i) => row.map((v, j) => v + (s == null ? 1 : s) * B[i][j]));
function inv(M) {
  const n = M.length, A = M.map((r, i) => r.concat(r.map((_, j) => (i === j ? 1 : 0))));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map(r => r.slice(n));
}
// Error variances of the BLUPs (theta) and of the random effects (u) from the stacked model, for any G.
function stacked(rs, G) {
  const k = rs.length, n = 2 * k, V = zeros(n, n), Gb = zeros(n, n), X = zeros(n, 2), I = zeros(n, n);
  rs.forEach((r, i) => { const S = [[r.v[0], r.cov], [r.cov, r.v[1]]]; for (let a = 0; a < 2; a++) { X[2 * i + a][a] = 1; I[2 * i + a][2 * i + a] = 1; for (let b = 0; b < 2; b++) { V[2 * i + a][2 * i + b] = S[a][b] + G[a][b]; Gb[2 * i + a][2 * i + b] = G[a][b]; } } });
  const Vi = inv(V), C = inv(mul(mul(tr(X), Vi), X)), H = mul(X, mul(mul(C, tr(X)), Vi));      // X muhat = H y
  const Lu = mul(mul(Gb, Vi), add(I, H, -1)), L = add(H, Lu);                                 // uhat = Lu y, thetahat = L y
  const errVar = M => add(add(add(mul(mul(M, V), tr(M)), mul(M, Gb), -1), mul(Gb, tr(M)), -1), Gb); // Cov(y, theta) = Cov(y, u) = Gb
  return { theta: errVar(L), u: errVar(Lu), L, mu: mul(mul(mul(C, tr(X)), Vi), rs.flatMap(r => r.y).map(v => [v])).map(r => r[0]) };
}

test('C: BLUP SEs, their covariance and prediction intervals equal the stacked-model algebra (all four estimators)', () => {
  const r = est.compute(rows, fit, 95); assert.equal(r.status, 'ok');
  for (const m of ['REML', 'ML', 'MM', 'VC']) {
    const e = r.estimators[m]; assert.equal(e.status, 'ok', m); const s = stacked(rows, e.G);
    e.blup.forEach((b, i) => {
      for (let j = 0; j < 2; j++) {
        near(b.se[j], Math.sqrt(s.theta[2 * i + j][2 * i + j]), 1e-9, m + ' BLUP SE study ' + (i + 1) + ' outcome ' + (j + 1));
        near(b.hi[j] - b.blup[j], 1.959963984540054 * Math.sqrt(s.theta[2 * i + j][2 * i + j]), 1e-9, m + ' PI half-width');
        near(e.ranef[i].se[j], Math.sqrt(s.u[2 * i + j][2 * i + j]), 1e-9, m + ' deviation SE study ' + (i + 1) + ' outcome ' + (j + 1));
      }
      near(b.cov, s.theta[2 * i][2 * i + 1], 1e-9, m + ' BLUP covariance study ' + (i + 1));
    });
  }
});
test('C: Berkey REML values against R (direct algebra for the BLUP SE; metafor ranef for the deviation SE)', () => {
  const e = est.compute(rows, fit, 95).estimators.REML;
  // R, G fixed at the REML estimate. Columns: PD, AL per trial.
  const direct = [[0.069778, 0.080688], [0.061917, 0.027611], [0.042626, 0.036781], [0.048764, 0.037949], [0.085924, 0.131606]];
  const ranef = [[0.075241, 0.106251], [0.071498, 0.090180], [0.064773, 0.091902], [0.066646, 0.092160], [0.083850, 0.133006]];
  // mvmeta 1.0.3 / mixmeta 1.2.2 blup(se = TRUE): the too-wide values the page printed before
  const mvmeta = [[0.088107, 0.118137], [0.082758, 0.092087], [0.071964, 0.095216], [0.075307, 0.095655], [0.098815, 0.152558]];
  e.blup.forEach((b, i) => [0, 1].forEach(j => {
    near(b.se[j], direct[i][j], 5e-5, 'BLUP SE trial ' + (i + 1) + ' outcome ' + (j + 1));   // R's G is mixmeta's (looser tolerance)
    near(e.ranef[i].se[j], ranef[i][j], 5e-5, 'deviation SE trial ' + (i + 1) + ' outcome ' + (j + 1));
    assert.ok(b.se[j] < mvmeta[i][j] - 0.01, 'narrower than the mvmeta SE');
  }));
  // point values are unchanged (mvmeta::blup): trial 1
  near(e.blup[0].blup[0], 0.4175761, 1e-6, 'blup1'); near(e.blup[0].blup[1], -0.3248929, 1e-6, 'blup2');
  near(e.ranef[0].dev[0], 0.06414791, 1e-6, 'dev1');
});
test('C: with G known, the reported BLUP SE is the SD of (BLUP - true effect) in simulation', () => {
  const G = [[0.0117, 0.0119], [0.0119, 0.0327]], mu = [0.35, -0.34], s = stacked(rows, G);
  // a fit object at the known G (GLS means and their covariance), as the panel receives it
  const k = rows.length, Winv = rows.map(r => inv([[r.v[0] + G[0][0], r.cov + G[0][1]], [r.cov + G[0][1], r.v[1] + G[1][1]]]));
  const C = inv(Winv.reduce((a, W) => add(a, W), zeros(2, 2)));
  const e = est.compute(rows, { k, G, mu: s.mu, muVcov: C, logLik: 0 }, 95).estimators.REML; assert.equal(e.status, 'ok');
  let seed = 20261224; const R = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const z = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const ch = M => { const a = Math.sqrt(M[0][0]), b = M[0][1] / a; return [[a, 0], [b, Math.sqrt(M[1][1] - b * b)]]; };
  const LG = ch(G), LS = rows.map(r => ch([[r.v[0], r.cov], [r.cov, r.v[1]]])), nsim = 20000, ss = new Array(2 * k).fill(0), cover = new Array(2 * k).fill(0);
  for (let it = 0; it < nsim; it++) {
    const th = [], y = [];
    for (let i = 0; i < k; i++) { const a = [z(), z()], b = [z(), z()]; for (let j = 0; j < 2; j++) { const t = mu[j] + LG[j][0] * a[0] + LG[j][1] * a[1]; th.push(t); y.push(t + LS[i][j][0] * b[0] + LS[i][j][1] * b[1]); } }
    s.L.forEach((row, q) => { const err = row.reduce((acc, v, t) => acc + v * y[t], 0) - th[q]; ss[q] += err * err; if (Math.abs(err) <= 1.959963984540054 * e.blup[q >> 1].se[q & 1]) cover[q]++; });
  }
  ss.forEach((v, q) => near(e.blup[q >> 1].se[q & 1] / Math.sqrt(v / nsim), 1, 0.03, 'SE / empirical SD, cell ' + q));
  cover.forEach((c, q) => assert.ok(Math.abs(c / nsim - 0.95) < 0.01, '95% interval coverage, cell ' + q + ': ' + c / nsim));
});
test('C: the exported R script computes the same SEs by direct algebra and does not print the mvmeta / mixmeta SEs as the page\'s', () => {
  const r = est.compute(rows, fit, 95), s = est.rScript(rows, 95, r);
  assert.match(s, /\(diag\(2\) - A\) %\*% C %\*% t\(diag\(2\) - A\)/); assert.match(s, /A %\*% C %\*% t\(A\)/);
  assert.ok(!/blup\([^\n]*se = TRUE/.test(s.split('\n').filter(l => !/^\s*#/.test(l)).join('\n')), 'no active blup(se = TRUE) call');
  assert.match(s, /ranef\(r1\)/);
});

// ---- Decision applied 24 Dec 2026: corrected SEs stay the default, with a visible note beside the BLUP table ----
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
test('decision: a visible note beside the BLUP table says mvmeta and mixmeta standard errors are wider, and why', () => {
  const m = html.match(/<p id="est-blup-se-note"([^>]*)>([\s\S]*?)<\/p>/); assert.ok(m, 'note element present');
  assert.ok(!/\bhidden\b|display\s*:\s*none/.test(m[1]), 'not hidden');
  const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(text, /not those from R's blup\(\) in mvmeta and mixmeta; most of them are narrower/);
  assert.match(text, /for some studies the value shown here is the larger one/);
  assert.match(text, /carries only part of the uncertainty of the pooled mean/);
  assert.match(text, /mvmeta and mixmeta add all of that uncertainty/);
  assert.match(text, /estimates themselves are the same/);
  // second review: with G estimated (simulation shaped like Berkey, 2,500 sets) the 95% intervals covered 82% and 89% at k = 5,
  // 90% and 94% at k = 15, 94% and 95% at k = 40; the note must say that the intervals are too narrow with few studies
  assert.match(text, /treat the estimated between-study covariance as if it were known exactly; with few studies it is not, and the intervals shown here are then too narrow/);
  assert.ok(!/[λΣ]|&lambda;|<sub>|<sup>/.test(m[2]), 'plain words, no formula');
  // beside the table: after the estimator selector and directly before the BLUP table
  const at = html.indexOf('id="est-blup-se-note"'), sel = html.indexOf('id="est-blup-method"'), tab = html.indexOf('id="est-blup-body"'), res = html.indexOf('<h3>Residuals (REML fit)</h3>');
  assert.ok(sel < at && at < tab && tab < res, 'note sits between the estimator selector and the BLUP table');
  assert.match(html.slice(html.indexOf('</p>', at), tab), /^<\/p>\s*<table>/, 'nothing between the note and the table');
});
test('decision: the engine reports what mvmeta / mixmeta would print (seR), and the page states the ratio for the data shown', () => {
  const r = est.compute(rows, fit, 95), e = r.estimators.REML;
  const mvmeta = [[0.088107, 0.118137], [0.082758, 0.092087], [0.071964, 0.095216], [0.075307, 0.095655], [0.098815, 0.152558]]; // mvmeta 1.0.3 / mixmeta 1.2.2 blup(se = TRUE)
  e.blup.forEach((b, i) => [0, 1].forEach(j => near(b.seR[j], mvmeta[i][j], 5e-5, 'seR trial ' + (i + 1) + ' outcome ' + (j + 1))));
  // drive estimators-ui.js with a minimal element double
  class El { constructor() { this.value = ''; this.textContent = ''; this.children = []; this.hidden = false; this._h = ''; } set innerHTML(s) { this._h = s; this.children = []; } get innerHTML() { return this._h; }
    appendChild(c) { this.children.push(c); return c; } setAttribute() {} removeAttribute() {} addEventListener() {} }
  const els = new Map(), document = { getElementById: id => { if (!els.has(id)) els.set(id, new El()); return els.get(id); }, createElement: () => new El(), querySelectorAll: () => [] };
  document.getElementById('est-level').value = '95'; document.getElementById('est-blup-method').value = 'REML';
  const window = { AlmMvEstimators: est }, ctx = vm.createContext({ window, document, Blob, isFinite, console });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'estimators-ui.js'), 'utf8'), ctx);
  const parsed = { rows: rows.map((x, i) => Object.assign({ label: 'T' + (i + 1) }, x)), outcomes: ['PD', 'AL'] };
  window.AlmMvEstimatorsUI.update(parsed, fit);
  const ratio = document.getElementById('est-blup-se-ratio');
  assert.equal(ratio.textContent, 'For these data and this estimator, the mvmeta and mixmeta standard errors would be 1.15 to 3.34 times those shown.');
  // the table still shows the corrected SE (0.0276 for trial 2, outcome 2), not mvmeta's 0.0921
  const cells = document.getElementById('est-blup-body').children[1].children.map(c => c.textContent);
  assert.match(cells[4], /\(0\.0276\)/); assert.ok(!cells.join(' ').includes('0.0921'));
  // no stale ratio when there is no fit
  window.AlmMvEstimatorsUI.update(null, null); assert.equal(ratio.textContent, '');
});

// Second review: mvmeta's SE is not always the wider one. With two outcomes (I - A) C (I - A)' also carries the other
// outcome's pooled-mean error, which C + G - A G leaves out. Six studies below (simulated, REML G rank one): for study 6,
// outcome 1 the predictor error SE is 0.0707 and mvmeta's is 0.0634; in a simulation with G known the 95% interval
// covered 94.9% with the first and 92.0% with the second. The note must not claim "narrower" for such a value.
test('review: where mvmeta\'s SE is the narrower one, the page says so (ratio below 1, counted)', () => {
  const D = [[0.3303, 0.00722, 0.2473, 0.05227, 0.01360], [0.1037, 0.04824, -0.0176, 0.07120, -0.03516], [0.3490, 0.04292, -0.0414, 0.02628, 0.00672],
    [0.4844, 0.01357, -0.1137, 0.00470, 0.00399], [0.2924, 0.06221, -0.3844, 0.08762, 0.05168], [0.3633, 0.07319, -0.2499, 0.00318, -0.00915]];
  const rw = D.map(r => ({ y: [r[0], r[2]], v: [r[1], r[3]], cov: r[4] })), ft = engine.fit(rw.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] })));
  const e = est.compute(rw, ft, 95).estimators.REML, b = e.blup[5];
  assert.ok(b.seR[0] < b.se[0], 'mvmeta SE ' + b.seR[0] + ' is below the predictor error SE ' + b.se[0]);
  // independent check of the larger value: stacked-model algebra, as in the tests above
  const direct = stacked(rw, e.G); near(b.se[0], Math.sqrt(direct.theta[10][10]), 1e-9, 'study 6 outcome 1 SE');
  class El { constructor() { this.value = ''; this.textContent = ''; this.children = []; this.hidden = false; this._h = ''; } set innerHTML(s) { this._h = s; this.children = []; } get innerHTML() { return this._h; }
    appendChild(c) { this.children.push(c); return c; } setAttribute() {} removeAttribute() {} addEventListener() {} }
  const els = new Map(), document = { getElementById: id => { if (!els.has(id)) els.set(id, new El()); return els.get(id); }, createElement: () => new El(), querySelectorAll: () => [] };
  document.getElementById('est-level').value = '95'; document.getElementById('est-blup-method').value = 'REML';
  const window = { AlmMvEstimators: est }, ctx = vm.createContext({ window, document, Blob, isFinite, console });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'estimators-ui.js'), 'utf8'), ctx);
  window.AlmMvEstimatorsUI.update({ rows: rw.map((x, i) => Object.assign({ label: 's' + (i + 1) }, x)), outcomes: ['A', 'B'] }, ft);
  const t = document.getElementById('est-blup-se-ratio').textContent;
  assert.match(t, /^For these data and this estimator, the mvmeta and mixmeta standard errors would be 0\.\d\d to \d+\.\d\d times those shown \(below 1, that is narrower than shown, for \d+ of the 12 values\)\.$/, t);
});
