// HTA Pro advancedMeta.js (AdvancedMetaAnalysis, LivingReviewEngine helpers) against R
// (hta-advancedmeta-r-validation.R -> .json: metafor rma / rma.mv, exact optima and roots, base-R sandwich estimator).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');   // the page loads it before the engines
const { AdvancedMetaAnalysis, LivingReviewEngine } = loadHTA([...CORE, 'engine/advancedMeta.js'], ['AdvancedMetaAnalysis', 'LivingReviewEngine'], { AlmTail });
const fx = readFixture('hta-advancedmeta-r-validation.json');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: page ${a} R ${b} (diff ${Math.abs(a - b)}, tol ${tol})`);
const split = label => label === 'Placebo' ? ['Placebo'] : label.split('+');

test('three-level model (Three-Level MA panel) equals the exact REML and ML optimum (data in three units)', () => {
  assert.equal(fx.threeLevel.length, 60);
  for (const c of fx.threeLevel) for (const method of ['REML', 'ML']) {
    const data = c.yi.map((y, i) => ({ study: 's' + c.study[i], effect_id: 'e' + i, yi: y, vi: c.vi[i] }));
    const r = new AdvancedMetaAnalysis({ method }).threeLevel(data, { method });
    const R = c[method], s2 = c.scale * c.scale, id = `${c.id} ${method}`;
    near(r.mu, R.mu, 1e-6 * R.se, `${id} mu`);
    assert.ok(relDiff(r.se, R.se) <= 1e-6, `${id} se: page ${r.se} R ${R.se}`);
    near(r.tau2Between, R.tau2Between, 1e-6 * s2, `${id} tau2 between`);
    near(r.tau2Within, R.tau2Within, 1e-6 * s2, `${id} tau2 within`);
    near(r.I2Level2, R.I2Level2, 1e-4, `${id} I2 level 2`);
    near(r.I2Level3, R.I2Level3, 1e-4, `${id} I2 level 3`);
    near(r.ci[0], R.mu - 1.959963984540054 * R.se, 2e-6 * R.se, `${id} CI lower`);
  }
});

test('component NMA (Component NMA panel): coefficients, SEs, tau2 and predicted combinations equal weighted least squares in R', () => {
  assert.equal(fx.componentNMA.length, 60);
  for (const c of fx.componentNMA) {
    assert.ok(c.metafor_check < 1e-10, `${c.id}: reference agrees with metafor rma`);
    const data = c.yi.map((y, i) => ({ yi: y, vi: c.vi[i], treat1Components: split(c.treat1[i]), treat2Components: split(c.treat2[i]) }));
    const r = new AdvancedMetaAnalysis().componentNMA(data, { model: c.model, inactive: ['Placebo'] });
    assert.deepEqual(Array.from(r.components), c.components, c.id);
    const all = [...r.componentEffects, ...r.interactionEffects];
    assert.equal(all.length, c.beta.length, c.id);
    all.forEach((e, j) => {
      near(e.estimate, c.beta[j], 1e-9 * c.se[j], `${c.id} effect ${j}`);
      assert.ok(relDiff(e.se, c.se[j]) <= 1e-10, `${c.id} se ${j}: page ${e.se} R ${c.se[j]}`);
    });
    near(r.tau2, c.tau2, 1e-10 * Math.max(c.tau2, Math.max(...c.vi)), `${c.id} tau2`);
    c.pred_sets.forEach((set, j) => {
      const p = r.predictCombination(set);
      near(p.effect, c.pred[j][0], 1e-9 * c.pred[j][1], `${c.id} predicted effect of ${set}`);
      assert.ok(relDiff(p.se, c.pred[j][1]) <= 1e-10, `${c.id} predicted SE of ${set}: page ${p.se} R ${c.pred[j][1]}`);
    });
  }
});

test('component NMA refuses comparisons that cannot separate the effects, instead of printing ridge-dependent numbers', () => {
  const a = new AdvancedMetaAnalysis();
  const rows = [['A', 'A+B'], ['A', 'A+B'], ['Placebo', 'A+B']].map(([t1, t2], i) => ({ yi: 0.1 * (i + 1), vi: 0.04, treat1Components: split(t1), treat2Components: split(t2) }));
  assert.throws(() => a.componentNMA(rows, { model: 'additive' }), /cannot separate/);                 // Placebo counted as a component: 3 effects, rank 2
  const ok = a.componentNMA(rows, { model: 'additive', inactive: ['Placebo'] });
  assert.equal(ok.components.length, 2);
  assert.throws(() => a.componentNMA([{ yi: 0.2, vi: 0.1, treat1Components: ['Placebo'], treat2Components: ['Placebo'] }], { inactive: ['Placebo'] }), /at least one active component/);
});

test('random-effects helpers: fixed effect, DL, REML and Paule-Mandel equal metafor at the exact root', () => {
  assert.equal(fx.randomEffects.length, 50);
  for (const c of fx.randomEffects) {
    const a = new AdvancedMetaAnalysis(), data = c.yi.map((y, i) => ({ yi: y, vi: c.vi[i] }));
    const fe = a.fixedEffect(data);
    near(fe.mu, c.FE.mu, 1e-12 * c.FE.se, `${c.id} FE mu`); assert.ok(relDiff(fe.se, c.FE.se) <= 1e-12, `${c.id} FE se`);
    for (const m of ['DL', 'REML', 'PM']) {
      const r = a.randomEffects(data, { method: m });
      near(r.tau2, c[m].tau2, 1e-11 * c.scale * c.scale, `${c.id} ${m} tau2`);
      near(r.mu, c[m].mu, 1e-10 * c[m].se, `${c.id} ${m} mu`);
      assert.ok(relDiff(r.se, c[m].se) <= 1e-10, `${c.id} ${m} se: page ${r.se} R ${c[m].se}`);
    }
  }
});

test('cluster-robust variance: coefficients and CR0, CR1, CR2 standard errors equal the base-R sandwich estimator', () => {
  assert.equal(fx.robustVariance.length, 30);
  for (const c of fx.robustVariance) for (const type of ['CR0', 'CR1', 'CR2']) {
    const data = c.yi.map((y, i) => ({ study: 'c' + c.cluster[i], yi: y, vi: c.vi[i], x: c.x[i] }));
    const r = new AdvancedMetaAnalysis().robustVariance(data, { moderators: c.p === 2 ? ['x'] : [], smallSampleCorrection: type });
    r.coefficients.forEach((co, j) => {
      assert.ok(relDiff(co.estimate, c.beta[j]) <= 1e-10, `${c.id} ${type} beta ${j}: page ${co.estimate} R ${c.beta[j]}`);
      assert.ok(relDiff(co.se, c['se_' + type][j]) <= 1e-10, `${c.id} ${type} se ${j}: page ${co.se} R ${c['se_' + type][j]}`);
    });
  }
});

test('network meta-regression helper (treatment-specific slopes, DL tau2) equals weighted least squares in R', () => {
  assert.equal(fx.networkMetaRegression.length, 30);
  for (const c of fx.networkMetaRegression) {
    const data = c.yi.map((y, i) => ({ treat1: c.treat1[i], treat2: c.treat2[i], yi: y, vi: c.vi[i], x: c.x[i] }));
    const r = new AdvancedMetaAnalysis().networkMetaRegression(data, ['x'], { reference: 'A' });
    const rest = c.treatments.slice(1);
    const est = [...rest.map(t => r.treatmentEffects.find(e => e.treatment === t)), ...rest.map(t => r.covariateEffects[0].effects.find(e => e.treatment === t))];
    est.forEach((e, j) => {
      near(e.estimate, c.beta[j], 1e-9 * c.se[j], `${c.id} coefficient ${j}`);
      assert.ok(relDiff(e.se, c.se[j]) <= 1e-10, `${c.id} se ${j}`);
    });
    near(r.tau2, c.tau2, 1e-10 * Math.max(c.tau2, Math.max(...c.vi)), `${c.id} tau2`);
  }
});

test('normal and t quantiles equal qnorm and qt; spending functions and required information size equal the formulas in R', () => {
  const h = fx.helpers, a = new AdvancedMetaAnalysis();
  h.p.forEach((p, i) => {
    near(a.normalQuantile(p), h.qnorm[i], 1e-13 * Math.max(1, Math.abs(h.qnorm[i])), `qnorm(${p})`);
    h.df.forEach((d, k) => assert.ok(relDiff(a.tQuantile(p, d), h.qt[k][i]) <= 1e-11 || Math.abs(h.qt[k][i]) < 1e-300, `qt(${p}, ${d}): page ${a.tQuantile(p, d)} R ${h.qt[k][i]}`));
  });
  h.alpha.forEach((alpha, k) => {
    const L = new LivingReviewEngine({ alpha });
    h.t.forEach((t, i) => {
      for (const b of ['OBrien-Fleming', 'Lan-DeMets-OBF']) assert.ok(relDiff(L.alphaSpending(t, b), h.obf[k][i]) <= 1e-11, `${b} spend alpha ${alpha} t ${t}: page ${L.alphaSpending(t, b)} R ${h.obf[k][i]}`);
      for (const b of ['Pocock', 'Lan-DeMets-Pocock']) assert.ok(relDiff(L.alphaSpending(t, b), h.pocock[k][i]) <= 1e-13, `${b} spend alpha ${alpha} t ${t}`);
    });
  });
  assert.ok(relDiff(new LivingReviewEngine().requiredInformationSize({ theta: 0.2, power: 0.8 }).ris, h.ris[0]) <= 1e-12);
  assert.ok(relDiff(new LivingReviewEngine({ alpha: 0.01 }).requiredInformationSize({ theta: 0.05, power: 0.9 }).ris, h.ris[1]) <= 1e-12);
  assert.ok(relDiff(new LivingReviewEngine().requiredInformationSize({ theta: 0.2, power: 0.8, heterogeneity: 0.4 }).risAdjusted, h.ris[2]) <= 1e-12);
});
