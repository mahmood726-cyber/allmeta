// Pins: the main engine (shared/ma-core.js) and the multimodel engine against the fault classes found in
// R gmeta 2.3-1 (row G5) and R metaLik 0.44.0 (rows M1-M3). Audit register:
// r-package-bug-registers/gmeta_metalik_statcheck_robvis_register.md (24 Dec 2026).
// Truth is computed here independently of the engine (closed forms for equal variances; the score equation solved by
// bisection otherwise), so the tests do not depend on either R package.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const M = require(path.join(root, 'shared/ma-core.js'));
const MM = require(path.join(root, 'meta-regression/multimodel.js'));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
// score of the (restricted) log-likelihood in tau2, written out directly
function score(y, v, t2, restricted) {
  const w = v.map((x) => 1 / (x + t2)), sw = w.reduce((a, b) => a + b, 0), mu = w.reduce((a, b, i) => a + b * y[i], 0) / sw;
  let s = 0; for (let i = 0; i < y.length; i++) s += w[i] * w[i] * ((y[i] - mu) ** 2 - (v[i] + t2));
  if (restricted) s += w.reduce((a, b) => a + b * b, 0) / sw;
  return s;
}
function solve(y, v, restricted) {
  if (score(y, v, 0, restricted) <= 0) return 0;
  let lo = 0, hi = 1; while (score(y, v, hi, restricted) > 0) hi *= 2;
  for (let i = 0; i < 300; i++) { const m = (lo + hi) / 2; if (score(y, v, m, restricted) > 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// gmeta's "REML" (GtauREML2, gmeta.r lines 479-502), ported to show what the fault does
function gmetaReml(th, sg) {
  const k = th.length, s2 = sg.map((x) => x * x); const mth = mean(th);
  let t = Math.max(0, th.reduce((a, b) => a + (b - mth) ** 2, 0) / (k - 1) - mean(s2)), ch = 1, n = 0;
  while (ch > 1e-5 && n++ < 1e5) { const w = s2.map((x) => 1 / (x + t)), sw = w.reduce((a, b) => a + b, 0), mu = w.reduce((a, b, i) => a + b * th[i], 0) / sw;
    const nt = w.reduce((a, b, i) => a + b * b * (k / (k - 1) * (th[i] - mu) ** 2 - s2[i]), 0) / w.reduce((a, b) => a + b * b, 0); ch = Math.abs(nt - t); t = nt; }
  return Math.max(0, t);
}
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

test('gmeta row G5: REML with unequal variances is the REML optimum, not gmeta\'s k/(k-1) approximation', () => {
  const y = [0.10, 0.30, 0.35, 0.65, 0.45, 0.15, -0.05, 0.50], se = [0.05, 0.25, 0.10, 0.30, 0.08, 0.20, 0.12, 0.35], v = se.map((x) => x * x);
  const truth = solve(y, v, true), page = M.tau2REML(y, v), g = gmetaReml(y, se);
  assert.ok(truth > 0); assert.ok(rel(page, truth) < 1e-6, `page ${page}, score root ${truth}`);
  assert.ok(Math.abs(score(y, v, page, true)) < 1e-6 * Math.abs(score(y, v, 0, true)));
  assert.ok(rel(g, truth) > 0.02, `the gmeta rule gives ${g} against ${truth}; the test data must separate the two`);
  // equal variances: the two rules agree, so parity checks on such data cannot see the fault
  const ve = y.map(() => 0.04); assert.ok(rel(gmetaReml(y, ve.map(Math.sqrt)), M.tau2REML(y, ve)) < 1e-3);
});

test('metaLik row M1: ML tau2 has no cap and no absolute tolerance (large and small outcome scales)', () => {
  // equal variances give a closed form: tau2 = max(0, mean((y - ybar)^2) - s2)
  const ys = [0.010, 0.031, 0.018, 0.042, 0.004, 0.027], vs = ys.map(() => 2e-5);       // the audit's small-scale example
  const cf = mean(ys.map((x) => (x - mean(ys)) ** 2)) - 2e-5;
  assert.ok(rel(M.tau2ML(ys, vs), cf) < 1e-8, `page ${M.tau2ML(ys, vs)}, closed form ${cf} (metaLik: 0.000185, 28% high)`);
  assert.ok(rel(cf, 0.000145) < 1e-9);
  const yb = [812.1, -50.3, 977.4, 455.0, 130.9, 640.2, 1010.7, 298.8, 520.5, 75.6], vb = yb.map(() => 100);
  const cb = mean(yb.map((x) => (x - mean(yb)) ** 2)) - 100;
  assert.ok(cb > 10000, 'beyond metaLik\'s search bound of 10,000'); assert.ok(rel(M.tau2ML(yb, vb), cb) < 1e-8);
  // unequal variances, rescaled from 1e-6 to 1e6: tau2 scales with the square of the unit
  const y = [0.10, 0.30, 0.35, 0.65, 0.45, 0.15, -0.05, 0.50], v = [0.05, 0.25, 0.10, 0.30, 0.08, 0.20, 0.12, 0.35].map((x) => x * x), base = solve(y, v, false);
  for (const c of [1e-6, 1e-3, 1, 1e3, 1e6]) {
    const t = M.tau2ML(y.map((x) => x * c), v.map((x) => x * c * c));
    assert.ok(rel(t, base * c * c) < 1e-6, `unit ${c}: page ${t}, expected ${base * c * c}`);
  }
});

test('metaLik row M2: homogeneous data give tau2 exactly 0 (metaLik returns about 7e-05)', () => {
  const y0 = [0.10, 0.12, 0.09, 0.11, 0.10, 0.13, 0.08, 0.11], v0 = y0.map(() => 0.04);
  for (const f of ['tau2ML', 'tau2REML', 'tau2DL', 'tau2PM']) assert.equal(M[f](y0, v0), 0, f);
  const fit = M.pool(y0, v0, { method: 'ML' }); assert.equal(fit.tau2, 0); assert.ok(Math.abs(fit.se - Math.sqrt(0.04 / 8)) < 1e-12);
});

test('metaLik row M3: the log-likelihood keeps the 2*pi constant and counts tau2 once (df 2 for an intercept-only model)', () => {
  const y = [0.10, 0.30, 0.35, 0.65, 0.45, 0.15, -0.05, 0.50], v = [0.05, 0.25, 0.10, 0.30, 0.08, 0.20, 0.12, 0.35].map((x) => x * x);
  // one moderator so that allSubsets has two models: intercept only, and intercept + x
  const res = MM.allSubsets({ y, v, names: ['x'], cols: [[1, 2, 3, 4, 5, 6, 7, 8]] }, { method: 'ML', crit: 'AIC', variance: 'revised' });
  const m0 = res.models.find((m) => m.mask.join('') === '0');
  const t2 = solve(y, v, false), w = v.map((x) => 1 / (x + t2)), mu = w.reduce((a, b, i) => a + b * y[i], 0) / w.reduce((a, b) => a + b, 0);
  const ll = -y.length / 2 * Math.log(2 * Math.PI) - 0.5 * v.reduce((a, x) => a + Math.log(x + t2), 0) - 0.5 * w.reduce((a, b, i) => a + b * (y[i] - mu) ** 2, 0);
  assert.ok(Math.abs(m0.ll - ll) < 1e-8, `page ${m0.ll}, formula with constant ${ll}`);
  assert.equal(m0.df, 2);
  const withoutConstant = ll + y.length / 2 * Math.log(2 * Math.PI); assert.ok(Math.abs(m0.ll - withoutConstant) > 1);
});
