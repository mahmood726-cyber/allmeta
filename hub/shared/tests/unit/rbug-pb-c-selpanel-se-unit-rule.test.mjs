// pubbias-tests selection-model panel (pubbias-tests/selmodel-panel.js): the standard errors must not change with the
// unit of the effects without the page saying so.
//
// Fault class P1 (unit invariance), found while checking the page against fault classes seen in publication-bias R
// packages. The panel ports metafor::selmodel(), which holds tau^2 fixed when it computes the Hessian whenever
// tau^2 < min(min(vi) / 10, 1e-4). The second number is absolute, so the same studies entered in another unit
// (every effect and SE multiplied by c) can cross the rule: tau^2 loses its SE and the SE of the mean changes.
//
// Data: 15 simulated studies (fixed below). Reference made in webR (R 4.5.1, metafor 4.8-0):
//   res <- rma(yi * c, vi * c^2, method = "ML"); selmodel(res, type = "stepfun", steps = 0.025)
//   c = 1   : mu/c 0.22198110  se/c 0.06576198  tau2/c^2 0.00034639  se.tau2/c^2 0.00755805  p 0.000736755
//   c = 0.1 : mu/c 0.22196355  se/c 0.05891207  tau2/c^2 0.00034597  se.tau2 NA             p 0.000164752
// The panel keeps metafor's rule (its numbers are pinned to metafor), so each fit in the unit-dependent zone
// (0 < tau^2 < min(vi) / 10) must carry a note with the standard error under the other branch of the rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../pubbias-tests/selmodel-panel.js');

const yi = [0.0107, 0.4769, 0.4306, -0.5224, 0.3876, 0.272, 0.6941, 0.1197, 0.3367, 0.5747, 0.5088, 0.4107, 0.4894, 0.6043, 0.2383];
const vi = [0.050657, 0.035807, 0.018557, 0.161833, 0.032256, 0.013341, 0.134956, 0.006691, 0.175342, 0.075434, 0.083993, 0.05847, 0.159685, 0.049217, 0.008115];
const fit = (c, type = 'stepfun') => S.fit(yi.map((y) => y * c), vi.map((v) => v * c * c), type === 'stepfun' ? { type, steps: [0.025] } : { type });
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

test('the fault being guarded: metafor\'s rule gives a different SE of the mean in another unit (numbers kept as metafor)', () => {
  const a = fit(1), b = fit(0.1);
  assert.ok(rel(a.mu, 0.22198110) < 1e-4 && rel(b.mu / 0.1, 0.22198110) < 1e-4, 'the estimate itself does not depend on the unit');
  assert.ok(rel(a.se, 0.06576198) < 1e-4, 'unit 1: SE as metafor ' + a.se);
  assert.ok(rel(b.se / 0.1, 0.05891207) < 1e-3, 'unit 0.1: SE as metafor ' + b.se / 0.1);
  assert.ok(Number.isFinite(a.seTau2) && !Number.isFinite(b.seTau2), 'tau^2 has an SE in one unit and none in the other');
});

test('a fit whose standard errors depend on the unit says so and gives the SE under the other branch of the rule', () => {
  const a = fit(1), b = fit(0.1);
  for (const [name, r] of [['unit 1', a], ['unit 0.1', b]]) {
    assert.ok(r.unitRule, name + ': the result carries unitRule');
    assert.ok(r.notes.some((n) => /unit of measurement/.test(n) && /held fixed/.test(n)), name + ': a note names the rule; notes: ' + JSON.stringify(r.notes));
  }
  assert.equal(a.unitRule.tau2Fixed, false);
  assert.equal(b.unitRule.tau2Fixed, true);
  // each fit's "other branch" SE is the SE the other unit prints
  assert.ok(rel(a.unitRule.seOther, b.se / 0.1) < 1e-6, 'unit 1 quotes ' + a.unitRule.seOther + ', unit 0.1 prints ' + b.se / 0.1);
  assert.ok(rel(b.unitRule.seOther / 0.1, a.se) < 1e-6, 'unit 0.1 quotes ' + b.unitRule.seOther / 0.1 + ', unit 1 prints ' + a.se);
  // the printed values are still metafor's
  assert.ok(rel(a.se, 0.06576198) < 1e-4 && rel(b.se / 0.1, 0.05891207) < 1e-3);
});

test('no note when tau^2 is 0 or at least a tenth of the smallest sampling variance (the rule cannot change with the unit)', () => {
  // BCG log risk ratios (metafor dat.bcg): tau^2 is far above min(vi) / 10
  const y = [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173];
  const v = [0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0730, 0.0124, 0.5325, 0.0714];
  const r = S.fit(y, v, { type: 'stepfun', steps: [0.025] });
  assert.equal(r.unitRule, null);
  assert.ok(!r.notes.some((n) => /unit of measurement/.test(n)));
  // homogeneous studies: tau^2 = 0
  const h = S.fit([0.21, 0.18, 0.25, 0.2, 0.22, 0.19, 0.23], [0.01, 0.02, 0.015, 0.03, 0.012, 0.025, 0.018], { type: 'stepfun', steps: [0.025] });
  assert.equal(h.tau2, 0);
  assert.equal(h.unitRule, null);
});

test('the same holds for a continuous weight function (half-normal)', () => {
  // the same studies with their spread around 0.22 shrunk to 0.87, which puts tau^2 inside the unit-dependent zone
  const y = yi.map((v) => 0.22 + (v - 0.22) * 0.87);
  const hn = (c) => S.fit(y.map((v) => v * c), vi.map((v) => v * c * c), { type: 'halfnorm' });
  const a = hn(1), b = hn(0.1);
  assert.ok(a.tau2 > 0 && a.tau2 < Math.min(...vi) / 10, 'tau^2 ' + a.tau2);
  assert.ok(rel(a.se, b.se / 0.1) > 0.05, 'the SE depends on the unit here: ' + a.se + ' ' + b.se / 0.1);
  assert.ok(a.unitRule && b.unitRule, 'both fits carry unitRule');
  assert.ok(rel(a.unitRule.seOther, b.se / 0.1) < 1e-4 && rel(b.unitRule.seOther / 0.1, a.se) < 1e-4);
});
