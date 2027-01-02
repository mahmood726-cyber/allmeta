// Ahmadmeta vs metaSEM 2.0 register, lane B, class M2 (rows 2, 9-11: R2 compares two models that are not fitted the
// same way) and M3 (absolute pivot in the matrix inverse). TEST ONLY: red on main 0426cb1, no fix on this branch
// (the fix needs a decision on the estimator; see the lane report).
// 24 Dec: decision taken, fix added on this branch: the function delegates to the MetaRegression class of
// advancedStatistics.js (loaded below, as HTA/index.html loads it); estimators it lacks fall back to REML with a note.
// HTA/src/engine/metaMethods.js MetaAnalysisMethods.metaRegression:
//   1. the weights of the regression are 1 / (se^2 + tau2 of the model WITHOUT moderators), so the coefficient
//      standard errors use the total, not the residual, heterogeneity;
//   2. "QResidual" is the residual sum of squares under those random-effects weights (metafor's QE uses 1 / se^2);
//   3. "tauSquaredResidual" is a moment estimate applied to that random-effects Q, which estimates
//      (residual tau2 - null tau2), so it is 0 whenever the moderator explains anything, and R2 is then 100%;
//   4. the matrix inverse refuses a pivot below the absolute value 1e-10, so effects in large units, or a
//      moderator in small units, give "Matrix singular".
// Data: the 22 complete studies of the lane-B simulated set (seed 20261224).
// Reference (hand GLS; tau2 by score bisection for REML, closed form for DL; null model on the same 22 studies):
//   REML: tau2_resid 0.023937, tau2_null 0.101035, R2 76.31%, slope 0.099042 (SE 0.015512), QE 56.9630, QM 40.769
//   DL:   tau2_resid 0.018807, tau2_null 0.078259, R2 75.97%, slope 0.098507 (SE 0.014342), QE 56.9630, QM 47.179
// The engine returns (method REML): R2 100, tauSquaredResidual 0, slope SE 0.02741, QResidual 7.98, QModel 13.69.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const ctx = vm.createContext({ console, Math, performance, document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } } });
ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
for (const f of ['shared/upper-tail.js', 'shared/ma-core.js', 'HTA/src/utils/kahan.js', 'HTA/src/engine/metaMethods.js', 'HTA/src/engine/advancedStatistics.js']) vm.runInContext(fs.readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
const { MetaAnalysisMethods } = vm.runInContext('({ MetaAnalysisMethods })', ctx);

const CC = [['S01', 1.1777, 0.128, 9.6], ['S02', -0.4737, 0.153, 1.7], ['S04', 0.7828, 0.108, 4.9], ['S05', 0.4744, 0.079, 3.8], ['S07', 0.9098, 0.117, 9.5], ['S08', 0.545, 0.087, 4.1],
  ['S09', 0.6333, 0.111, 6], ['S11', 0.2529, 0.063, 1.2], ['S12', 0.9199, 0.146, 7.8], ['S13', 0.5635, 0.153, 7.4], ['S15', 0.3501, 0.104, 2.9], ['S16', 0.5006, 0.136, 8],
  ['S17', 0.7942, 0.131, 9.8], ['S19', 0.8422, 0.113, 7.2], ['S20', 0.507, 0.065, 3.6], ['S21', 0.6921, 0.159, 7.5], ['S23', 0.5697, 0.082, 6.3], ['S24', 0.3997, 0.148, 2.2],
  ['S25', 0.7154, 0.127, 5.1], ['S27', 0.6343, 0.063, 6.4], ['S28', 1.135, 0.088, 9.7], ['S30', 0.1817, 0.113, 3.8]];
const REF = { REML: { t: 0.023937, t0: 0.101035, R2: 76.31, b: 0.099042, se: 0.015512, QM: 40.769 }, DL: { t: 0.018807, t0: 0.078259, R2: 75.97, b: 0.098507, se: 0.014342, QM: 47.179 } };
const QE = 56.9630;
const studies = (cx = 1, cy = 1) => CC.map((r) => ({ study: r[0], effect: r[1] * cy, se: r[2] * cy, x: r[3] * cx }));

for (const method of ['REML', 'DL']) {
  test(method + ': R2, residual tau2, QE, slope SE and QM agree with a mixed-effects meta-regression on the same studies', () => {
    const r = new MetaAnalysisMethods({ method }).metaRegression(studies(), ['x']), want = REF[method], f = r.modelFit;
    const got = { R2: f.R2, tauSquaredResidual: f.tauSquaredResidual, QResidual: f.QResidual, slope: r.coefficients[1].estimate, se: r.coefficients[1].se, QModel: f.QModel };
    const msg = JSON.stringify(got);
    assert.ok(Math.abs(f.R2 - want.R2) < 0.02, 'R2 ' + msg);
    assert.ok(Math.abs(f.tauSquaredResidual - want.t) < 2e-6, 'residual tau2 ' + msg);
    assert.ok(Math.abs(f.QResidual - QE) < 1e-3, 'QE ' + msg);
    assert.ok(Math.abs(r.coefficients[1].estimate - want.b) < 2e-6 && Math.abs(r.coefficients[1].se - want.se) < 2e-6, 'slope and SE ' + msg);
    assert.ok(Math.abs(f.QModel - want.QM) < 2e-3, 'QM ' + msg);
  });
}

test('R2 is never reported as 100% when residual heterogeneity is plainly present (QE 56.96 on 20 df, p < 0.0001)', () => {
  const f = new MetaAnalysisMethods({ method: 'REML' }).metaRegression(studies(), ['x']).modelFit;
  assert.ok(f.R2 < 99, 'R2 = ' + f.R2 + ', tauSquaredResidual = ' + f.tauSquaredResidual);
});

test('M3: effects x 1e7 (costs) or a moderator x 1e-8 do not make the design "singular"; R2 and the z value are unchanged', () => {
  const mm = new MetaAnalysisMethods({ method: 'REML' }), a = mm.metaRegression(studies(), ['x']);
  for (const [cx, cy] of [[1, 1e7], [1e-8, 1], [1e6, 1], [1, 1e-6]]) {
    let b; assert.doesNotThrow(() => { b = mm.metaRegression(studies(cx, cy), ['x']); }, 'x' + cx + ' y' + cy);
    assert.ok(Math.abs(b.modelFit.R2 - a.modelFit.R2) < 1e-6 && Math.abs(b.coefficients[1].z / a.coefficients[1].z - 1) < 1e-6, 'x' + cx + ' y' + cy);
  }
});

test('an estimator the regression engine lacks (PM, SJ, HE) falls back to REML and says so; REML, DL, ML do not', () => {
  for (const method of ['PM', 'SJ', 'HE']) {
    const f = new MetaAnalysisMethods({ method }).metaRegression(studies(), ['x']).modelFit;
    assert.equal(f.tauSquaredMethod, 'REML'); assert.match(f.note, new RegExp(method + '.*REML'));
    assert.ok(Math.abs(f.R2 - 76.31) < 0.02 && Math.abs(f.tauSquaredNull - 0.101035) < 2e-6);
  }
  for (const method of ['REML', 'DL', 'ML']) { const f = new MetaAnalysisMethods({ method }).metaRegression(studies(), ['x']).modelFit; assert.equal(f.tauSquaredMethod, method); assert.equal(f.note, null); }
});
