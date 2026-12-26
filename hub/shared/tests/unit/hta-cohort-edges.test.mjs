// HTA Pro cohort model: inputs that passed validation and gave a wrong total without a message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';
const { MarkovEngine } = loadHTA([...CORE, 'engine/markov.js'], ['MarkovEngine']);
const project = (transitions, dead = {}) => ({
  metadata: { id: 'x', name: 'x', version: '1' }, model: { type: 'markov_cohort' },
  settings: { time_horizon: 10, cycle_length: 1, discount_rate_costs: 0, discount_rate_qalys: 0, half_cycle_correction: 'none', currency: 'GBP' },
  parameters: {}, strategies: { a: { label: 'A', is_comparator: true }, b: { label: 'B' } },
  states: {
    well: { label: 'Well', type: 'transient', initial_probability: 1, cost: 100, utility: 0.8 },
    dead: { label: 'Dead', type: 'absorbing', initial_probability: 0, cost: 0, ...dead }
  }, transitions
});
const alive = p => (1 - (1 - p) ** 10) / p;      // person-years over cycles 0..9
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a}, expected ${b}`);

test('two transitions between the same states add up (the second replaced the first)', () => {
  const r = new MarkovEngine().run(project({
    cancer: { from: 'well', to: 'dead', probability: 0.15 }, other: { from: 'well', to: 'dead', probability: 0.05 }, stay: { from: 'well', to: 'well', probability: 0.8 }
  }, { utility: 0 }));
  close(r.life_years, alive(0.2));
  close(r.total_costs, 100 * alive(0.2));
  assert.equal(r.warnings.length, 0);
});

test('a dead state without a utility gives no QALYs; other states without one still count 1', () => {
  const p = project({ die: { from: 'well', to: 'dead', probability: 0.2 }, stay: { from: 'well', to: 'well', probability: 'complement' } });
  let r = new MarkovEngine().run(p);
  close(r.total_qalys, 0.8 * alive(0.2));
  delete p.states.well.utility;
  r = new MarkovEngine().run(p);
  close(r.total_qalys, alive(0.2));
});

test('a dead state called "Died" or "Deceased" is dead too (it gave a QALY and a life-year for every year)', () => {
  for (const label of ['Died', 'Deceased']) {
    const r = new MarkovEngine().run(project({ die: { from: 'well', to: 'dead', probability: 0.2 }, stay: { from: 'well', to: 'well', probability: 'complement' } }, { label }));
    close(r.total_qalys, 0.8 * alive(0.2));
    close(r.life_years, alive(0.2));
  }
});

test('a second complement transition from one state is reported', () => {
  const p = project({ stay: { from: 'well', to: 'well', probability: 'C' }, die: { from: 'well', to: 'dead', probability: 'complement' } }, { utility: 0 });
  const r = new MarkovEngine().run(p);
  close(r.life_years, 10);
  assert.ok(r.warnings.some(w => /more than one complement/.test(w.message)));
});

const { harness } = createRequire(import.meta.url)('../../../../HTA/tests/lane-harness.cjs');
test('the text report prints a probability of 0 as 0.0%, not as missing', () => {
  const { HTAApp, MarkovEngine: Engine } = harness();
  const app = Object.create(HTAApp.prototype), p = project({ die: { from: 'well', to: 'dead', probability: 0.2 } }, { utility: 0 });
  Object.assign(app, { project: p, engines: { markov_cohort: new Engine() } });
  app.psaResults = { primary_wtp: 20000, iterations: 10, seed: 0, summary: { mean_incremental_costs: 1000, mean_incremental_qalys: 0.01, prob_ce_20k: 0, prob_ce_30k: 0 } };
  app.evpiResults = { wtp: 20000, evpiPerPatient: 0, population: 1000, timeHorizon: 5, populationEVPI: 0, probWrongDecision: 0 };
  const text = app.generateNICEReport();
  assert.match(text, /P\(CE\) at GBP 20,000\/QALY: 0\.0%/);
  assert.match(text, /Probability of Wrong Decision: 0\.0%/);
  assert.match(text, /Random Seed: 0\n/);
});

test('a project of a type the base-case button cannot run gets a clear message', async () => {
  const { HTAApp } = harness();
  const app = Object.create(HTAApp.prototype), said = [];
  Object.assign(app, { project: { model: { type: 'microsimulation' } }, engines: { microsimulation: { run() {} } },
    validator: { _validateProjectObject: () => ({ valid: true, errors: [], warnings: [] }) }, showToast: m => said.push(m), showLoading() {}, hideLoading() {}, log() {} });
  await app.runBaseCase();
  assert.match(said.join(), /Microsimulation section/);
});
