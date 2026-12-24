// allmeta vs metaSEM 2.0 register, lane B (meta-regression), classes M2 / M1 / M3 / M4: engine-level pins.
//   M2 (register rows 2, 11, 101): R2 must compare the moderator model with a null model fitted to the SAME studies
//       by the same estimator. metaSEM: 30 studies, 8 without x, R2 .956 (null on 30) instead of .728 (null on 22).
//   M3 (rows 5, 120): rescaling the outcome (y x c, v x c^2) or the MODERATOR (x x c) must leave tau2 / c_y^2, R2,
//       QM, QE and the tests unchanged and scale the slope by c_y / c_x.
//   M4: a missing predictor is refused, never given a number.
// Data: makeData() in _rbug-msem-b-ref.mjs, 30 simulated studies (mulberry32 seed 20261224), 8 with no moderator
// and effects far from the regression line. Reference numbers below: hand GLS + score bisection in that file.
//   estimator  tau2_mod   tau2_null(22)  tau2_null(30)  R2 (a) same 22   R2 (b) null on 30
//   PM         0.029541   0.104796       0.623107       0.7181           0.9526
//   REML       0.023937   0.101035       0.622652       0.7631           0.9616
//   DL         0.018807   0.078259       0.548077       0.7597           0.9657
//   ML         0.019465   0.095501       0.601425       0.7962           0.9676
// These tests pass on main 0426cb1: the engines below do not show the fault on these inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { makeData, r2pair, metareg } from './_rbug-msem-b-ref.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const E = require('../../../../meta-regression/estimator-panel.js');
const NMR = require(fileURLToPath(new URL('shared/nma-meta-regression.js', root)));
const REF = { PM: [0.029541, 0.104796, 0.623107, 0.7181, 0.9526], REML: [0.023937, 0.101035, 0.622652, 0.7631, 0.9616],
  DL: [0.018807, 0.078259, 0.548077, 0.7597, 0.9657], ML: [0.019465, 0.095501, 0.601425, 0.7962, 0.9676] };
const all = makeData(), cc = all.filter((r) => r.x !== null);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

test('the data are as described and the reference reproduces the table above', () => {
  assert.equal(all.length, 30); assert.equal(cc.length, 22);
  assert.deepEqual(all.slice(0, 3).map((r) => [r.label, r.y, r.se, r.x]), [['S01', 1.1777, 0.128, 9.6], ['S02', -0.4737, 0.153, 1.7], ['S03', -0.7023, 0.125, null]]);
  for (const m of Object.keys(REF)) {
    const r = r2pair(all, m), want = REF[m];
    [r.tau2_mod, r.tau2_null_cc, r.tau2_null_all].forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 6e-7, m + ' tau2 ' + i + ': ' + v));
    assert.equal(r.R2_a.toFixed(4), want[3].toFixed(4)); assert.equal(r.R2_b.toFixed(4), want[4].toFixed(4));
    assert.ok(r.R2_b - r.R2_a > 0.15, 'the two definitions differ by far more than rounding');
  }
});

test('M2: estimator-panel engine, R2 is against the null model on the same 22 studies (a), for PM, REML, DL, ML', () => {
  for (const m of Object.keys(REF)) {
    const f = E.fit({ yi: cc.map((r) => r.y), vi: cc.map((r) => r.se ** 2), mods: cc.map((r) => [r.x]), names: ['x'], method: m, test: 'z' });
    const ref = r2pair(all, m);
    assert.equal(f.k, 22);
    assert.ok(rel(f.tau2, ref.tau2_mod) < 1e-8, m + ' tau2 ' + f.tau2);
    assert.ok(rel(f.tau2_0, ref.tau2_null_cc) < 1e-8, m + ' null tau2 ' + f.tau2_0);
    assert.equal((f.R2 / 100).toFixed(4), REF[m][3].toFixed(4), m + ' R2 is definition (a)');
    assert.notEqual((f.R2 / 100).toFixed(4), REF[m][4].toFixed(4));
    assert.ok(rel(f.coef[1].estimate, ref.fit.beta[1]) < 1e-8 && rel(f.coef[1].se, ref.fit.se[1]) < 1e-8);
    assert.ok(rel(f.QE, ref.fit.QE) < 1e-9 && rel(f.QM, ref.fit.QM) < 1e-8);
  }
});

test('M4: estimator-panel engine refuses a missing moderator value (NaN, null, undefined, text) instead of using a number', () => {
  for (const bad of [NaN, null, undefined, 'abc', '']) {
    const mods = all.map((r) => [r.x === null ? bad : r.x]);
    assert.throws(() => E.fit({ yi: all.map((r) => r.y), vi: all.map((r) => r.se ** 2), mods, names: ['x'], method: 'REML', test: 'z' }), undefined, String(bad));
  }
});

test('M3: estimator-panel engine, moderator x 1e6 / 1e-6 / 1e9 / 1e-9 and outcome x 1e6 / 1e-6: only the slope unit changes', () => {
  for (const m of ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'EB', 'HS']) for (const t of ['z', 'knha']) {
    const fit = (cx, cy) => E.fit({ yi: cc.map((r) => r.y * cy), vi: cc.map((r) => (r.se * cy) ** 2), mods: cc.map((r) => [r.x * cx]), names: ['x'], method: m, test: t });
    const a = fit(1, 1);
    for (const [cx, cy] of [[1e6, 1], [1e-6, 1], [1e9, 1], [1e-9, 1], [1, 1e6], [1, 1e-6], [1e6, 1e-6], [1e-6, 1e6]]) {
      const b = fit(cx, cy), tag = m + '/' + t + ' x' + cx + ' y' + cy;
      assert.ok(rel(b.coef[1].estimate * cx / cy, a.coef[1].estimate) < 1e-7, tag + ' slope');
      assert.ok(rel(b.coef[1].se * cx / cy, a.coef[1].se) < 1e-7, tag + ' slope SE');
      assert.ok(rel(b.coef[0].estimate / cy, a.coef[0].estimate) < 1e-7, tag + ' intercept');
      assert.ok(rel(b.tau2 / cy / cy, a.tau2) < 1e-7, tag + ' tau2');
      assert.ok(Math.abs(b.R2 - a.R2) < 1e-6 && rel(b.QM, a.QM) < 1e-7 && rel(b.QE, a.QE) < 1e-9 && Math.abs(b.I2 - a.I2) < 1e-6, tag + ' R2/QM/QE/I2');
      assert.ok(rel(b.coef[1].p, a.coef[1].p) < 1e-6, tag + ' p');
    }
  }
});

// HTA Pro: advancedStatistics.js MetaRegression (REML / DL / ML) against the same reference, and unit changes.
function loadHTA() {
  const ctx = vm.createContext({ console, Math, document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } } });
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  for (const f of ['shared/upper-tail.js', 'shared/ma-core.js', 'HTA/src/engine/advancedStatistics.js']) vm.runInContext(fs.readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  return vm.runInContext('({ MetaRegression })', ctx);
}
test('HTA advancedStatistics MetaRegression: coefficients, SE, tau2, QE, QM equal the reference on the 22 complete studies; unit-free', () => {
  const { MetaRegression } = loadHTA();
  for (const m of ['REML', 'DL', 'ML']) {
    const R = new MetaRegression({ method: m }), ref = metareg(cc.map((r) => r.y), cc.map((r) => r.se ** 2), cc.map((r) => r.x), m);
    const fit = (cx, cy) => R.fit(cc.map((r) => r.y * cy), cc.map((r) => (r.se * cy) ** 2), cc.map((r) => [r.x * cx]));
    const a = fit(1, 1);
    assert.ok(rel(a.coefficients[1], ref.beta[1]) < 1e-8 && rel(a.se[1], ref.se[1]) < 1e-8 && rel(a.tau2, ref.tau2) < 1e-8 && rel(a.QE, ref.QE) < 1e-9 && rel(a.QM, ref.QM) < 1e-8, m);
    for (const [cx, cy] of [[1e6, 1], [1e-6, 1], [1, 1e6], [1, 1e-6]]) {
      const b = fit(cx, cy);
      assert.ok(rel(b.coefficients[1] * cx / cy, a.coefficients[1]) < 1e-7 && rel(b.se[1] * cx / cy, a.se[1]) < 1e-7 && rel(b.tau2 / cy / cy, a.tau2) < 1e-7 && rel(b.QM, a.QM) < 1e-7, m + ' x' + cx + ' y' + cy);
    }
  }
});

// nma-meta-reg engine: a contrast row with a missing covariate is excluded and counted; the fit equals the fit
// with those rows deleted; covariate x 1e6 / 1e-6 scales only the slopes.
test('M1 / M3: nma-meta-regression engine, rows with a missing covariate = rows deleted; covariate rescaling', () => {
  const pairs = [['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'D'], ['A', 'B'], ['A', 'D'], ['B', 'D'], ['A', 'D']];
  // fixed made-up numbers: yi, sei, covariate
  const num = [[-0.4512, 0.149, 44.3], [-0.1423, 0.182, 61.2], [-0.5361, 0.121, 49.8], [-0.0127, 0.163, 57.5], [-0.9034, 0.137, 41.1], [0.1846, 0.176, 66.5], [-0.6218, 0.112, 52.4], [-0.3377, 0.158, 58.9],
    [-0.4489, 0.191, 45.7], [0.2214, 0.134, 63.0], [-1.0342, 0.127, 43.6], [-0.0915, 0.169, 55.2], [-0.7126, 0.143, 50.9], [-0.2548, 0.155, 60.4], [-1.2261, 0.118, 40.3], [-0.3312, 0.172, 62.7], [-0.5874, 0.139, 56.1]];
  const rows = pairs.map(([a, b], i) => ({ studyId: 'T' + (i + 1), trtA: a, trtB: b, yi: num[i][0], sei: num[i][1], covariate: num[i][2] }));
  const miss = new Set([3, 8, 12]);
  const fitOf = (rs, method) => NMR.fit(rs, ['A', 'B', 'C', 'D'], { method });
  for (const method of ['REML', 'ML', 'FE']) {
    const del = fitOf(rows.filter((_, i) => !miss.has(i)), method);
    for (const blank of [NaN, null, undefined]) {
      const f = fitOf(rows.map((r, i) => (miss.has(i) ? { ...r, covariate: blank } : r)), method);
      assert.equal(f.n, del.n); assert.equal(f.studies, del.studies);
      assert.equal(f.droppedRows.length, del.droppedRows.length + 3, 'the three rows are counted as excluded');
      assert.ok(rel(f.tau2 + 1, del.tau2 + 1) < 1e-12 && rel(f.QE, del.QE) < 1e-12 && rel(f.xMean, del.xMean) < 1e-12);
      for (const t of Object.keys(del.gamma)) assert.ok(rel(f.gamma[t].estimate, del.gamma[t].estimate) < 1e-10 && rel(f.gamma[t].se, del.gamma[t].se) < 1e-10);
    }
    for (const c of [1e6, 1e-6]) {
      const s = fitOf(rows.filter((_, i) => !miss.has(i)).map((r) => ({ ...r, covariate: r.covariate * c })), method);
      assert.ok(rel(s.tau2 + 1, del.tau2 + 1) < 1e-9 && rel(s.QE, del.QE) < 1e-9, method + ' x' + c);
      for (const t of Object.keys(del.gamma)) {
        assert.ok(rel(s.gamma[t].estimate * c, del.gamma[t].estimate) < 1e-7 && rel(s.gamma[t].se * c, del.gamma[t].se) < 1e-7, method + ' slope ' + t + ' x' + c);
        assert.ok(rel(s.beta_at_mean[t].estimate, del.beta_at_mean[t].estimate) < 1e-7, method + ' effect ' + t + ' x' + c);
      }
    }
  }
});
