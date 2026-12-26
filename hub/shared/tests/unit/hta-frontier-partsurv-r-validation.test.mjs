// HTA frontierMeta.js PartitionedSurvival and SurvivalModelAveraging against R
// (hta-frontier-partsurv-r-validation.R, base R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-frontier-partsurv-r-validation.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const S = ([shape, scale]) => t => Math.exp(-Math.pow(t / scale, shape));
const run = (c, hcc) => new F.PartitionedSurvival().runPartitionedSurvival(S(c.pfs), S(c.os), c.horizon, c.cycle,
  { discountRate: c.rate, halfCycleCorrection: hcc, utilities: { preProg: c.util[0], postProg: c.util[1] }, costs: { preProg: c.cost[0], postProg: c.cost[1] } }).totals;

test('partitioned survival with half-cycle correction is the trapezoid rule (24 cases)', () => {
  let worst = 0, worstExact = 0;
  for (const c of fx.cases) {
    const t = run(c, true);
    worst = Math.max(worst, rel(t.lyPreProg, c.hcc[0]), rel(t.lyPostProg, c.hcc[1]), rel(t.totalQALY, c.hcc[2]), rel(t.totalCost, c.hcc[3]));
    // with monthly cycles the trapezoid total is close to the exact discounted integral
    if (c.cycle < 0.1) worstExact = Math.max(worstExact, rel(t.totalLY, c.exact_ly));
  }
  assert.ok(worst < 1e-10, `against the R trapezoid: ${worst}`);
  assert.ok(worstExact < 0.005, `monthly cycles against integrate(): ${worstExact}`);
});

test('partitioned survival without half-cycle correction counts membership at the cycle start (24 cases)', () => {
  let worst = 0;
  for (const c of fx.cases) {
    const t = run(c, false);
    worst = Math.max(worst, rel(t.lyPreProg, c.nohcc[0]), rel(t.lyPostProg, c.nohcc[1]), rel(t.totalQALY, c.nohcc[2]), rel(t.totalCost, c.nohcc[3]));
  }
  assert.ok(worst < 1e-10, `largest relative difference ${worst}`);
});

test('model averaging: BIC and AIC weights, averaged survival and the hazard of the averaged curve (12 cases)', () => {
  let worst = 0;
  for (const c of fx.averaging) {
    const models = c.shape.map((sh, i) => ({ name: `m${i}`, bic: c.ic[i], aic: c.ic[i], survivalFunction: S([sh, c.scale[i]]),
      hazardFunction: t => (sh / c.scale[i]) * Math.pow(t / c.scale[i], sh - 1) }));
    const sma = new F.SurvivalModelAveraging();
    const b = sma.bicWeightedAveraging(models), a = sma.aicWeightedAveraging(models);
    b.modelWeights.forEach((m, i) => { worst = Math.max(worst, Math.abs(m.weight - c.w[i]), Math.abs(a.modelWeights[i].weight - c.w[i])); });
    c.t.forEach((t, j) => { worst = Math.max(worst, rel(b.averagedSurvival(t), c.S[j]), rel(a.averagedSurvival(t), c.S[j]), rel(b.averagedHazard(t), c.h[j])); });
  }
  assert.ok(worst < 1e-10, `largest difference ${worst}`);
});
