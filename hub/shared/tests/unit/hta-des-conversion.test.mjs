// HTA Pro DES panel: how a cohort model is turned into event clocks. Reference: closed forms for exponential clocks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';
const { AdvancedFeaturesUI, DiscreteEventSimulationEngine } =
  loadHTA([...CORE, 'engine/des.js', 'ui/advancedUI.js'], ['AdvancedFeaturesUI', 'DiscreteEventSimulationEngine']);
const convert = (project, overrides) => AdvancedFeaturesUI.prototype.convertToDesModel.call(
  { evaluateExpression: AdvancedFeaturesUI.prototype.evaluateExpression }, project, overrides);
const N = 20000;
const simulate = model => new DiscreteEventSimulationEngine({ patients: N, seed: 4, maxTime: 20, recordHistory: true })
  .run(model, null, { discountRate: 0, discountRateQalys: 0 });
const base = () => ({
  settings: { cycle_length: 1 }, parameters: { c: { value: 100 }, p: { value: 0.1 } },
  states: {
    well: { label: 'Well', type: 'transient', initial_probability: 1, cost: 'c', utility: 0.8 },
    ill: { label: 'Ill', type: 'transient', initial_probability: 0, cost: 0, utility: 0.5 },
    dead: { label: 'Dead', type: 'absorbing', initial_probability: 0, cost: 0, utility: 0 }
  },
  transitions: { a: { from: 'well', to: 'dead', probability: 'p' }, b: { from: 'ill', to: 'dead', probability: 0.3 } }
});
// expected years spent before an exponential exit with yearly probability p, over 20 years
const stay = p => { const r = -Math.log(1 - p); return (1 - Math.exp(-20 * r)) / r; };
const close = (value, expected, tolerance, what) => assert.ok(Math.abs(value - expected) <= tolerance, `${what}: ${value}, expected ${expected}`);

test('a starting distribution over two states is sampled, not replaced by its first state', async () => {
  const project = base();
  project.states.well.initial_probability = 0.25; project.states.ill.initial_probability = 0.75;
  const r = await simulate(convert(project));
  close(r.stateStatistics.well.entries / N, 0.25, 0.015, 'share starting well');
  close(r.summary.meanQALY, 0.25 * 0.8 * stay(0.1) + 0.75 * 0.5 * stay(0.3), 0.06, 'QALYs');
  close(r.summary.meanLY, 0.25 * stay(0.1) + 0.75 * stay(0.3), 0.1, 'life years');
  close(r.stateStatistics.ill.totalTime / N, 0.75 * stay(0.3), 0.06, 'time ill');
});

test('expression-valued parameters are resolved, in any order (they gave NaN)', async () => {
  const project = base();
  project.parameters = { c: { value: 'c_drug + 20' }, c_drug: { value: 'unit * 2' }, unit: { value: 40 }, p: { value: 'half / 5' }, half: { value: 0.5 } };
  const model = convert(project);
  assert.equal(model.states.well.costPerTime, 100);
  const r = await simulate(model);
  close(r.summary.meanCost, 100 * stay(0.1), 12, 'cost');
});

test('strategy overrides are read against the base values', () => {
  const rate = (overrides) => convert(base(), overrides).states.well.scheduledEvents[0].parameters.rate;
  close(rate({}), -Math.log(0.9), 1e-12, 'base');
  close(rate({ p: 'p * 0.5' }), -Math.log(0.95), 1e-12, 'override');
});

test('an absorbing state with a payoff counts to the end of follow-up; a state without a utility counts 1; the dead count nothing', async () => {
  const project = base();
  project.states.ill = { label: 'Cured', type: 'absorbing', initial_probability: 0, cost: 0, utility: 0.9 };
  project.transitions = { a: { from: 'well', to: 'ill', probability: 0.1 } };
  let r = await simulate(convert(project));
  close(r.summary.meanQALY, 0.8 * stay(0.1) + 0.9 * (20 - stay(0.1)), 0.02, 'QALYs with cure');
  close(r.summary.meanLY, 20, 1e-9, 'life years with cure');

  const plain = base();
  delete plain.states.well.utility; delete plain.states.dead.utility;
  r = await simulate(convert(plain));
  close(r.summary.meanQALY, stay(0.1), 0.15, 'QALYs at utility 1');
  close(r.summary.meanLY, r.summary.meanQALY, 1e-9, 'the dead add neither');
});

test('a value that changes over time is refused by name', () => {
  const project = base();
  project.parameters.p.value = '0.01 * age';
  assert.throws(() => convert(project), /Parameter p: "0\.01 \* age" changes over time/);
});
