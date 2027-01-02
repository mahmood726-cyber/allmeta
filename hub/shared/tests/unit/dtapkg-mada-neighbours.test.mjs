// DTA package audit register (24 Dec 2026), lane A (mada): neighbouring cases on the same Ahmadmeta code.
// Row order, mirror swap (TP<->TN, FN<->FP), a second optimiser start, 1-3 studies, unreadable cells.
// Expected values come from symmetry arguments or from an independent likelihood written here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadDtaSroc, examples } from './helpers/dta-sroc-app.mjs';

const require = createRequire(import.meta.url);
const P = require('../../../../dta-sroc/phm-panel.js');
const U = require('../../../../dta-sroc/uni-panel.js');
const B = require('../../../../shared/dta-bivariate.js');
const EX = examples();
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const S7 = [[80, 40, 20, 160], [95, 5, 5, 95], [60, 30, 40, 170], [88, 12, 12, 88], [70, 50, 30, 150], [92, 8, 8, 192], [55, 45, 45, 155]].map((a, i) => ({ label: 'S' + (i + 1), TP: a[0], FP: a[1], FN: a[2], TN: a[3] }));
const low = (s) => ({ tp: s.TP, fp: s.FP, fn: s.FN, tn: s.TN });
const mirror = (s) => ({ label: s.label, TP: s.TN, TN: s.TP, FN: s.FP, FP: s.FN });       // disease and non-disease change places

test('mirror swap (TP<->TN, FN<->FP): pooled sensitivity and specificity change places; the odds ratio does not move', () => {
  const sw = S7.map(mirror);
  for (const method of ['fixed', 'mm', 'vc', 'ml', 'reml']) {
    const a = B.fit(S7.map(low), { method }), b = B.fit(sw.map(low), { method }), tol = method === 'ml' || method === 'reml' ? 1e-6 : 1e-12;
    assert.ok(near(a.sens, b.spec, tol) && near(a.spec, b.sens, tol), `${method}: ${a.sens} / ${b.spec}; ${a.spec} / ${b.sens}`);
    assert.ok(near(a.dor, b.dor, 10 * tol)); assert.ok(near(a.lrPos, 1 / b.lrNeg, 10 * tol));
    assert.ok(near(a.sensCI[0], b.specCI[0], tol) && near(a.sensCI[1], b.specCI[1], tol));
    assert.ok(near(a.Psi[0][0], b.Psi[1][1], 1e-4) && near(a.Psi[0][1], b.Psi[0][1], 1e-4));
  }
  for (const method of ['DSL', 'MH']) {
    const d = U.pool(S7, { type: 'DOR', method }), ds = U.pool(sw, { type: 'DOR', method });
    assert.ok(near(d.ratio, ds.ratio, 1e-12) && near(d.se, ds.se, 1e-12));
  }
  // per study: LR+ of the mirrored table is 1 / LR- of the original (pooled values need not obey this: different weights)
  const m = P.madad(S7, {}), ms = P.madad(sw, {});
  m.rows.forEach((r, i) => { assert.ok(near(ms.rows[i].sens, r.spec, 1e-14) && near(ms.rows[i].posLR, 1 / r.negLR, 1e-12) && near(ms.rows[i].DOR, r.DOR, 1e-12)); assert.deepEqual(ms.rows[i].sensCI, r.specCI); });
});

test('row order: reversing or rotating the studies changes no pooled result', () => {
  const orders = [S7.slice().reverse(), S7.slice(3).concat(S7.slice(0, 3))];
  const a = B.fit(S7.map(low)), u = U.pool(S7, { type: 'posLR', method: 'DSL' }), m = U.pool(S7, { type: 'negLR', method: 'MH' }), p = P.phm(S7, { hetero: true });
  for (const o of orders) {
    const b = B.fit(o.map(low));
    assert.ok(near(a.sens, b.sens, 1e-9) && near(a.spec, b.spec, 1e-9) && near(a.logLik, b.logLik, 1e-9) && near(a.auc.rg[0], b.auc.rg[0], 1e-8));
    assert.ok(near(U.pool(o, { type: 'posLR', method: 'DSL' }).estimate, u.estimate, 1e-12) && near(U.pool(o, { type: 'posLR', method: 'DSL' }).tau2_lower, u.tau2_lower, 1e-9));
    assert.ok(near(U.pool(o, { type: 'negLR', method: 'MH' }).estimate, m.estimate, 1e-12));
    const q = P.phm(o, { hetero: true }); assert.ok(near(q.theta, p.theta, 1e-9) && near(q.tau2, p.tau2, 1e-7));
  }
});

// Independent restricted / full log-likelihood of the bivariate normal model (means profiled out), with mada's Jacobian term.
function logLik(rows, par, reml) {
  const c = rows.some((r) => !r.tp || !r.fp || !r.fn || !r.tn) ? 0.5 : 0;
  const st = rows.map((r) => { const tp = r.tp + c, fp = r.fp + c, fn = r.fn + c, tn = r.tn + c, se = tp / (tp + fn), f = fp / (fp + tn);
    return { y: [Math.log(se / (1 - se)), Math.log(f / (1 - f))], s: [1 / tp + 1 / fn, 1 / fp + 1 / tn], j: Math.log(1 / se + 1 / (1 - se)) + Math.log(1 / f + 1 / (1 - f)) }; });
  const Psi = [[par[0] * par[0], par[0] * par[1]], [par[0] * par[1], par[1] * par[1] + par[2] * par[2]]];
  const A = [[0, 0], [0, 0]], b = [0, 0], W = []; let ld = 0;
  for (const s of st) { const a = Psi[0][0] + s.s[0], d = Psi[1][1] + s.s[1], o = Psi[0][1], det = a * d - o * o, w = [[d / det, -o / det], [-o / det, a / det]];
    W.push(w); ld += Math.log(det); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { A[i][j] += w[i][j]; b[i] += w[i][j] * s.y[j]; } }
  const dA = A[0][0] * A[1][1] - A[0][1] * A[1][0], mu = [(A[1][1] * b[0] - A[0][1] * b[1]) / dA, (A[0][0] * b[1] - A[1][0] * b[0]) / dA];
  let q = 0; st.forEach((s, i) => { const r = [s.y[0] - mu[0], s.y[1] - mu[1]], w = W[i]; q += r[0] * r[0] * w[0][0] + 2 * r[0] * r[1] * w[0][1] + r[1] * r[1] * w[1][1]; });
  return -0.5 * (2 * st.length - (reml ? 2 : 0)) * Math.log(2 * Math.PI) - 0.5 * ld - 0.5 * q - (reml ? 0.5 * Math.log(dA) : 0) + st.reduce((a, s) => a + s.j, 0);
}
function nelderMead(f, x0) {   // maximise
  const n = x0.length; let S = [x0.slice()]; for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += 0.5; S.push(x); } let F = S.map(f);
  for (let it = 0; it < 4000; it++) {
    const idx = [...S.keys()].sort((a, b) => F[b] - F[a]); S = idx.map((i) => S[i]); F = idx.map((i) => F[i]);
    if (Math.abs(F[0] - F[n]) < 1e-13) break;
    const c = x0.map((_, j) => S.slice(0, n).reduce((a, s) => a + s[j], 0) / n), xr = c.map((v, j) => 2 * v - S[n][j]), fr = f(xr);
    if (fr > F[0]) { const xe = c.map((v, j) => 3 * v - 2 * S[n][j]), fe = f(xe); if (fe > fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
    else if (fr > F[n - 1]) { S[n] = xr; F[n] = fr; }
    else { const xc = c.map((v, j) => 0.5 * v + 0.5 * S[n][j]), fc = f(xc); if (fc > F[n]) { S[n] = xc; F[n] = fc; } else for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => 0.5 * v + 0.5 * S[0][j]); F[i] = f(S[i]); } }
  }
  return F[0];
}
test('optimiser starts: seven other starting points find no higher (restricted) likelihood than the page on mada\'s six example datasets', () => {
  const starts = [[0.1, 0, 0.1], [1, 0.5, 1], [1, -0.9, 0.3], [2, 1.5, 0.2], [0.5, -0.4, 2], [0.01, 0, 1.5], [1.5, 0, 0.01]];
  for (const [name, d] of Object.entries(EX)) for (const method of ['reml', 'ml']) {
    const rows = d.rows.map(low), f = B.fit(rows, { method });
    // the page's reported log-likelihood is the independent likelihood at the page's own Psi
    const L11 = Math.sqrt(f.Psi[0][0]), L21 = f.Psi[0][1] / L11, L22 = Math.sqrt(Math.max(0, f.Psi[1][1] - L21 * L21));
    assert.ok(near(f.logLik, logLik(rows, [L11, L21, L22], method === 'reml'), 1e-8), `${name} ${method}: log-likelihood ${f.logLik}`);
    const best = Math.max(...starts.map((s) => nelderMead((p) => logLik(rows, p, method === 'reml'), s)));
    assert.ok(best - f.logLik < 1e-6, `${name} ${method}: another start reaches ${best}, the page ${f.logLik}`);
  }
});

test('1, 2 and 3 studies; unreadable cells: the page says what it cannot fit and fits nothing silently', () => {
  const text = (n) => S7.slice(0, n).map((s) => [s.label, s.TP, s.FP, s.FN, s.TN].join(', ')).join('\n');
  for (const n of [1, 2, 3]) {
    const app = loadDtaSroc({ data: text(n) });
    assert.equal(app.fit(), null);
    assert.match(app.notes(), new RegExp('The bivariate model needs at least 4 studies with valid TP, FP, FN and TN counts \\(currently ' + n + '\\)'));
    assert.match(app.stats(), /Mean Se 0\.\d{3}/); assert.doesNotMatch(app.stats(), /Summary Se|AUC|AIC/);
    assert.equal(/Moses α/.test(app.stats()), n === 3);                                  // a regression line needs 3 points
  }
  const four = loadDtaSroc({ data: text(4) }); assert.ok(four.fit() && four.fit().k === 4);
  for (const bad of ['NA', '', 'abc', '12.5', '-3', '1e400']) {
    const app = loadDtaSroc({ data: text(7).replace('S2, 95, 5,', 'S2, 95, ' + bad + ',') });
    assert.equal(app.fit(), null, `cell "${bad}"`);
    assert.match(app.notes(), /Analysis blocked: correct all study rows before fitting any model/);
    assert.match(app.notes(), /Line 2 \(S2\)/);
  }
  // a study with no diseased participants is refused at entry on this page
  assert.match(loadDtaSroc({ data: text(7).replace('S2, 95, 5, 5, 95', 'S2, 0, 5, 0, 95') }).notes(), /TP \+ FN and FP \+ TN must both be positive/);
});

test('between-study correlation at +1 and -1: the fit converges and the summary point stays inside the data', () => {
  for (const sign of [1, -1]) {
    const rows = [-1.5, -1, -0.5, 0, 0.5, 1].map((t) => { const se = 1 / (1 + Math.exp(-(1.5 + t))), f = 1 / (1 + Math.exp(-(-1.5 + sign * t)));
      return { tp: Math.round(2000 * se), fn: 2000 - Math.round(2000 * se), fp: Math.round(2000 * f), tn: 2000 - Math.round(2000 * f) }; });
    const f = B.fit(rows);
    assert.equal(f.converged, true); assert.ok(Math.abs(f.corRandom) <= 1 && Math.abs(f.corRandom) > 0.999, `correlation ${f.corRandom}`);
    assert.ok(Math.sign(f.corRandom) === sign && f.sens > 0.6 && f.sens < 0.9 && f.spec > 0.7 && f.spec < 0.95);
    assert.ok(f.Psi[0][0] > 0.5 && f.Psi[1][1] > 0.5);
  }
});
