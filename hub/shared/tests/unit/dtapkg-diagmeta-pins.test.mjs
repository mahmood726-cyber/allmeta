// DTA package register (24 Dec 2026), lane B: diagmeta 0.5-1 rows D1-D8.
// Ahmadmeta has a deliberate port: dta-sroc/cutoffs.js (panel "Several cutoffs per study"). These pins cover the rows
// where the page does NOT show the registered fault on the tested inputs, and neighbouring cases on the same code.
// Expected values are derived here (brute-force grids, an independent REML criterion, numerical integration, a
// parametric bootstrap); the page's own output is never the truth. diagmeta source read: R/diagmeta.R,
// R/diagmeta-internal.R, R/diagstats.R.
// Rows D6, D8a, D8b, D8d are copied from R on purpose: see branch claude/project-thread-bmg33o-fix-cutoffs-interval-notes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-sroc/cutoffs.js');
const rowsOf = (id) => C.EXAMPLES[id].rows.map((r) => ({ study: r[0], cutoff: r[1], TP: r[2], FP: r[3], FN: r[4], TN: r[5] }));
const refusal = (fn, re) => { let msg = null; try { fn(); } catch (e) { assert.ok(e.refusal, 'not a refusal but a crash: ' + e.message); msg = e.message; } assert.ok(msg !== null, 'expected a refusal'); if (re) assert.match(msg, re); };
const fits = new Map();
const analyse = (id, o) => { const key = id + JSON.stringify(o || {}); if (!fits.has(key)) fits.set(key, C.analyse(rowsOf(id), Object.assign({ logCutoff: C.EXAMPLES[id].log }, o || {}))); return fits.get(key); };
// a fixed pseudo-random stream (the tests must give the same result on every run)
function stream(seed) { let s = seed; const u = () => { s = (s * 1103515245 + 12345) % 2147483648; return (s + 0.5) / 2147483648; }; return { u, z: () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()) }; }

test('D1 (one NA count aborts the fit with "0 (non-NA) cases"): the data box names the line and the column', () => {
  refusal(() => C.parse('A,10,5,NA,3,20\nA,20,3,1,5,22'), /Line 1: "NA" is not a number \(FP\)/);
  refusal(() => C.parse('A,10,5,2,3,20\nA,20,3,,5,22'), /Line 2: "" is not a number \(FP\)/);
  refusal(() => C.parse('A,NA,5,2,3,20\nA,20,3,1,5,22'), /Line 1: "NA" is not a number \(cutoff\)/);
  refusal(() => C.parse('A,10,5,2,3\nA,20,3,1,5,22'), /Line 1 has 5 values; 6 are expected/);
  refusal(() => C.parse('A,10,5,2.5,3,20'), /whole number/);
  refusal(() => C.parse('A,10,-5,2,3,20'), /whole number of 0 or more/);
  refusal(() => C.parse('A,Inf,5,2,3,20'), /not a number \(cutoff\)/);
  // the engine itself, called without the data box
  const rows = rowsOf('simA'); rows[3] = Object.assign({}, rows[3], { FP: NaN });
  refusal(() => C.fit(rows, {}), /Row 4: FP must be a count/);
  rows[3] = Object.assign({}, rowsOf('simA')[3], { cutoff: NaN });
  refusal(() => C.fit(rows, {}), /Row 4: the cutoff must be a number/);
});

test('D3 (lambda has no upper bound): values outside (0, 1) and misspelt options are refused', () => {
  for (const lam of [0, 1, 1.5, -0.1, NaN, Infinity]) refusal(() => C.fit(rowsOf('simA'), { lambda: lam }), /lambda\) must lie strictly between 0 and 1/);
  for (const level of [95, 0, 1]) refusal(() => C.fit(rowsOf('simA'), { level }), /confidence level must lie strictly between 0 and 1/);
  refusal(() => C.fit(rowsOf('simA'), { distr: 'Logistic' }), /distribution must be/);
  refusal(() => C.fit(rowsOf('simA'), { model: 'cics' }), /model must be one of/);
  refusal(() => C.fit(rowsOf('simA'), { weights: 'inv' }), /weights must be/);
  refusal(() => C.fit(rowsOf('simA'), { incr: -1 }), /increment must be 0 or more/);
});

test('D3, D8c (a valid lambda returns NA; no interval for the logistic cutoff): the optimal cutoff against a brute-force grid maximiser, lambda 0.01 to 0.99', () => {
  let interior = 0, none = 0, local = 0;
  for (const id of ['schneider.log', 'simA', 'simD']) for (const distr of ['logistic', 'normal']) for (const lam of [0.01, 0.1, 0.5, 0.7, 0.9, 0.99]) {
    const A = analyse(id, { distr, lambda: lam }), r = A.regr, D = C._dist(distr), tag = `${id} ${distr} lambda ${lam}`;
    // weighted Youden index written out here: 2 (lambda Se + (1 - lambda) Sp) - 1
    const J = (x) => 2 * (lam * (1 - D.p(r.alpha1 + r.beta1 * x)) + (1 - lam) * D.p(r.alpha0 + r.beta0 * x)) - 1;
    const m0 = -r.alpha0 / r.beta0, m1 = -r.alpha1 / r.beta1, sd = Math.max(1 / r.beta0, 1 / r.beta1), lo = Math.min(m0, m1) - 60 * sd, hi = Math.max(m0, m1) + 60 * sd, N = 400000;
    let best = -Infinity, bx = NaN; for (let i = 0; i <= N; i++) { const x = lo + (hi - lo) * i / N, j = J(x); if (j > best) { best = j; bx = x; } }
    const atEdge = bx === lo || bx === hi, edge = Math.max(2 * lam - 1, 1 - 2 * lam);   // J at -infinity is 2 lambda - 1, at +infinity 1 - 2 lambda
    if (!atEdge) {   // a maximum at a finite cutoff: the page must report it, with a finite interval (also for the logistic distribution)
      interior++;
      assert.ok(Math.abs(A.optcut.internal - bx) <= 2 * (hi - lo) / N, `${tag}: page ${A.optcut.internal}, grid ${bx}`);
      assert.ok(A.optcut.youden >= best - 1e-12 && Math.abs(A.optcut.youden - best) < 1e-8, `${tag}: Youden ${A.optcut.youden} against ${best}`);
      assert.ok(A.interior === true, tag);
      assert.ok(Number.isFinite(A.optcut.lower) && Number.isFinite(A.optcut.upper) && A.optcut.lower < A.optcut.value && A.optcut.value < A.optcut.upper, tag + ' interval');
    } else {         // calling everyone positive (or negative) is at least as good as any cutoff: the page must not present a cutoff as the optimum
      assert.ok(Math.abs(best - edge) < 1e-9, tag);
      assert.ok(A.interior === false, tag + ': flagged');
      if (Number.isFinite(A.optcut.internal)) { local++; assert.ok(A.optcut.youden < edge, tag + ': the reported local maximum is below the edge value'); } else { none++; assert.equal(A.nMaxima, 0, tag); }
    }
  }
  assert.ok(interior >= 20 && none >= 8 && local >= 2, `interior ${interior}, none ${none}, local only ${local}`);
});

test('D8c: the delta-method standard error of the optimal cutoff agrees with a parametric bootstrap from the coefficient covariance (both distributions)', () => {
  for (const [id, distr, lam] of [['schneider.log', 'logistic', 0.5], ['simA', 'logistic', 0.5], ['simA', 'normal', 0.5], ['simA', 'logistic', 0.3], ['simD', 'logistic', 0.5]]) {
    const A = analyse(id, { distr, lambda: lam }), r = A.regr, D = C._dist(distr), V = A.covCommon, rs = stream(4711);
    // Cholesky factor of the 4 x 4 covariance of (alpha0, alpha1, beta0, beta1)
    const L = V.map((row) => row.map(() => 0));
    for (let j = 0; j < 4; j++) { let d = V[j][j]; for (let k = 0; k < j; k++) d -= L[j][k] ** 2; L[j][j] = Math.sqrt(d); for (let i = j + 1; i < 4; i++) { let s = V[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / L[j][j]; } }
    const xs = [], x0 = A.optcut.internal, se = A.optcut.se;
    for (let b = 0; b < 4000; b++) {
      const z = [rs.z(), rs.z(), rs.z(), rs.z()], d = L.map((row) => row.reduce((t, v, j) => t + v * z[j], 0));
      const a0 = r.alpha0 + d[0], a1 = r.alpha1 + d[1], b0 = r.beta0 + d[2], b1 = r.beta1 + d[3];
      const J = (x) => 2 * (lam * (1 - D.p(a1 + b1 * x)) + (1 - lam) * D.p(a0 + b0 * x)) - 1;
      let bx = NaN, bj = -Infinity; const lo = x0 - 10 * se, w = 20 * se;
      for (let i = 0; i <= 400; i++) { const x = lo + w * i / 400, j = J(x); if (j > bj) { bj = j; bx = x; } }
      let a = bx - w / 400, c = bx + w / 400; const g = (Math.sqrt(5) - 1) / 2;
      for (let it = 0; it < 50; it++) { const x1 = c - g * (c - a), x2 = a + g * (c - a); if (J(x1) > J(x2)) c = x2; else a = x1; }
      xs.push((a + c) / 2);
    }
    const mean = xs.reduce((t, v) => t + v, 0) / xs.length, sd = Math.sqrt(xs.reduce((t, v) => t + (v - mean) ** 2, 0) / (xs.length - 1));
    assert.ok(Math.abs(sd / se - 1) < 0.06, `${id} ${distr} lambda ${lam}: delta ${se}, bootstrap ${sd}`);
  }
});

test('D8 (AUC): the exact area equals Simpson integration of sensitivity over specificity; R\'s trapezoidal value is shown beside it and is within 1e-4', () => {
  for (const id of ['schneider.log', 'simA', 'simD']) for (const distr of ['logistic', 'normal']) for (const equalvar of [false, true]) {
    const A = analyse(id, { distr, equalvar }), r = A.regr, D = C._dist(distr);
    const m0 = -r.alpha0 / r.beta0, m1 = -r.alpha1 / r.beta1, sd = Math.max(1 / r.beta0, 1 / r.beta1), lo = Math.min(m0, m1) - 60 * sd, hi = Math.max(m0, m1) + 60 * sd, N = 200000, h = (hi - lo) / N;
    let S = 0; for (let i = 0; i <= N; i++) { const x = lo + i * h; S += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * (1 - D.p(r.alpha1 + r.beta1 * x)) * r.beta0 * D.d(r.alpha0 + r.beta0 * x); } S *= h / 3;
    assert.ok(Math.abs(A.aucExact - S) < 1e-10, `${id} ${distr} ${equalvar}: ${A.aucExact} against ${S}`);
    assert.ok(Math.abs(A.auc.AUC - S) < 1e-4, `${id} ${distr}: R rule ${A.auc.AUC}`);
  }
  // closed forms: equal distributions 0.5; logistic with equal scale and distance d: (e^d (d - 1) + 1) / (e^d - 1)^2 * e^d ... written as the integral's known value at d = 1
  assert.ok(Math.abs(C.aucExact({ alpha0: 0, alpha1: 0, beta0: 1, beta1: 1 }, 'logistic') - 0.5) < 1e-12);
  const d = 1, e = Math.exp(d), closed = e * (e - 1 - d) / ((e - 1) * (e - 1));   // P(X1 > X0) for two unit logistics d apart
  assert.ok(Math.abs(C.aucExact({ alpha0: 0, alpha1: -d, beta0: 1, beta1: 1 }, 'logistic') - closed) < 1e-12, 'logistic closed form ' + closed);
  assert.ok(Math.abs(C.aucExact({ alpha0: 0, alpha1: -1, beta0: 1, beta1: 1 }, 'normal') - C._pnorm(1 / Math.SQRT2)) < 1e-14);
});

// ---- neighbouring cases --------------------------------------------------------------------------------------
test('unit of the cutoff: x1000, x0.001 and x1e6 give the same sensitivity, specificity and AUC, and the cutoff in the new unit (also with log cutoff)', () => {
  const base = rowsOf('simA');
  for (const o of [{}, { distr: 'normal' }, { model: 'DIDS' }]) {
    const A = C.analyse(base, o);
    for (const f of [1000, 0.001, 1e6]) {
      const S = C.analyse(base.map((r) => Object.assign({}, r, { cutoff: r.cutoff * f })), o), tag = JSON.stringify(o) + ' x' + f;
      assert.ok(Math.abs(S.optcut.value / f / A.optcut.value - 1) < 1e-7, tag + ' cutoff');
      assert.ok(Math.abs(S.optcut.lower / f / A.optcut.lower - 1) < 1e-6 && Math.abs(S.optcut.upper / f / A.optcut.upper - 1) < 1e-6, tag + ' interval');
      assert.ok(Math.abs(S.atOptcut.Sens - A.atOptcut.Sens) < 1e-7 && Math.abs(S.atOptcut.Spec - A.atOptcut.Spec) < 1e-7 && Math.abs(S.aucExact - A.aucExact) < 1e-7, tag);
    }
  }
  const A = C.analyse(base, { logCutoff: true });
  for (const f of [1000, 0.001]) { const S = C.analyse(base.map((r) => Object.assign({}, r, { cutoff: r.cutoff * f })), { logCutoff: true });
    assert.ok(Math.abs(S.optcut.value / f / A.optcut.value - 1) < 1e-6 && Math.abs(S.atOptcut.Sens - A.atOptcut.Sens) < 1e-6 && Math.abs(S.fit.remlCrit - A.fit.remlCrit) < 1e-6, 'log x' + f); }
  refusal(() => C.fit(base.map((r) => Object.assign({}, r, { cutoff: r.cutoff - 20 })), { logCutoff: true }), /no logarithm/);
});

test('row order: shuffled and reversed rows give the same fit', () => {
  const base = rowsOf('simA'), rs = stream(7);
  for (const o of [{}, { model: 'DIDS' }]) {
    const A = C.analyse(base, o);
    for (let t = 0; t < 3; t++) {
      const sh = t === 2 ? base.slice().reverse() : base.slice(); if (t < 2) for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(rs.u() * (i + 1)); [sh[i], sh[j]] = [sh[j], sh[i]]; }
      const S = C.analyse(sh, o);
      assert.ok(Math.abs(S.fit.remlCrit - A.fit.remlCrit) < 1e-8 && Math.abs(S.optcut.value - A.optcut.value) < 1e-7 && Math.abs(S.optcut.lower - A.optcut.lower) < 1e-6 && Math.abs(S.atOptcut.Sens - A.atOptcut.Sens) < 1e-8);
    }
  }
});

test('swapping the roles of the groups (TP<->TN, FN<->FP, marker reversed) swaps sensitivity and specificity, with their intervals', () => {
  const base = rowsOf('simA'), A = C.analyse(base, {}), S = C.analyse(base.map((r) => ({ study: r.study, cutoff: -r.cutoff, TP: r.TN, TN: r.TP, FP: r.FN, FN: r.FP })), {});
  assert.ok(Math.abs(A.optcut.value + S.optcut.value) < 1e-7);
  assert.ok(Math.abs(A.atOptcut.Sens - S.atOptcut.Spec) < 1e-9 && Math.abs(A.atOptcut.Spec - S.atOptcut.Sens) < 1e-9 && Math.abs(A.aucExact - S.aucExact) < 1e-9);
  const a = C.diagstats(A.fit, { cutoffs: [25] })[0], s = C.diagstats(S.fit, { cutoffs: [-25] })[0];
  for (const [p, q] of [['Sens', 'Spec'], ['lowerSens', 'lowerSpec'], ['upperSens', 'upperSpec'], ['Spec', 'Sens'], ['lowerSpec', 'lowerSens']]) assert.ok(Math.abs(a[p] - s[q]) < 1e-9, p);
});

test('few studies and few cutoffs: one study, two studies, one cutoff per study, one cutoff in all', () => {
  const base = rowsOf('simA');
  refusal(() => C.fit(base.filter((r) => r.study === 'Study 02'), {}), /At least two studies/);
  const k2 = base.filter((r) => r.study === 'Study 01' || r.study === 'Study 02');
  refusal(() => C.fit(k2, { model: 'DIDS' }), /Too few rows/);
  const F2 = C.fit(k2, { model: 'CI' }); assert.equal(F2.k, 2); assert.ok(Number.isFinite(F2.remlCrit));
  // one cutoff per study (different between studies): the default model has as many study effects as values and is refused; CI is fitted
  const by = {}; base.forEach((r) => { (by[r.study] = by[r.study] || []).push(r); }); const single = Object.keys(by).map((s, i) => by[s][i % by[s].length]);
  refusal(() => C.fit(single, { model: 'CICS' }), /Too few rows for model CICS/);
  assert.ok(Number.isFinite(C.analyse(single, { model: 'CI' }).optcut.value));
  refusal(() => C.fit(base.map((r) => Object.assign({}, r, { cutoff: 20 })), {}), /same cutoff/);
  // zero cells: refused without an increment, never NaN
  refusal(() => C.fit(base, { incr: 0 }), /A cell is 0 and the continuity increment is 0/);
  // a marker where smaller values indicate disease: no summary, with the reason
  const rev = C.analyse(base.map((r) => Object.assign({}, r, { cutoff: -r.cutoff })), {}); assert.match(rev.refused, /slope is not positive/); assert.equal(rev.optcut, undefined);
});

// ---- the fit: an independent REML criterion and a search from random starts -----------------------------------
const ZS = { CI: ['1'], DI: ['1', 'G'], CS: ['C'], DS: ['C', 'GC'], CICS: ['1', 'C'], DICS: ['1', 'C', 'G'], CIDS: ['1', 'C', 'GC'], DIDS: ['1', 'G', 'C', 'GC'] };
function chol(A) { const n = A.length, L = A.map((r) => r.map(() => 0)); for (let j = 0; j < n; j++) { let d = A[j][j]; for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k]; if (!(d > 0)) return null; L[j][j] = Math.sqrt(d); for (let i = j + 1; i < n; i++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / L[j][j]; } } return L; }
const fsolve = (L, b) => { const x = []; for (let i = 0; i < L.length; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x.push(s / L[i][i]); } return x; };
// rows of the linear mixed model as diagmeta builds them (R/diagmeta.R section 6): non-diseased first, then diseased
function lmmRows(F) { const D = C._dist(F.distr), nr = F.rows.length, out = []; for (let g = 0; g < 2; g++) F.rows.forEach((r, i) => { const v = { 1: 1, G: g, C: r.c, GC: g * r.c };
  out.push({ s: r.s, x: F.equalvar ? [1, g, r.c] : [1, g, r.c, g * r.c], z: ZS[F.model].map((nm) => v[nm]), y: D.q(g === 0 ? (r.TN + F.incr) / (r.FP + r.TN + 2 * F.incr) : (r.FN + F.incr) / (r.TP + r.FN + 2 * F.incr)), w: F.w[g * nr + i] }); }); return out; }
// -2 x restricted log-likelihood profiled over the coefficients and the residual variance, by dense matrices:
// V = W^-1 + Z S Z' (S relative to the residual variance), crit = log|V| + log|X'V^-1X| + (n-p)(1 + log(2 pi r2/(n-p)))
function remlCrit(rows, S) { const n = rows.length, p = rows[0].x.length, q = rows[0].z.length, V = rows.map(() => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if (rows[i].s !== rows[j].s) continue; let v = 0; for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) v += rows[i].z[a] * S[a][b] * rows[j].z[b]; V[i][j] = v + (i === j ? 1 / rows[i].w : 0); }
  const L = chol(V); if (!L) return Infinity; let ld = 0; for (let i = 0; i < n; i++) ld += 2 * Math.log(L[i][i]);
  const Xt = []; for (let b = 0; b < p; b++) Xt.push(fsolve(L, rows.map((r) => r.x[b]))); const yt = fsolve(L, rows.map((r) => r.y));
  const P = Xt.map((a) => Xt.map((b) => a.reduce((t, v, i) => t + v * b[i], 0))), R = chol(P); if (!R) return Infinity;
  const t = fsolve(R, Xt.map((c) => c.reduce((s, v, i) => s + v * yt[i], 0))), r2 = yt.reduce((s, v) => s + v * v, 0) - t.reduce((s, v) => s + v * v, 0); let ldr = 0; for (let a = 0; a < p; a++) ldr += 2 * Math.log(R[a][a]);
  return ld + ldr + (n - p) * (1 + Math.log(2 * Math.PI * r2 / (n - p))); }

test('optimiser: the REML criterion the page reports equals an independent dense computation, and 30 random starts of a plain compass search never find a lower one', () => {
  const cases = [['simD', 'DI', false, null], ['simD', 'CICS', false, null], ['simD', 'DS', true, null], ['simA', 'CICS', false, null], ['simA', 'CI', false, /0[12]$/], ['simA', 'CIDS', false, /0[12]$/], ['simA', 'DIDS', false, /0[123]$/]];
  let multi = 0;
  for (const [id, model, equalvar, pick] of cases) {
    const data = rowsOf(id).filter((r) => !pick || pick.test(r.study)), F = C.fit(data, { model, equalvar, logCutoff: C.EXAMPLES[id].log }), rows = lmmRows(F), q = ZS[model].length, tag = `${id} ${model}`;
    const mine = remlCrit(rows, F.Sigma.map((r) => r.map((v) => v / (F.sigma * F.sigma))));
    assert.ok(Math.abs(mine - F.remlCrit) < 1e-7, `${tag}: page ${F.remlCrit}, independent ${mine}`);
    if (!F.startsAgree) multi++;
    // search: theta = lower-triangular factor of the relative covariance, slope columns in units of the cutoff's root mean square
    const rms = Math.sqrt(F.rows.reduce((s, r) => s + r.c * r.c, 0) / F.rows.length), sc = ZS[model].map((nm) => (nm === 'C' || nm === 'GC' ? rms : 1)), m = q * (q + 1) / 2, rs = stream(12345);
    const f = (th) => { const Lm = sc.map(() => new Array(q).fill(0)); let t = 0; for (let j = 0; j < q; j++) for (let i = j; i < q; i++) Lm[i][j] = th[t++] / sc[i]; return remlCrit(rows, Lm.map((a) => Lm.map((b) => a.reduce((s, v, c) => s + v * b[c], 0)))); };
    let best = Infinity;
    for (let s = 0; s < 30; s++) { let th = []; for (let t = 0; t < m; t++) th.push(Math.pow(10, -2 + 4 * rs.u()) * (rs.u() < 0.5 ? -1 : 1) * (rs.u() < 0.15 ? 0 : 1)); let fx = f(th), h = 0.5;
      for (let it = 0; it < 300 && h > 1e-6; it++) { let imp = false; for (let t = 0; t < m; t++) for (const d of [h, -h]) { const t2 = th.slice(); t2[t] += d * Math.max(1, Math.abs(th[t])); const f2 = f(t2); if (f2 < fx - 1e-12) { th = t2; fx = f2; imp = true; } } if (!imp) h /= 2; }
      best = Math.min(best, fx); }
    assert.ok(best > F.remlCrit - 1e-6, `${tag}: a random start found ${best}, below the page's ${F.remlCrit}`);
    // every start the page itself reports ended at or above the value it shows
    assert.ok(F.startValues.every((v) => v > F.remlCrit - 1e-7), tag);
  }
  assert.ok(multi >= 3, 'cases with more than one local minimum: ' + multi);
});

test('all eight models, both distributions, equal and unequal spread: a fit or a stated refusal, never NaN; a boundary fit is flagged', () => {
  let n = 0, singular = 0, refused = 0;
  for (const model of C.MODELS) for (const distr of ['logistic', 'normal']) for (const equalvar of [false, true]) {
    const A = analyse('simD', { model, distr, equalvar }), F = A.fit; n++;
    assert.ok(Number.isFinite(F.remlCrit) && F.coef.every(Number.isFinite) && F.vcov.every((r) => r.every(Number.isFinite)), model);
    assert.equal(F.npar, (equalvar ? 3 : 4) + ZS[model].length * (ZS[model].length + 1) / 2 + 1);
    assert.ok(Math.abs(F.AIC - (F.remlCrit + 2 * F.npar)) < 1e-9 && Math.abs(F.BIC - (F.remlCrit + Math.log(F.nobs) * F.npar)) < 1e-9);
    // boundary: a zero variance or a correlation of +-1 among the study effects, judged here from the reported covariance
    const sd = F.Sigma.map((r, i) => Math.sqrt(Math.max(r[i], 0))); let onEdge = sd.some((v) => v < 1e-4 * F.sigma);
    if (!onEdge && sd.length > 1) { const Rm = F.Sigma.map((r, i) => r.map((v, j) => v / (sd[i] * sd[j]))), Lr = chol(Rm); onEdge = !Lr || Lr.some((r, i) => r[i] < 1e-3); }
    if (onEdge) { singular++; assert.equal(F.singular, true, `${model} ${distr} ${equalvar}: on the boundary but not flagged`); }
    if (A.refused) { refused++; assert.equal(A.optcut, undefined); continue; }
    for (const v of [A.optcut.value, A.optcut.lower, A.optcut.upper, A.atOptcut.Sens, A.atOptcut.Spec, A.aucExact, A.auc.AUC]) assert.ok(Number.isFinite(v), `${model} ${distr} ${equalvar}`);
    assert.ok(A.atOptcut.lowerSens < A.atOptcut.Sens && A.atOptcut.Sens < A.atOptcut.upperSens && A.atOptcut.lowerSpec < A.atOptcut.Spec && A.atOptcut.Spec < A.atOptcut.upperSpec);
    if (equalvar) assert.ok(Math.abs(A.regr.beta0 - A.regr.beta1) < 1e-12);
  }
  assert.equal(n, 32); assert.ok(singular >= 2, 'boundary fits: ' + singular);
});

test('D4 (a message that names an argument the function does not have): every argument in the R script the panel writes exists in diagmeta 0.5-1', () => {
  require('../../../../dta-sroc/cutoffs-panel.js');
  // formals copied from the package source: R/diagmeta.R l.181-190, R/diagstats.R l.77-81, plot types from R/plot.diagmeta.R l.97-98
  const FORMALS = { diagmeta: ['TP', 'FP', 'TN', 'FN', 'cutoff', 'studlab', 'data', 'distr', 'model', 'equalvar', 'lambda', 'log.cutoff', 'method.weights', 'level', 'incr', 'n.iter.max', 'tol', 'silent'],
    diagstats: ['x', 'cutoff', 'sens', 'spec', 'prevalence', 'level'] };
  const PLOTS = ['regression', 'cdf', 'survival', 'youden', 'roc', 'sroc', 'density', 'sensspec'];
  const code = C.rCode(rowsOf('simA'), { distr: 'normal', model: 'DIDS', equalvar: true, lambda: 0.3, logCutoff: true, weights: 'size', level: 0.9, incr: 0.25 }, { cutoffs: [20, 25], sens: 0.9, spec: 0.8, prevalence: 0.1 });
  const call = (name) => { const out = []; let i = -1; while ((i = code.indexOf(name + '(', i + 1)) >= 0) { let d = 0, j = i + name.length; for (; j < code.length; j++) { if (code[j] === '(') d++; else if (code[j] === ')') { d--; if (d === 0) break; } } out.push(code.slice(i + name.length + 1, j)); } return out; };
  const named = (args) => { const names = []; let d = 0, cur = ''; for (const ch of args + ',') { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { const m = /^\s*([A-Za-z.][A-Za-z0-9.]*)\s*=[^=]/.exec(cur); if (m) names.push(m[1]); cur = ''; } else cur += ch; } return names; };
  const dm = call('fit <- diagmeta'); assert.equal(dm.length, 1);
  for (const nm of named(dm[0])) assert.ok(FORMALS.diagmeta.includes(nm), 'diagmeta has no argument ' + nm);
  assert.deepEqual(named(dm[0]).sort(), ['data', 'distr', 'equalvar', 'incr', 'lambda', 'level', 'log.cutoff', 'method.weights', 'model', 'studlab'].sort());
  const ds = call('diagstats'); assert.ok(ds.length >= 3);
  for (const a of ds) for (const nm of named(a)) assert.ok(FORMALS.diagstats.includes(nm), 'diagstats has no argument ' + nm);
  const pl = /plot\(fit, which = c\(([^)]*)\)/.exec(code); assert.ok(pl);
  for (const w of pl[1].split(',').map((s) => s.trim().replace(/"/g, ''))) assert.ok(PLOTS.includes(w), 'plot.diagmeta has no plot ' + w);
  assert.match(code, /distr = "normal"/); assert.ok(!/distribution\s*=/.test(code));
  // the values are the ones chosen
  assert.match(code, /lambda = 0\.3/); assert.match(code, /log\.cutoff = TRUE/); assert.match(code, /method\.weights = "size"/); assert.match(code, /level = 0\.9, incr = 0\.25/);
});
