// HTA frontierMeta.js MendelianRandomizationMA (ivw, mrEgger, weightedMedian) against R.
// Reference: hta-frontier-mr-r-validation.R (base-R lm following TwoSampleMR; the
// MendelianRandomization weighted median, its bootstrap SE with 20000 draws, and I2_GX). 48 data sets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-frontier-mr-r-validation.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const dataOf = c => c.bx.map((b, i) => ({ betaExposure: b, seBetaExposure: c.bxse[i], betaOutcome: c.by[i], seBetaOutcome: c.byse[i] }));
const Z = 1.959963984540054;

test('IVW (fixed and multiplicative random effects) agrees with R on 48 data sets', () => {
  const W = {}; const rec = (k, v) => { W[k] = Math.max(W[k] ?? 0, v); };
  for (const c of fx.cases) {
    const mr = new F.MendelianRandomizationMA();
    const fe = mr.ivw(dataOf(c), { fixedEffects: true });
    const re = mr.ivw(dataOf(c), { fixedEffects: false });
    rec('b', Math.abs(fe.estimate - c.ivw.b) / c.ivw.se_fe); rec('b', Math.abs(re.estimate - c.ivw.b) / c.ivw.se_fe);
    rec('se_fe', rel(fe.se, c.ivw.se_fe)); rec('se_re', rel(re.se, c.ivw.se_re));
    rec('p_fe', rel(fe.pValue, c.ivw.p_fe)); rec('p_re', rel(re.pValue, c.ivw.p_re));
    rec('ci', Math.abs(re.ci95[0] - (c.ivw.b - Z * c.ivw.se_re)) / c.ivw.se_re);
    rec('ci', Math.abs(fe.ci95[1] - (c.ivw.b + Z * c.ivw.se_fe)) / c.ivw.se_fe);
    rec('Q', rel(re.heterogeneity.Q, c.ivw.Q)); rec('Qp', rel(re.heterogeneity.pValue, c.ivw.Qp));
    rec('I2', Math.abs(re.heterogeneity.I2 - c.ivw.I2));
  }
  for (const [k, v] of Object.entries(W)) assert.ok(v < 1e-6, `${k}: ${JSON.stringify(W)}`);
});

test('MR-Egger slope, intercept, intervals, p values and I2_GX agree with R on 48 data sets', () => {
  const W = {}; const rec = (k, v) => { W[k] = Math.max(W[k] ?? 0, v); };
  for (const c of fx.cases) {
    const r = new F.MendelianRandomizationMA().mrEgger(dataOf(c));
    const e = c.egger;
    rec('b', Math.abs(r.causalEstimate.estimate - e.b) / e.se); rec('se', rel(r.causalEstimate.se, e.se));
    rec('ci', Math.max(...r.causalEstimate.ci95.map((v, j) => Math.abs(v - e.ci[j]) / e.se)));
    rec('p', rel(r.causalEstimate.pValue, e.p));
    rec('int', Math.abs(r.pleiotropyTest.intercept - e.int) / e.int_se); rec('int_se', rel(r.pleiotropyTest.se, e.int_se));
    rec('int_ci', Math.max(...r.pleiotropyTest.ci95.map((v, j) => Math.abs(v - e.int_ci[j]) / e.int_se)));
    rec('int_p', rel(r.pleiotropyTest.pValue, e.int_p));
    rec('isq_gx', Math.abs(r.I2NOME - e.isq_gx));
  }
  for (const [k, v] of Object.entries(W)) assert.ok(v < 1e-6, `${k}: ${JSON.stringify(W)}`);
});

test('weighted median is the interpolated Bowden estimator, and its bootstrap SE is close to R', () => {
  let worstB = 0, worstSe = 0, sumLog = 0;
  for (const c of fx.cases) {
    const r = new F.MendelianRandomizationMA().weightedMedian(dataOf(c), { bootstrapIterations: 1000 });
    worstB = Math.max(worstB, Math.abs(r.estimate - c.wm.b) / c.wm.se_boot20000);
    const ratio = r.se / c.wm.se_boot20000;
    worstSe = Math.max(worstSe, Math.abs(Math.log(ratio)));
    sumLog += Math.log(ratio);
    assert.ok(Math.abs(r.ci95[1] - (r.estimate + Z * r.se)) < 1e-9 * (1 + Math.abs(r.estimate)));
  }
  assert.ok(worstB < 1e-8, `estimate: ${worstB} bootstrap SEs from R`);
  // 1000 draws against 20000: Monte Carlo error of an SD is about 2.3%; allow 12% per case, 2% on average
  assert.ok(worstSe < 0.12, `bootstrap SE: worst log ratio ${worstSe}`);
  assert.ok(Math.abs(sumLog / fx.cases.length) < 0.02, `bootstrap SE: mean log ratio ${sumLog / fx.cases.length}`);
});
