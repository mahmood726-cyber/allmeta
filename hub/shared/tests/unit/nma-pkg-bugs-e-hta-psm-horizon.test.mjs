// HTA Pro partitioned survival model: the time horizon.
// Class: restricted mean survival and model horizons that are not what was asked for (class reported in the 23 Dec 2026
// audit of multinma, rows 27 and 62: RMST times that are not one number; RMST wrong at a boundary).
// On main before this change:
//   calculateRMST(S, 5.05 years, monthly cycles) returned the RMST to 5.0833 years (3.98505 for 3.96494, S = exp(-0.1 t));
//   a 28-year horizon with weekly cycles (7 / 365.25) ran 1462 cycles, not 1461, because 28 / (7 / 365.25) is
//   1461.0000000000002 in floating point: one extra week of costs, QALYs and life years;
//   calculateRMST(S, "abc"), (S, [1, 2]) and (S, -1) returned 0 without a message.
// Expected values are closed forms for S(t) = exp(-lambda t).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { PartitionedSurvivalEngine } = loadHTA([...CORE, 'engine/partitioned_survival.js'], ['PartitionedSurvivalEngine'], { AlmTail });
const psm = new PartitionedSurvivalEngine();
const LAM = 0.1, ex = t => Math.exp(-LAM * t), rmst = T => (1 - Math.exp(-LAM * T)) / LAM;
// trapezoid error bound on a grid of step c: c^2 / 12 * |S'(0) - S'(T)| <= c^2 / 12 * lambda
const bound = c => c * c / 12 * LAM + 1e-12;

test('RMST to a horizon that is not a whole number of cycles stops at the horizon', () => {
  for (const [T, c] of [[5.05, 1 / 12], [0.3, 1 / 12], [7.777, 0.25], [1, 1 / 3], [0.04, 1 / 12], [12.5, 1]]) {
    const got = psm.calculateRMST(ex, T, c);
    assert.ok(Math.abs(got - rmst(T)) <= bound(c), `T=${T}, cycle ${c}: ${got} vs ${rmst(T)}`);
  }
  assert.equal(psm.calculateRMST(ex, 0, 1 / 12), 0);
});

test('RMST to a whole number of cycles is the value main gave', () => {
  for (const [T, c] of [[5, 1 / 12], [10, 1 / 12], [3, 0.1], [40, 1 / 12], [28, 7 / 365.25]]) {
    const got = psm.calculateRMST(ex, T, c);
    assert.ok(Math.abs(got - rmst(T)) <= bound(c), `T=${T}, cycle ${c}: ${got} vs ${rmst(T)}`);
  }
});

test('a horizon that is a whole number of cycles does not gain a cycle from rounding', () => {
  for (const c of [1 / 12, 1 / 52, 7 / 365.25, 0.1, 0.25, 1 / 365.25]) for (let T = 1; T <= 60; T++) {
    const exact = Math.round(T / c);
    if (Math.abs(T / c - exact) < 1e-9) assert.equal(psm.cycleCount(T, c), exact, `T=${T}, cycle ${c}`);
  }
  assert.equal(psm.cycleCount(5.05, 1 / 12), 61, 'a partial last cycle still counts as a cycle');
  const r = psm.run({ settings: { time_horizon: 28, cycle_length: 7 / 365.25, discount_rate_costs: 0, discount_rate_qalys: 0 },
    parameters: { os_distribution: 'exponential', os_params: { rate: LAM }, pfs_distribution: 'exponential', pfs_params: { rate: 0.3 } } });
  assert.equal(r.cycles, 1461);
  assert.ok(Math.abs(r.trace.time.at(-1) - 28) < 1e-9, `last trace time ${r.trace.time.at(-1)}`);
  assert.ok(Math.abs(r.life_years - rmst(28)) <= bound(7 / 365.25), `life years ${r.life_years} vs ${rmst(28)}`);
});

test('a horizon that is not one number is refused, not answered with 0', () => {
  for (const bad of ['abc', [1, 2], -1, NaN, Infinity, '5']) assert.throws(() => psm.calculateRMST(ex, bad), /RMST horizon/, String(bad));
  for (const bad of [0, -1, 'x', NaN]) assert.throws(() => psm.calculateRMST(ex, 5, bad), /RMST step/, `step ${bad}`);
});
