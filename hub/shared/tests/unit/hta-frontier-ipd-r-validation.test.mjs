// HTA frontierMeta.js IPDMetaAnalysis (oneStage, twoStage) against R.
// Reference: hta-frontier-ipd-r-validation.R (lm / glm with fixed study intercepts;
// per-study lm / glm then metafor rma REML with a tightened stopping rule). 60 data sets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-frontier-ipd-r-validation.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const eng = new F.IPDMetaAnalysis();
const rowsOf = c => c.study.map((s, i) => ({ study: s, treatment: c.trt[i], outcome: c.y[i], x1: c.x1[i], x2: c.x2[i] }));

test('IPD one-stage (fixed study intercepts) agrees with lm / glm on 60 data sets', () => {
  const W = {}; const rec = (k, v) => { W[k] = Math.max(W[k] ?? 0, v); };
  for (const c of fx.cases) {
    const r = eng.oneStage(rowsOf(c), { outcome: c.binary ? 'binary' : 'continuous', covariates: c.covs });
    ['treatment', ...c.covs].forEach((n, j) => {
      rec('est', Math.abs(r.fixedEffects[n].estimate - c.one.est[j]) / c.one.se[j]);
      rec('se', rel(r.fixedEffects[n].se, c.one.se[j]));
    });
    rec('ci', Math.max(...r.treatmentEffect.ci95.map((v, j) => Math.abs(v - c.one.ci[j]) / c.one.se[0])));
    rec('p', rel(r.treatmentEffect.pValue, c.one.p));
    if (!c.binary) rec('sigma2', rel(r.randomEffects.residualVariance, c.one.sigma2));
    rec('logLik', Math.abs(r.modelFit.logLikelihood - c.one.logLik));
    rec('aic', Math.abs(r.modelFit.aic - c.one.aic));
    rec('bic', Math.abs(r.modelFit.bic - c.one.bic));
  }
  assert.ok(W.est < 1e-8 && W.se < 1e-6 && W.ci < 1e-5 && W.p < 1e-5, JSON.stringify(W));
  assert.ok(W.sigma2 < 1e-10 && W.logLik < 1e-8 && W.aic < 1e-8 && W.bic < 1e-8, JSON.stringify(W));
});

test('IPD two-stage agrees with per-study lm / glm and metafor REML on 60 data sets', () => {
  const W = {}; const rec = (k, v) => { W[k] = Math.max(W[k] ?? 0, v); };
  for (const c of fx.cases) {
    const r = eng.twoStage(rowsOf(c), { outcome: c.binary ? 'binary' : 'continuous' });
    r.studyEstimates.forEach((s, j) => {
      rec('yi', Math.abs(s.effect - c.two.yi[j]) / Math.sqrt(c.two.vi[j]));
      rec('vi', rel(s.se ** 2, c.two.vi[j]));
    });
    rec('mu', Math.abs(r.treatmentEffect.estimate - c.two.mu) / c.two.se);
    rec('se', rel(r.treatmentEffect.se, c.two.se));
    rec('ci', Math.max(...r.treatmentEffect.ci95.map((v, j) => Math.abs(v - c.two.ci[j]) / c.two.se)));
    rec('p', rel(r.treatmentEffect.pValue, c.two.p));
    rec('tau2', Math.abs(r.heterogeneity.tau2 - c.two.tau2) / Math.max(c.two.tau2, c.two.se ** 2));
    // Cochran's Q (metafor QE), its p value and Higgins-Thompson I2 = (Q - df) / Q
    rec('Q', rel(r.heterogeneity.Q, c.two.Q));
    rec('Qp', rel(r.heterogeneity.QpValue, c.two.Qp));
    rec('I2', Math.abs(r.heterogeneity.I2 - c.two.I2ht));
  }
  assert.ok(W.yi < 1e-8 && W.vi < 1e-5 && W.mu < 1e-5 && W.se < 1e-5 && W.ci < 1e-5 && W.p < 1e-5 && W.tau2 < 1e-5, JSON.stringify(W));
  assert.ok(W.Q < 1e-5 && W.Qp < 1e-5 && W.I2 < 1e-3, `heterogeneity: ${JSON.stringify(W)}`);
});
