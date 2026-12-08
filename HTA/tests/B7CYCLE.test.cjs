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
