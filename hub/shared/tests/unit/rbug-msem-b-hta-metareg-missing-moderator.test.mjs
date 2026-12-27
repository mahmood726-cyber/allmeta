// Ahmadmeta vs metaSEM 2.0 register, lane B, classes M4 / M1 (rows 52-55, 65-68: a missing predictor must give a clear
// refusal, never silent numbers; row 2: studies without a covariate must not stay in the model).
// Three HTA Pro engines gave a study with NO moderator value the value 0 and kept it in the regression:
//   metaMethods.js      MetaAnalysisMethods.metaRegression   row.push(value !== undefined ? value : 0); null * w = 0
//   advancedStatistics.js MetaRegression.fit                 a null covariate is coerced to 0 by the arithmetic
//   advancedMeta.js     AdvancedMetaAnalysis.networkMetaRegression   study[covariate] || 0
// Data: 30 simulated studies (lane-B set, seed 20261224), 8 with no moderator and effects far from the line.
// On the 22 complete studies the slope is 0.0990 (REML; hand GLS + score bisection). With the 8 studies entered at
// x = 0 the engines returned k = 30 and a slope of -0.0175 (advancedStatistics, REML), with no message.
// Wanted: a refusal that names the moderator and the studies; complete data are fitted as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const ctx = vm.createContext({ console, Math, performance, setTimeout, clearTimeout, document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } } });
ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
for (const f of ['shared/upper-tail.js', 'shared/ma-core.js', 'HTA/src/utils/kahan.js', 'HTA/src/engine/metaMethods.js', 'HTA/src/engine/advancedStatistics.js', 'HTA/src/engine/advancedMeta.js'])
  vm.runInContext(fs.readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
const { MetaAnalysisMethods, MetaRegression, AdvancedMetaAnalysis } = vm.runInContext('({ MetaAnalysisMethods, MetaRegression, AdvancedMetaAnalysis })', ctx);

// [label, y, se, x]; x null = not reported
const D = [['S01', 1.1777, 0.128, 9.6], ['S02', -0.4737, 0.153, 1.7], ['S03', -0.7023, 0.125, null], ['S04', 0.7828, 0.108, 4.9], ['S05', 0.4744, 0.079, 3.8], ['S06', 1.655, 0.122, null],
  ['S07', 0.9098, 0.117, 9.5], ['S08', 0.545, 0.087, 4.1], ['S09', 0.6333, 0.111, 6], ['S10', 1.7586, 0.063, null], ['S11', 0.2529, 0.063, 1.2], ['S12', 0.9199, 0.146, 7.8],
  ['S13', 0.5635, 0.153, 7.4], ['S14', 2.2789, 0.091, null], ['S15', 0.3501, 0.104, 2.9], ['S16', 0.5006, 0.136, 8], ['S17', 0.7942, 0.131, 9.8], ['S18', 1.8793, 0.132, null],
  ['S19', 0.8422, 0.113, 7.2], ['S20', 0.507, 0.065, 3.6], ['S21', 0.6921, 0.159, 7.5], ['S22', 2.0737, 0.114, null], ['S23', 0.5697, 0.082, 6.3], ['S24', 0.3997, 0.148, 2.2],
  ['S25', 0.7154, 0.127, 5.1], ['S26', 2.1578, 0.105, null], ['S27', 0.6343, 0.063, 6.4], ['S28', 1.135, 0.088, 9.7], ['S29', -1.2738, 0.125, null], ['S30', 0.1817, 0.113, 3.8]];
const CC = D.filter((r) => r[3] !== null);
const MISSING = [['undefined (key absent)', undefined], ['null', null], ['NaN', NaN], ['empty string', ''], ['text', 'NA']];

test('metaMethods.metaRegression: a study with no moderator value is refused by name, not entered at 0', () => {
  const mm = new MetaAnalysisMethods();
  const ok = mm.metaRegression(CC.map((r) => ({ study: r[0], effect: r[1], se: r[2], x: r[3] })), ['x']);
  assert.equal(ok.error, undefined); assert.equal(ok.nStudies, 22); assert.ok(ok.coefficients[1].estimate > 0.09, 'slope on complete data is positive');
  for (const [tag, miss] of MISSING) {
    const studies = D.map((r) => { const s = { study: r[0], effect: r[1], se: r[2] }; if (r[3] !== null) s.x = r[3]; else if (miss !== undefined) s.x = miss; return s; });
    const res = mm.metaRegression(studies, ['x']);
    assert.ok(res.error, tag + ': expected a refusal, got k = ' + res.nStudies + ', slope ' + (res.coefficients && res.coefficients[1].estimate));
    assert.match(res.error, /\bx\b/); assert.match(res.error, /S03/); assert.match(res.error, /8 /);
    assert.equal(res.coefficients, undefined);
  }
});

test('advancedStatistics MetaRegression.fit: a missing covariate is refused, not coerced to 0', () => {
  const R = new MetaRegression({ method: 'REML' });
  const ok = R.fit(CC.map((r) => r[1]), CC.map((r) => r[2] ** 2), CC.map((r) => [r[3]]));
  assert.ok(Math.abs(ok.coefficients[1] - 0.0990417) < 1e-6, 'slope on the 22 complete studies: ' + ok.coefficients[1]);
  for (const [tag, miss] of MISSING) {
    assert.throws(() => R.fit(D.map((r) => r[1]), D.map((r) => r[2] ** 2), D.map((r) => [r[3] === null ? miss : r[3]])),
      (e) => /covariate/i.test(e.message) && /(missing|not a number)/i.test(e.message) && /\b3\b/.test(e.message) && !/collinear/i.test(e.message), tag);
  }
});

test('advancedMeta networkMetaRegression: a study with no covariate is refused, not entered at 0', () => {
  const A = new AdvancedMetaAnalysis();
  const arms = ['B', 'C', 'B', 'C', 'B', 'C'];
  const data = (rows, miss) => rows.map((r, i) => { const s = { study: r[0], treat1: 'A', treat2: arms[i % arms.length], yi: r[1], vi: r[2] ** 2 }; if (r[3] !== null) s.x = r[3]; else if (miss !== undefined) s.x = miss; return s; });
  assert.doesNotThrow(() => A.networkMetaRegression(data(CC), ['x']));
  for (const [tag, miss] of MISSING) {
    assert.throws(() => A.networkMetaRegression(data(D, miss), ['x']), (e) => /covariate/i.test(e.message) && /\bx\b/.test(e.message) && /S03/.test(e.message), tag);
  }
});

test('advancedStatistics MetaRegression.fit: a missing FIRST row is refused, not fitted without the moderator', () => {
  const m = new MetaRegression();
  for (const first of [null, undefined, []]) assert.throws(() => m.fit([0.1, 0.5, 0.9], [0.01, 0.01, 0.01], [first, [2], [4]]), /missing or not a number/);
});
