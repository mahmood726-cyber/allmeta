// HTA frontierMeta.js ThresholdAnalysis against R (hta-frontier-threshold-r-validation.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-frontier-threshold-r-validation.json'), 'utf8'));

test('voiThreshold: the willingness-to-pay switch points are the exact crossing points (40 cases)', () => {
  let worst = 0, switches = 0;
  for (const c of fx.cases) {
    const strategies = {}; c.cost.forEach((cost, i) => { strategies[`S${i}`] = { costs: cost, qalys: c.qaly[i] }; });
    const r = new F.ThresholdAnalysis().voiThreshold({ strategies }, { willingnessToPay: 30000 });
    assert.equal(r.thresholdWTP[0].wtp, 0);
    assert.equal(r.thresholdWTP[0].best, `S${c.first}`, `${c.id}: cheapest strategy first`);
    assert.deepEqual(r.thresholdWTP.slice(1).map(t => t.best), c.switch_best.map(b => `S${b}`), `${c.id}: order of best strategies`);
    r.switchPoints.forEach((w, j) => { worst = Math.max(worst, Math.abs(w - c.switch_wtp[j]) / Math.max(1, c.switch_wtp[j])); switches++; });
    // the strategy reported at 30000 is the one with the highest net benefit there
    const nb = c.cost.map((cost, i) => c.qaly[i] * 30000 - cost);
    assert.equal(r.currentBest, `S${nb.indexOf(Math.max(...nb))}`);
  }
  assert.ok(switches > 40, `only ${switches} switch points in the fixture`);
  assert.ok(worst < 1e-10, `largest relative difference in a switch point: ${worst}`);
});

test('nmaThreshold: distance from the best treatment and the same in standard errors (40 cases)', () => {
  let worst = 0;
  for (const c of fx.cases) {
    const effects = {}; c.eff.forEach((e, i) => { effects[`T${i}`] = { estimate: e, se: c.se[i] }; });
    const r = new F.ThresholdAnalysis().nmaThreshold({ effects });
    assert.equal(r.currentBest, `T${c.best}`);
    r.thresholds.forEach((t, i) => { worst = Math.max(worst, Math.abs(t.threshold - c.thr[i])); });
    r.robustness.forEach((t, i) => { worst = Math.max(worst, Math.abs(t.robustnessRatio - c.ratio[i]) / Math.max(1, Math.abs(c.ratio[i]))); });
  }
  assert.ok(worst < 1e-12, `largest difference ${worst}`);
});
