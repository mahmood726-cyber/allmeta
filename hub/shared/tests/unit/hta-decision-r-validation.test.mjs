// HTA Pro decision-tree rollback and budget-impact engines against the independent R reference
// (hta-decision-r-validation.R -> .json; 150 trees, 102 of them holding a Markov node; 150
// budget-impact set-ups). No R package is used: the reference is a short recursive rollback and
// a year-by-year budget sum written out in base R.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const { DecisionTreeEngine, BudgetImpactEngine } = loadHTA([...CORE, 'engine/decisionTree.js', 'engine/budgetImpact.js'], ['DecisionTreeEngine', 'BudgetImpactEngine']);
const fx = readFixture('hta-decision-r-validation.json');
const hasMarkov = n => n.t === 'M' || (n.ch || []).some(hasMarkov);

function roll(c) {
  const e = new DecisionTreeEngine({ discountRate: c.dr }); let id = 0;
  const build = n => {
    const me = 'n' + (id++);
    if (n.t === 'T') e.createTerminalNode(me, me, { cost: n.cost, qaly: n.qaly, effectiveness: n.qaly });
    else if (n.t === 'M') e.createMarkovNode(me, me, { states: n.cost.map((_, i) => 's' + i), transitions: n.P,
      rewards: Object.fromEntries(n.cost.map((c0, i) => ['s' + i, { cost: c0, utility: n.util[i] }])), cycles: n.cycles });
    else if (n.t === 'C') { e.createChanceNode(me, me); n.ch.forEach((ch, i) => e.addChild(me, build(ch), { probability: n.p[i] })); }
    else { e.createDecisionNode(me, me); n.ch.forEach((ch, i) => e.addChild(me, build(ch), { label: 'opt' + i })); }
    return me;
  };
  e.setRoot(build(c.root));
  return e.rollBack({ decisionCriterion: c.criterion, wtp: c.wtp }).rootExpectedValue;
}
function trees(cases, label) {
  let max = 0;
  for (const c of cases) {
    const r = roll(c);
    r.strategyResults.forEach((s, i) => {
      const d = Math.max(relDiff(s.cost, c.strategy_cost[i]), relDiff(s.qaly, c.strategy_qaly[i])); max = Math.max(max, d);
      assert.ok(d <= 1e-11, `${c.id} strategy ${i}: page cost ${s.cost} QALY ${s.qaly}; R ${c.strategy_cost[i]}, ${c.strategy_qaly[i]}`);
    });
    assert.equal(r.optimalStrategyIndex, c.optimal, `${c.id} chosen strategy`);
  }
  console.log(label, cases.length, 'trees, max rel diff', max);
}

test('fixture holds 150 trees and 150 budget-impact set-ups', () => { assert.equal(fx.trees.length, 150); assert.equal(fx.bia.length, 150); });

test('trees of decision, chance and terminal nodes roll back to the R values', () => {
  trees(fx.trees.filter(c => !hasMarkov(c.root)), 'no Markov node:');
});

test('trees holding a Markov node roll back to the R values (a state utility of 0 and a zero stay-probability are kept)', () => {
  trees(fx.trees.filter(c => hasMarkov(c.root)), 'with Markov node:');
});

test('budget impact: eligible population, yearly patients, incremental budget, discounted totals and peak year equal R', () => {
  let max = 0;
  for (const c of fx.bia) {
    const r = new BudgetImpactEngine().run(c.config);
    assert.equal(r.eligiblePopulation, c.eligible, `${c.id} eligible population`);
    r.yearlyBudget.forEach((y, i) => {
      assert.equal(y.patients, c.patients[i], `${c.id} patients year ${i + 1}`);
      const d = Math.max(relDiff(y.incremental, c.incremental[i]), relDiff(y.discountedIncremental, c.discounted[i])); max = Math.max(max, d);
      assert.ok(d <= 1e-11, `${c.id} year ${i + 1}: page ${y.incremental} R ${c.incremental[i]}`);
    });
    const d = Math.max(relDiff(r.totalIncremental, c.total), relDiff(r.totalDiscounted, c.total_discounted), relDiff(r.perPatientIncremental, c.per_patient)); max = Math.max(max, d);
    assert.ok(d <= 1e-11, `${c.id} totals`);
    assert.equal(r.summary.peakYear, c.peak_year, `${c.id} peak year`);
  }
  console.log('budget impact:', fx.bia.length, 'set-ups, max rel diff', max);
});
