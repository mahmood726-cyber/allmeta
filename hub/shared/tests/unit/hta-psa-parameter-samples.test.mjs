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

// The panel shows the bootstrap standard error. Reference: in R, 300 bootstrap samples of lm() on this linear-normal
// model gave 4.4 at n = 10,000. The generator before repeated itself after 10,466 draws and gave 1.1 here.
test('the bootstrap standard error is right at 10,000 iterations, and repeats', () => {
  let a = 2024;
  const uniform = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, a | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const normal = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  const n = 10000, x = [], costs = [], qalys = [];
  for (let i = 0; i < n; i++) { x.push(normal()); costs.push(-300 + 100 * normal()); qalys.push(0.03 * x[i]); }   // NMB = 300 + 900 x + noise
  const psa = { scatter: { incremental_costs: costs, incremental_qalys: qalys } }, calculator = new EVPPICalculator();
  const run = () => calculator.calculateAll(psa, 30000, { x }).parameters[0];
  const first = run();
  assert.ok(Math.abs(first.evppi / 228.8125 - 1) < 0.05, `${first.evppi}`);   // 900 phi(1/3) + 300 Phi(1/3) - 300
  assert.ok(first.se > 3 && first.se < 6, `standard error ${first.se}`);
  assert.equal(run().se, first.se);
  assert.equal(new Set(Array.from({ length: 50000 }, () => calculator._seededRandom())).size > 49990, true, 'no short cycle');
});
