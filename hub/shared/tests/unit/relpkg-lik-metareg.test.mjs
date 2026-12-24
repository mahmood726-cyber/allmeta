// Related-package fault register, lane "lik": meta-regression (metatest rows 149-155, metaLik rows 143, 146,
// metansue row 174). These tests pin that the meta-regression page does not show these specific faults on the
// tested inputs. Expected values are derived here by independent matrix algebra and closed-form tail areas,
// never taken from the page.
//   149 residual tau^2 reported from the model without the last moderator
//   150 residual-heterogeneity test p-value NA whenever there is heterogeneity
//   152 iterative tau^2 returned as 0 as soon as one iterate is negative
//   153 permutation p-value one-sided beside two-sided p-values
//   154 residual-heterogeneity statistic built with random-effects coefficients
//   155 collinearity check on a raw determinant (moderator in small units refused)
//   143 log-likelihood df counting tau^2 twice;  146 log-likelihood constant omitted
//   174 joint (multi-row) hypothesis test using the wrong df
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { loadPage } from './p08-meta-regression-harness.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const E = require('../../../../meta-regression/estimator-panel.js');
const F = require('../../../../meta-regression/factor-panel.js');
const M = require('../../../../meta-regression/multimodel.js');
const plusCtx = vm.createContext({ console }); plusCtx.globalThis = plusCtx;
vm.runInContext(read('meta-regression/plus-engine.js'), plusCtx);
const Plus = plusCtx.AlmMetaPlus;

// ---- data: 11 studies, two moderators, clear residual heterogeneity -------------------------------------------
const yi = [0.12, 0.95, -0.40, 0.80, 0.03, 1.35, 0.55, 0.11, 0.77, 0.20, 0.64];
const vi = [0.04, 0.09, 0.02, 0.12, 0.05, 0.10, 0.03, 0.08, 0.06, 0.07, 0.05];
const x1 = [1, 3, 0, 6, 2, 7, 1, 5, 2, 6, 4], x2 = [10, 12, 15, 11, 18, 13, 17, 12, 14, 16, 11];
const mods = x1.map((a, i) => [a, x2[i]]);
const k = yi.length;

// ---- independent weighted least squares (Gauss-Jordan on the normal equations) ---------------------------------
function inv(A) {
  const n = A.length, W = A.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(W[r][c]) > Math.abs(W[p][c])) p = r;
    [W[c], W[p]] = [W[p], W[c]];
    const d = W[c][c]; for (let j = 0; j < 2 * n; j++) W[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = W[r][c]; for (let j = 0; j < 2 * n; j++) W[r][j] -= f * W[c][j]; }
  }
  return W.map(r => r.slice(n));
}
function logdet(A) {
  const n = A.length, W = A.map(r => r.slice()); let s = 0;
  for (let c = 0; c < n; c++) { s += Math.log(W[c][c]); for (let r = c + 1; r < n; r++) { const f = W[r][c] / W[c][c]; for (let j = c; j < n; j++) W[r][j] -= f * W[c][j]; } }
  return s;
}
function wfit(y, v, X, t) {
  const w = v.map(a => 1 / (a + t)), p = X[0].length;
  const A = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => X.reduce((s, r, i) => s + w[i] * r[a] * r[b], 0)));
  const Ai = inv(A), c = Array.from({ length: p }, (_, a) => X.reduce((s, r, i) => s + w[i] * r[a] * y[i], 0));
  const b = Ai.map(r => r.reduce((s, q, j) => s + q * c[j], 0));
  const res = y.map((yy, i) => yy - X[i].reduce((s, q, j) => s + q * b[j], 0));
  const B = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, bb) => X.reduce((s, r, i) => s + w[i] * w[i] * r[a] * r[bb], 0)));
  let tr = 0; for (let a = 0; a < p; a++) for (let bb = 0; bb < p; bb++) tr += Ai[a][bb] * B[bb][a];
  const sw = w.reduce((s, a) => s + a, 0);
  return { b, vb: Ai, res, w, sw, rss: res.reduce((s, r, i) => s + w[i] * r * r, 0), trP: sw - tr,
    sw2r2: res.reduce((s, r, i) => s + w[i] * w[i] * r * r, 0), logdetXWX: logdet(A) };
}
// upper tail of chi-square with an even number of df: exp(-x/2) * sum_{j < df/2} (x/2)^j / j!
function chisqUpperEven(x, df) { let s = 0, term = 1; for (let j = 0; j < df / 2; j++) { if (j) term *= x / 2 / j; s += term; } return Math.exp(-x / 2) * s; }
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: page ${a}, expected ${b}`);
const X = mods.map(r => [1, ...r]), p = 3;

test('149: residual tau^2 (DL) is that of the full two-moderator model, not of the model without the last moderator', () => {
  const fe = wfit(yi, vi, X, 0), full = (fe.rss - (k - p)) / fe.trP;
  const X1 = mods.map(r => [1, r[0]]), fe1 = wfit(yi, vi, X1, 0), reduced = (fe1.rss - (k - 2)) / fe1.trP;
  const fe0 = wfit(yi, vi, yi.map(() => [1]), 0), nullModel = (fe0.rss - (k - 1)) / fe0.trP;
  const r = E.fit({ yi, vi, mods, method: 'DL', test: 'z' });
  close(r.tau2, full, 1e-10, 'DL tau2 of the full model');
  assert.ok(Math.abs(full - reduced) > 1e-3 && Math.abs(full - nullModel) > 1e-3, 'the three models have distinguishable tau2');
  assert.ok(Math.abs(r.tau2 - reduced) > 1e-3, 'not the tau2 of the model without the last moderator');
  // R^2 uses the intercept-only tau2 by the same estimator
  close(r.tau2_0, nullModel, 1e-10, 'intercept-only DL tau2');
});

test('150, 154: QE and its p-value are finite under heterogeneity and come from the 1/v fit', () => {
  const fe = wfit(yi, vi, X, 0);
  for (const method of ['DL', 'REML', 'ML', 'PM']) {
    const r = E.fit({ yi, vi, mods, method, test: 'z' });
    assert.ok(r.tau2 > 0.05, method + ': heterogeneous data');
    close(r.QE, fe.rss, 1e-10, method + ' QE');
    assert.equal(r.QEdf, k - p);
    close(r.QEp, chisqUpperEven(fe.rss, k - p), 1e-9, method + ' QE p-value (closed form, 8 df)');
    assert.ok(Number.isFinite(r.QEp) && r.QEp < 0.01);
  }
});

test('152: REML and ML tau^2 solve the score equation, or sit at 0 with a likelihood no lower than any positive value (200 simulated datasets)', () => {
  let s = 20261224; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
  const nrm = () => Math.sqrt(-2 * Math.log(rnd() + 1e-300)) * Math.cos(2 * Math.PI * rnd());
  let zeros = 0, interior = 0;
  for (let d = 0; d < 200; d++) {
    const kk = 6 + Math.floor(rnd() * 6), v = [], y = [], xs = [];
    const t2 = d % 2 ? 0 : 0.05;
    for (let i = 0; i < kk; i++) { v.push(0.02 + 0.2 * rnd()); xs.push([Math.round(10 * rnd())]); y.push(0.2 + 0.05 * xs[i][0] + Math.sqrt(v[i] + t2) * nrm()); }
    if (new Set(xs.map(r => r[0])).size < 3) continue;
    const Xd = xs.map(r => [1, r[0]]);
    for (const method of ['REML', 'ML']) {
      const r = E.fit({ yi: y, vi: v, mods: xs, method, test: 'z' });
      const ll = t => { const g = wfit(y, v, Xd, t); return -0.5 * (v.reduce((a, b) => a + Math.log(b + t), 0) + g.rss + (method === 'REML' ? g.logdetXWX : 0)); };
      // The panel's Fisher scoring halves a step that would cross 0, so a boundary estimate is 0 or a value
      // below 1e-10 of the smallest sampling variance (2.7e-15, 3.3e-14 here): zero for every displayed digit,
      // and in proportion to the variances, so it does not depend on the outcome's units.
      if (r.tau2 <= 1e-10 * Math.min(...v)) {
        zeros++;
        const l0 = ll(0);
        for (const t of [1e-4, 1e-3, 0.01, 0.03, 0.1, 0.3, 1]) assert.ok(l0 >= ll(t) - 1e-9, `${method} dataset ${d}: tau2 = 0 but the likelihood is higher at ${t}`);
      } else {
        interior++;
        const g = wfit(y, v, Xd, r.tau2), score = g.sw2r2 - (method === 'REML' ? g.trP : g.sw);
        assert.ok(Math.abs(score) <= 1e-6 * g.sw, `${method} dataset ${d}: score ${score} at tau2 ${r.tau2}`);
        assert.ok(ll(r.tau2) >= ll(0) - 1e-9, `${method} dataset ${d}: likelihood at the estimate is below that at 0`);
      }
    }
  }
  assert.ok(zeros > 40 && interior > 40, `both regimes covered (zero ${zeros}, interior ${interior})`);
});

test('153: the permutation p-value is two-sided (|statistic|), exact enumeration, against an independent refit', () => {
  const y6 = yi.slice(0, 6), v6 = vi.slice(0, 6), xs = [1, 3, 0, 6, 2, 7];
  const zOf = perm => {
    const Xp = perm.map(a => [1, a]), fe = wfit(y6, v6, Xp, 0), t2 = Math.max(0, (fe.rss - 4) / fe.trP), g = wfit(y6, v6, Xp, t2);
    return g.b[1] / Math.sqrt(g.vb[1][1]);
  };
  const zObs = zOf(xs); let two = 0, oneSided = 0, n = 0;
  const rec = (arr, m) => {
    if (m === 1) { const z = zOf(arr); n++; if (Math.abs(z) >= Math.abs(zObs) - 1e-9) two++; if (Math.sign(zObs) * z >= Math.abs(zObs) - 1e-9) oneSided++; return; }
    for (let i = 0; i < m; i++) { rec(arr, m - 1); const j = m % 2 ? 0 : i; [arr[j], arr[m - 1]] = [arr[m - 1], arr[j]]; }
  };
  rec(xs.slice(), 6);
  assert.equal(n, 720);
  const r = F.permutest({ yi: y6, vi: v6, mods: xs.map(a => [a]), method: 'DL', test: 'z' }, { exact: true });
  assert.equal(r.iterations, 720);
  close(r.zval[1], zObs, 1e-9, 'observed slope statistic');
  close(r.pval[1], two / 720, 1e-12, 'two-sided permutation p');
  assert.ok(two > oneSided, 'the two-sided count differs from the one-sided count on this input');
});

test('174: joint tests use the number of rows as df (chi-square), or F on (rows, k - p)', () => {
  const rz = E.fit({ yi, vi, mods, method: 'REML', test: 'z' });
  const g = wfit(yi, vi, X, rz.tau2), V = [[g.vb[1][1], g.vb[1][2]], [g.vb[2][1], g.vb[2][2]]], Vi = inv(V), b = [g.b[1], g.b[2]];
  const QM = b[0] * (Vi[0][0] * b[0] + Vi[0][1] * b[1]) + b[1] * (Vi[1][0] * b[0] + Vi[1][1] * b[1]);
  const H = F.hypotheses(rz, [[0, 1, 0], [0, 0, 1]]);
  close(H.QM, QM, 1e-8, 'Wald chi-square'); assert.deepEqual(H.QMdf, [2, null]);
  close(H.QMp, Math.exp(-QM / 2), 1e-9, 'chi-square p on 2 df (closed form)');
  close(rz.QMp, Math.exp(-QM / 2), 1e-9, 'omnibus QM p on 2 df');
  const residualDfP = chisqUpperEven(QM, k - p);
  assert.ok(Math.abs(H.QMp - residualDfP) > 0.05, 'not the p-value on the residual df (the metansue fault)');
  // Knapp-Hartung: F = QM_z * (k - p) / RSS / 2 on (2, k - p); upper tail of F(2, d) is (1 + 2F/d)^(-d/2)
  const rk = E.fit({ yi, vi, mods, method: 'REML', test: 'knha' });
  const Fk = QM / (g.rss / (k - p)) / 2, Hk = F.hypotheses(rk, [[0, 1, 0], [0, 0, 1]]);
  close(Hk.QM, Fk, 1e-8, 'F statistic'); assert.deepEqual(Hk.QMdf, [2, k - p]);
  close(Hk.QMp, Math.pow(1 + 2 * Fk / (k - p), -(k - p) / 2), 1e-9, 'F p-value (closed form)');
  // a single row is the coefficient's own test
  const H1 = F.hypotheses(rz, [[0, 0, 1]]);
  close(H1.QM, (g.b[2] * g.b[2]) / g.vb[2][2], 1e-8, 'one-row Wald'); assert.deepEqual(H1.QMdf, [1, null]);
});

test('143, 146: log-likelihood includes the normal constant, and df counts tau^2 once', () => {
  const ml = E.fit({ yi, vi, mods, method: 'ML', test: 'z' }), g = wfit(yi, vi, X, ml.tau2);
  const ll = -0.5 * (k * Math.log(2 * Math.PI) + vi.reduce((s, v) => s + Math.log(v + ml.tau2), 0) + g.rss);
  const mm = M.fit(yi, vi, mods, 'ML');
  close(mm.ll, ll, 1e-9, 'multimodel ML log-likelihood'); assert.equal(mm.df, p + 1);
  close(mm.AIC, -2 * ll + 2 * (p + 1), 1e-9, 'AIC'); close(mm.BIC, -2 * ll + (p + 1) * Math.log(k), 1e-9, 'BIC');
  const plus = Plus.compute({ yi, vi, mods, names: ['a', 'b'], interaction: false });
  assert.equal(plus.status, 'ok');
  close(plus.full.logLik, ll, 1e-8, 'ML panel log-likelihood'); close(plus.full.AIC, -2 * ll + 2 * (p + 1), 1e-8, 'ML panel AIC');
  // REML, metafor's constants: -(k-p)/2 log(2 pi) + 1/2 log|X'X| - 1/2 sum log(v + tau2) - 1/2 log|X'WX| - RSS/2
  const re = E.fit({ yi, vi, mods, method: 'REML', test: 'z' }), gr = wfit(yi, vi, X, re.tau2);
  const XtX = wfit(yi, vi.map(() => 1), X, 0).logdetXWX;
  const llR = -0.5 * ((k - p) * Math.log(2 * Math.PI) + vi.reduce((s, v) => s + Math.log(v + re.tau2), 0) + gr.rss + gr.logdetXWX) + 0.5 * XtX;
  const mr = M.fit(yi, vi, mods, 'REML');
  close(mr.ll, llR, 1e-9, 'multimodel REML log-likelihood'); assert.equal(mr.df, p + 1);
  // the likelihood-ratio test of the last moderator: 1 df, p = erfc-free check through chi-square(2) is not
  // available, so only the df and the statistic are pinned
  const red = E.fit({ yi, vi, mods: mods.map(r => [r[0]]), method: 'ML', test: 'z' }), g1 = wfit(yi, vi, mods.map(r => [1, r[0]]), red.tau2);
  const ll1 = -0.5 * (k * Math.log(2 * Math.PI) + vi.reduce((s, v) => s + Math.log(v + red.tau2), 0) + g1.rss);
  assert.equal(plus.comparison.df, 1); close(plus.comparison.LRT, 2 * (ll - ll1), 1e-6, 'LRT');
});

test('unit scaling of the effects (x1e-4, x1e3): estimates scale exactly; p-values, I2, R2 unchanged (all estimators, panel + main page + ML panel)', () => {
  for (const method of E.METHODS) for (const tst of ['z', 'knha']) {
    const b = E.fit({ yi, vi, mods, method, test: tst });
    for (const c of [1e-4, 1e3]) {
      const s = E.fit({ yi: yi.map(y => y * c), vi: vi.map(v => v * c * c), mods, method, test: tst }), tag = `${method}/${tst} x${c}`;
      close(s.tau2 / (c * c), b.tau2, 1e-9, tag + ' tau2');
      s.beta.forEach((v, j) => close(v / c, b.beta[j], 1e-9, tag + ' beta' + j));
      s.coef.forEach((q, j) => { close(q.se / c, b.coef[j].se, 1e-9, tag + ' se' + j); assert.ok(Math.abs(q.p - b.coef[j].p) < 1e-10, tag + ' p' + j); });
      for (const key of ['QEp', 'QMp', 'I2', 'R2', 'H2']) assert.ok(Math.abs(s[key] - b[key]) < 1e-8, `${tag} ${key}: ${s[key]} vs ${b[key]}`);
    }
  }
  const run = loadPage(), se = vi.map(Math.sqrt), base = run({ yi, se, x: x1 }).result;
  // hand check of the page's slope p-value is in p08-*.test.mjs; here: equivariance
  for (const c of [1e-4, 1e3]) {
    const s = run({ yi: yi.map(y => y * c), se: se.map(v => v * c), x: x1 }).result;
    close(s.slope / c, base.slope, 1e-10, 'page slope x' + c); close(s.tau2_pm / (c * c), base.tau2_pm, 1e-9, 'page tau2 x' + c);
    for (const key of ['slope_p', 'QE_p', 'R2_tau2']) assert.ok(Math.abs(s[key] - base[key]) < 1e-10, `page ${key} x${c}`);
  }
  const pb = Plus.compute({ yi, vi, mods, names: ['a', 'b'], interaction: false });
  for (const c of [1e-4, 1e3]) {
    const s = Plus.compute({ yi: yi.map(y => y * c), vi: vi.map(v => v * c * c), mods, names: ['a', 'b'], interaction: false });
    assert.equal(s.status, 'ok');
    close(s.full.tau2 / (c * c), pb.full.tau2, 1e-7, 'ML panel tau2 x' + c);
    assert.ok(Math.abs(s.comparison.pval - pb.comparison.pval) < 1e-9, 'ML panel LRT p x' + c);
    close(s.full.logLik + k * Math.log(c), pb.full.logLik, 1e-8, 'ML panel logLik shifts by -k log c');
  }
});

test('155, moderator units (x1e-4, x1e4): slope scales exactly, intercept, tau2 and p unchanged; a small-unit moderator is not called collinear', () => {
  for (const method of ['REML', 'DL', 'PM', 'ML']) {
    const b = E.fit({ yi, vi, mods, method, test: 'z' });
    for (const c of [1e-4, 1e4]) {
      const s = E.fit({ yi, vi, mods: mods.map(r => [r[0] * c, r[1]]), method, test: 'z' }), tag = `${method} moderator x${c}`;
      close(s.beta[1] * c, b.beta[1], 1e-9, tag + ' slope'); close(s.beta[0], b.beta[0], 1e-9, tag + ' intercept');
      close(s.beta[2], b.beta[2], 1e-9, tag + ' other slope'); close(s.tau2, b.tau2, 1e-9, tag + ' tau2');
      assert.ok(Math.abs(s.coef[1].p - b.coef[1].p) < 1e-10 && Math.abs(s.QMp - b.QMp) < 1e-10, tag + ' p-values');
    }
  }
  const run = loadPage(), se = vi.map(Math.sqrt), base = run({ yi, se, x: x1 }).result;
  for (const c of [1e-4, 1e4, 1e-6]) {
    const s = run({ yi, se, x: x1.map(v => v * c) }).result;
    close(s.slope * c, base.slope, 1e-9, 'page slope, moderator x' + c); close(s.intercept, base.intercept, 1e-9, 'page intercept');
    close(s.tau2_pm, base.tau2_pm, 1e-9, 'page tau2'); assert.ok(Math.abs(s.slope_p - base.slope_p) < 1e-10, 'page slope p');
  }
  const mb = M.fit(yi, vi, mods, 'ML');
  for (const c of [1e-4, 1e4, 1e-6]) {
    const s = M.fit(yi, vi, mods.map(r => [r[0] * c, r[1]]), 'ML');
    close(s.b[1] * c, mb.b[1], 1e-8, 'multimodel slope, moderator x' + c); close(s.ll, mb.ll, 1e-9, 'multimodel logLik');
  }
  // truly collinear columns are still refused
  assert.throws(() => E.fit({ yi, vi, mods: x1.map(a => [a, 2 * a]), method: 'REML', test: 'z' }), /not of full rank/);
});

test('155, ML panel: metafor\'s raw full-rank gate (eigenvalue of X\'X <= 1e-7) is kept on purpose; the refusal carries a visible rescale hint', () => {
  const pb = Plus.compute({ yi, vi, mods, names: ['a', 'b'], interaction: false });
  for (const c of [1e-4, 1e4]) {
    const s = Plus.compute({ yi, vi, mods: mods.map(r => [r[0] * c, r[1]]), names: ['a', 'b'], interaction: false });
    assert.equal(s.status, 'ok', 'moderator x' + c + ' is fitted');
    close(s.full.beta[1] * c, pb.full.beta[1], 1e-7, 'ML panel slope, moderator x' + c);
    assert.ok(Math.abs(s.comparison.pval - pb.comparison.pval) < 1e-9);
  }
  // sum of squares of the moderator below 1e-7: metafor 4.8 stops with this message, and so does the panel
  const tiny = Plus.compute({ yi, vi, mods: mods.map(r => [r[0] * 1e-6, r[1]]), names: ['a', 'b'], interaction: false });
  assert.equal(tiny.status, 'refused'); assert.match(tiny.reason, /not of full rank/);
  const ui = read('meta-regression/plus-ui.js');
  const rank = ui.match(/const RANK=(\/[^;]+\/);/); assert.ok(rank, 'the UI has a rank-refusal pattern');
  assert.ok(new RegExp(rank[1].slice(1, -1)).test(tiny.reason), 'the refusal triggers the hint');
  assert.match(ui, /Hint: if the moderators are on very different scales[^']*rescale them/);
});
