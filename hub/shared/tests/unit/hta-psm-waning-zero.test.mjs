// HTA Pro partitioned survival: treatment effect waning with a start of 0 or a duration of 0.
// run() read the two settings with `||`, so waning_start_year: 0 became "no waning" and waning_duration: 0 became
// 5 years, although buildWanedSurvival handles both (duration 0 = the effect stops at the start time).
// Exponential baseline (rate r) so the exact curve is closed form:
//   HR(u) = hr for u <= s, hr + (u - s)/d * (1 - hr) for s < u < s + d, 1 afterwards; S(t) = exp(-r * integral of HR).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';

const { PartitionedSurvivalEngine } = loadHTA([...CORE, '../../shared/upper-tail.js', 'engine/partitioned_survival.js'], ['PartitionedSurvivalEngine']);

const rate = 0.2, hr = 0.5, N = 20;
const run = (start, duration) => {
  const par = { os_distribution: 'exponential', os_params: { rate }, os_hr: hr, pfs_distribution: 'exponential', pfs_params: { rate: 0.5 }, pfs_hr: 1,
    c_pfs: 1000, c_progressed: 500, u_pfs: 0.8, u_progressed: 0.6, waning_start_year: start, waning_duration: duration };
  return new PartitionedSurvivalEngine().run({
    settings: { time_horizon: N, cycle_length: 1, half_cycle_correction: 'none', discount_rate_costs: 0, discount_rate_qalys: 0 },
    parameters: Object.fromEntries(Object.entries(par).map(([k, v]) => [k, { value: v }]))
  });
};
const exact = (t, s, d) => {
  let I;
  if (t <= s) I = hr * t;
  else if (d > 0 && t < s + d) { const x = t - s; I = hr * s + hr * x + (1 - hr) * x * x / (2 * d); }
  else I = hr * s + (d > 0 ? (hr + 1) / 2 * d : 0) + (t - s - d);
  return Math.exp(-rate * I);
};
const maxDiff = (out, s, d) => Math.max(...out.trace.os.map((v, k) => Math.abs(v - exact(k, s, d))));

test('PSM waning: a duration of 0 ends the effect at the start time (not over 5 years)', () => {
  const out = run(3, 0);
  assert.ok(maxDiff(out, 3, 0) < 1e-12, `max difference from the exact curve ${maxDiff(out, 3, 0)}`);
});

test('PSM waning: a start of 0 wanes from time 0 (not "no waning")', () => {
  const out = run(0, 4);
  assert.ok(maxDiff(out, 0, 4) < 1e-12, `max difference from the exact curve ${maxDiff(out, 0, 4)}`);
});

test('PSM waning: positive settings are unchanged, and leaving them out still means no waning', () => {
  assert.ok(maxDiff(run(3, 4), 3, 4) < 1e-12);
  const none = run(undefined, undefined);
  assert.ok(Math.max(...none.trace.os.map((v, k) => Math.abs(v - Math.exp(-rate * hr * k)))) < 1e-12);
});
