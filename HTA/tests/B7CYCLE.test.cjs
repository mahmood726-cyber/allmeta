// B7: parameters that depend on each other in a circle must be reported by the validator.
// The engine breaks such a cycle by setting the parameters to 0 and only logs a console
// warning, so a model with a = b + 1, b = 2 * a ran with total costs of 0 and a clean validation.
const {test} = require('node:test'); const assert = require('node:assert/strict');
const {harness} = require('./lane-harness.cjs');
const base = require('../reference-models/markov_simple/project.json');
test('a circular parameter dependency is a validation error (E005) naming the parameters', () => {
  const {HTAValidator} = harness();
  const p = JSON.parse(JSON.stringify(base));
  p.parameters.c_alive = {value: 'c_x + 1'};
  p.parameters.c_x = {value: 'c_alive * 2'};
  const r = new HTAValidator()._validateProjectObject(p);
  const e = r.errors.filter(x => x.code === 'E005');
  assert.equal(e.length, 1, JSON.stringify(r.errors));
  assert.match(e[0].message, /c_alive/); assert.match(e[0].message, /c_x/);
  assert.equal(r.valid, false);
});
test('a self-referencing parameter is a validation error', () => {
  const {HTAValidator} = harness();
  const p = JSON.parse(JSON.stringify(base));
  p.parameters.c_alive = {value: 'c_alive + 1'};
  assert.ok(new HTAValidator()._validateProjectObject(p).errors.some(x => x.code === 'E005'));
});
test('a chain without a cycle is not flagged', () => {
  const {HTAValidator} = harness();
  const p = JSON.parse(JSON.stringify(base));
  p.parameters.c_x = {value: 500};
  p.parameters.c_alive = {value: 'c_x * 2'};
  assert.equal(new HTAValidator()._validateProjectObject(p).errors.filter(x => x.code === 'E005').length, 0);
});

// Codex review of #846: the engine seeds cycle, time and age into the context before parameters and keeps a
// self-reference to one of them (age = age + 1 is 61 from a starting age of 60), so that is not a cycle to refuse.
test('a parameter that updates a built-in context value (age = age + 1) is not flagged', () => {
  const {HTAValidator, MarkovEngine} = harness();
  const p = JSON.parse(JSON.stringify(base));
  p.parameters.age = {value: 'age + 1'};
  const r = new HTAValidator()._validateProjectObject(p);
  assert.equal(r.errors.filter(x => x.code === 'E005').length, 0, JSON.stringify(r.errors));
  const ctx = new MarkovEngine().buildContext({age: 'age + 1'}, {}, {cycle_length: 1, starting_age: 60}, 0);
  assert.equal(ctx.age, 61);
});
test('a cycle through a built-in still names the parameter the engine zeroes', () => {
  const {HTAValidator} = harness();
  const p = JSON.parse(JSON.stringify(base));
  p.parameters.age = {value: 'c_x + 1'};
  p.parameters.c_x = {value: 'age * 2'};
  const e = new HTAValidator()._validateProjectObject(p).errors.filter(x => x.code === 'E005');
  assert.equal(e.length, 1, JSON.stringify(e));
  assert.match(e[0].message, /c_x/);
});
// Codex review of #846: a long acyclic chain (6000 parameters) must validate, not overflow the call stack.
test('a 6000-parameter acyclic chain validates without a stack overflow', () => {
  const {HTAValidator, ExpressionParser} = harness();
  const p = JSON.parse(JSON.stringify(base));
  for (let i = 0; i < 5999; i++) p.parameters['x' + i] = {value: 'x' + (i + 1)};
  p.parameters.x5999 = {value: '1'};
  const r = new HTAValidator()._validateProjectObject(p);
  assert.equal(r.errors.filter(x => x.code === 'E005').length, 0);
  const exprs = {}; for (let i = 0; i < 20000; i++) exprs['y' + i] = 'y' + (i + 1);
  exprs.y20000 = 'y0';
  const a = ExpressionParser.analyzeDependencies(exprs);
  assert.equal(a.cycles.length, 1);
  assert.equal(a.cycles[0].length, 20002);
});
// Codex review of #846: an expression that every strategy overrides is never evaluated, so it cannot be a cycle.
test('a self-reference that every strategy overrides is not flagged; one left in a strategy is', () => {
  const {HTAValidator} = harness();
  const e005 = p => new HTAValidator()._validateProjectObject(p).errors.filter(x => x.code === 'E005').length;
  const p = JSON.parse(JSON.stringify(base));
  p.parameters.c_alive.value = 'c_alive + 1';
  p.strategies = {base: {label: 'Base', is_comparator: true, parameter_overrides: {c_alive: 1000}}};
  assert.equal(e005(p), 0);
  p.strategies.other = {label: 'Other', parameter_overrides: {}};
  assert.equal(e005(p), 1, 'the second strategy evaluates it');
  p.strategies.other.parameter_overrides = {c_alive: 'c_alive + 1'};
  assert.equal(e005(p), 1, 'a cycle in the override expressions');
});
