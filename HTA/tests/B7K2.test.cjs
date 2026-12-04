// B7 K2 (KNOWN_BUGS E3): the expression language must give R's values.
// log(x) is the natural log in R and heemod; -2^2 is -4 in R (^ binds tighter than unary minus).
// Reference values: tests/fixtures/b7_k2_expressions.json, written by R (tests/fixtures/b7_k2_expressions.R).
const {test} = require('node:test'); const assert = require('node:assert/strict');
const {harness} = require('./lane-harness.cjs');
const ref = require('./fixtures/b7_k2_expressions.json');
const {ExpressionParser} = harness();
for (const c of ref.cases) {
  test(`${c.expr} equals R ${c.r}`, () => {
    const v = ExpressionParser.evaluate(c.expr, ref.context);
    assert.ok(Math.abs(v - c.value) <= 1e-12 * Math.max(1, Math.abs(c.value)), `${c.expr}: page ${v}, R ${c.value}`);
  });
}
test('log refuses a third argument instead of ignoring it', () => {
  assert.throws(() => ExpressionParser.evaluate('log(8, 2, 3)'));
});
test('a model whose state cost uses log() and -k^2 gives the same totals as the cost R computes', () => {
  const {MarkovEngine} = harness();
  const base = require('../reference-models/markov_simple/project.json');
  const mc = ref.model_case;
  const withExpr = JSON.parse(JSON.stringify(base)), withNum = JSON.parse(JSON.stringify(base));
  for (const [k, v] of Object.entries(mc.params)) { withExpr.parameters[k] = {value: v}; withNum.parameters[k] = {value: v}; }
  withExpr.states.alive.cost = mc.expr;
  withNum.states.alive.cost = mc.value;
  const a = new MarkovEngine().runAllStrategies(withExpr), b = new MarkovEngine().runAllStrategies(withNum);
  for (const s of Object.keys(b.strategies)) {
    assert.ok(Math.abs(a.strategies[s].total_costs - b.strategies[s].total_costs) <= 1e-9 * Math.max(1, Math.abs(b.strategies[s].total_costs)),
      `${s}: expression ${a.strategies[s].total_costs}, R-evaluated ${b.strategies[s].total_costs}`);
  }
});
