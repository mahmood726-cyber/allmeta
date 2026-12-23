// Strategy parameter overrides must reach parameters defined as expressions of the overridden one.
// Before the fix: cost b = 2 * a with a overridden 100 -> 300 stayed at 200 (expected 600).
const {test} = require('node:test'); const assert = require('node:assert/strict');
const {harness} = require('./lane-harness.cjs');
function proj(params, overrides) {
  return {version: '0.1', metadata: {id: 'ov', name: 'ov'}, model: {type: 'markov_cohort'},
    settings: {time_horizon: 1, cycle_length: 1, discount_rate_costs: 0, discount_rate_qalys: 0,
      half_cycle_correction: 'start', currency: 'GBP', starting_age: 50},
    parameters: params,
    states: {s: {label: 'S', type: 'transient', initial_probability: 1, cost: 'b', utility: 1}},
    transitions: {ss: {from: 's', to: 's', probability: 1}},
    strategies: {base: {label: 'base', is_comparator: true}, ov: {label: 'ov', parameter_overrides: overrides}}};
}
function costs(params, overrides) {
  const {MarkovEngine} = harness();
  const r = new MarkovEngine().runAllStrategies(proj(params, overrides));
  return [r.strategies.base.total_costs, r.strategies.ov.total_costs];
}
test('numeric override of a reaches the derived cost b = 2 * a', () => {
  assert.deepEqual(costs({a: {value: 100}, b: {value: '2 * a'}}, {a: 300}), [200, 600]);
});
test('chain b = 2 * a, c = b + 1 follows the override', () => {
  const {MarkovEngine} = harness();
  const p = proj({a: {value: 100}, b: {value: '2 * a'}, c: {value: 'b + 1'}}, {a: 300});
  p.states.s.cost = 'c';
  const r = new MarkovEngine().runAllStrategies(p);
  assert.equal(r.strategies.base.total_costs, 201); assert.equal(r.strategies.ov.total_costs, 601);
});
test('expression override of a reaches the derived cost', () => {
  assert.deepEqual(costs({a: {value: 100}, b: {value: '2 * a'}}, {a: '150 + 150'}), [200, 600]);
});
test('overriding the derived parameter itself still wins', () => {
  assert.deepEqual(costs({a: {value: 100}, b: {value: '2 * a'}}, {b: 7}), [200, 7]);
});
