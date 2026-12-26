// The EVPPI panel regresses net benefit on the PSA draws of each parameter. The PSA never kept those draws, so
// the panel could only ever show an empty table.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';
const { PSAEngine, EVPPICalculator } = loadHTA(
  [...CORE, 'utils/mathUtils.js', 'engine/markov.js', 'engine/psa.js', 'engine/evppi.js'], ['PSAEngine', 'EVPPICalculator']);

// One cycle, no transitions: incremental cost = c_new - 1000 and incremental QALYs = u_new - 0.5 exactly.
const project = {
  settings: { time_horizon: 1, cycle_length: 1, discount_rate_costs: 0, discount_rate_qalys: 0, half_cycle_correction: 'none', currency: 'GBP', wtp_thresholds: [20000] },
  model: { type: 'markov_cohort' },
  parameters: {
    c: { value: 1000 }, u: { value: 0.5 },
    c_new: { value: 2000, distribution: { type: 'normal', mean: 2000, sd: 100 } },
    u_new: { value: 0.55, distribution: { type: 'normal', mean: 0.55, sd: 0.04 } },
    idle: { value: 3, distribution: { type: 'uniform', min: 2, max: 4 } }
  },
  states: { alive: { label: 'Alive', initial_probability: 1, cost: 'c', utility: 'u' } }, transitions: {}
};
const run = (iterations) => new PSAEngine({ iterations, seed: 11 }).run(project, { c: 'c_new', u: 'u_new' }, {});

test('the PSA keeps the draw of every varied parameter, in step with the outcomes', async () => {
  const psa = await run(400);
  assert.deepEqual(Object.keys(psa.parameterSamples).sort(), ['c_new', 'idle', 'u_new']);
  for (let i = 0; i < 400; i++) {
    assert.ok(Math.abs(psa.scatter.incremental_costs[i] - (psa.parameterSamples.c_new[i] - 1000)) < 1e-9);
    assert.ok(Math.abs(psa.scatter.incremental_qalys[i] - (psa.parameterSamples.u_new[i] - 0.5)) < 1e-12);
  }
  assert.equal(JSON.stringify(psa).includes('parameterSamples'), false, 'exported psa.json is unchanged');
});

test('EVPPI from the kept draws agrees with the closed form', async () => {
  const wtp = 20000, psa = await run(6000);
  const result = new EVPPICalculator({ bootstrapIterations: 2 }).calculateAll(psa, wtp, psa.parameterSamples);
  // NMB = wtp (u_new - 0.5) - (c_new - 1000): mean 0. With only u_new known E[NMB | u] ~ N(0, (wtp 0.04)^2), so
  // EVPPI = sd / sqrt(2 pi); the same with c_new (sd 100); total EVPI uses both.
  const closed = sd => sd / Math.sqrt(2 * Math.PI), by = Object.fromEntries(result.parameters.map(p => [p.parameter, p.evppi]));
  assert.ok(Math.abs(by.u_new / closed(800) - 1) < 0.05, `${by.u_new} vs ${closed(800)}`);
  assert.ok(Math.abs(by.c_new - closed(100)) < 15, `${by.c_new} vs ${closed(100)}`);
  assert.ok(by.idle < 15, `${by.idle}`);
  assert.ok(Math.abs(result.totalEVPI / closed(Math.hypot(800, 100)) - 1) < 0.05);
  assert.equal(result.parameters[0].parameter, 'u_new');
});
