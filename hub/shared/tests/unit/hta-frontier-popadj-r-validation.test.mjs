// HTA frontierMeta.js PopulationAdjustment (maicAnalysis, stcAnalysis) against R.
// Reference: hta-frontier-popadj-r-validation.R (base R, NICE DSU TSD18 Appendix D method).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-frontier-popadj-r-validation.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const rowsOf = (c, yKey) => c[yKey].map((y, i) => { const r = { outcome: y, treatment: c.trt[i] }; c.covs.forEach((n, k) => { r[n] = c.X[k][i]; }); return r; });
const meansOf = c => Object.fromEntries(c.covs.map((n, k) => [n, c.target[k]]));

test('MAIC: weights, effective sample size, balance, estimate and sandwich standard error (24 cases)', () => {
  const W = {}; const rec = (k, v) => { W[k] = Math.max(W[k] ?? 0, v); };
  for (const c of fx.cases) {
    const r = new F.PopulationAdjustment().maicAnalysis(rowsOf(c, 'y'), { means: meansOf(c), mean: c.agg_mean, se: c.agg_se }, { covariates: c.covs });
    r.weights.forEach((w, i) => rec('weights', Math.abs(w - c.w[i]) / Math.max(1, c.w[i])));
    rec('ess', rel(r.effectiveSampleSize, c.ess));
    rec('estimate', Math.abs(r.treatmentEffect.estimate - c.diff) / c.diff_se);
    rec('se', rel(r.treatmentEffect.se, c.diff_se));
    rec('ci', Math.abs(r.treatmentEffect.ci95[1] - (c.diff + 1.959963984540054 * c.diff_se)) / c.diff_se);
    c.covs.forEach((n, k) => rec('balance', Math.abs(r.diagnostics.balanceCheck[n].weightedMean - c.target[k]) / Math.max(1, Math.abs(c.target[k]))));
  }
  for (const [k, v] of Object.entries(W)) assert.ok(v < 1e-5, `${k}: ${JSON.stringify(W)}`);
});

test('STC: regression coefficients and R-squared agree with lm (24 cases)', () => {
  let worst = 0;
  for (const c of fx.cases) {
    const r = new F.PopulationAdjustment().stcAnalysis(rowsOf(c, 'y2'), { means: meansOf(c) }, { covariates: c.covs });
    const mine = [r.modelCoefficients.intercept, r.modelCoefficients.treatment, ...c.covs.map(n => r.modelCoefficients[n])];
    mine.forEach((b, j) => { worst = Math.max(worst, Math.abs(b - c.lm[j]) / Math.max(1e-6, Math.abs(c.lm[j]))); });
    worst = Math.max(worst, Math.abs(r.rSquared - c.r2), Math.abs(r.treatmentEffect.estimate - c.lm[1]) / Math.abs(c.lm[1]));
  }
  assert.ok(worst < 1e-6, `largest difference ${worst}`);
});
