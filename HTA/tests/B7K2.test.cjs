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
test('a saved project whose expressions changed meaning (log(), -x^y, not x > y) is flagged when it is validated', () => {
  const {HTAValidator} = harness();
  const base = require('../reference-models/markov_simple/project.json');
  const p = JSON.parse(JSON.stringify(base));
  p.parameters.dose = {value: 10}; p.parameters.k = {value: 10};
  p.states.alive.cost = 'c_alive + 100 * log(dose) - k^2';
  p.parameters.flagged = {value: 'if(not dose > 5, 1, 2)'};
  p.parameters.negsq = {value: '-k^2'};
  const r = new HTAValidator()._validateProjectObject(p);
  const w = r.warnings.filter(x => x.code === 'W015');
  assert.ok(w.some(x => /states\.alive\.cost/.test(x.path) && /log\(\)/.test(x.message)), JSON.stringify(w));
  assert.ok(w.some(x => /parameters\.negsq/.test(x.path) && /\^/.test(x.message)), JSON.stringify(w));
  assert.ok(w.some(x => /parameters\.flagged/.test(x.path) && /not/.test(x.message)), JSON.stringify(w));
  // An expression with none of these is not flagged.
  const q = JSON.parse(JSON.stringify(base));
  q.states.alive.cost = 'c_alive + log10(10) + (-2)^2 + -(2^2)';
  q.parameters.paren_not = {value: 'if(not (3 > 5), 1, 2)'};
  assert.equal(new HTAValidator()._validateProjectObject(q).warnings.filter(x => x.code === 'W015').length, 0,
    JSON.stringify(new HTAValidator()._validateProjectObject(q).warnings));
});
// Codex review of #765: log(x, b) used to ignore b (log(8, 2) was log10(8) = 0.903) and is now base b (3), so a saved
// project that used it changes value and must be flagged; and strategy parameter_overrides are expressions too.
test('log(x, base) is flagged: it ignored the base before', () => {
  const {HTAValidator, ExpressionParser} = harness();
  assert.ok(ExpressionParser.changedMeaning('1000 * log(8, 2)').some(m => /log\(x, base\)/.test(m)));
  const base = require('../reference-models/markov_simple/project.json');
  const p = JSON.parse(JSON.stringify(base));
  p.states.alive.cost = '1000 * log(8, 2)';
  const w = new HTAValidator()._validateProjectObject(p).warnings.filter(x => x.code === 'W015');
  assert.ok(w.some(x => /states\.alive\.cost/.test(x.path)), JSON.stringify(w));
});
test('strategy parameter_overrides are checked for changed meaning', () => {
  const {HTAValidator} = harness();
  const base = require('../reference-models/markov_simple/project.json');
  const p = JSON.parse(JSON.stringify(base));
  const sid = Object.keys(p.strategies)[0];
  p.strategies[sid].parameter_overrides = {...(p.strategies[sid].parameter_overrides || {}), c_alive: '1000 * log(100)'};
  const w = new HTAValidator()._validateProjectObject(p).warnings.filter(x => x.code === 'W015');
  assert.ok(w.some(x => x.path === `strategies.${sid}.parameter_overrides.c_alive` && /log\(\)/.test(x.message)), JSON.stringify(w));
});
