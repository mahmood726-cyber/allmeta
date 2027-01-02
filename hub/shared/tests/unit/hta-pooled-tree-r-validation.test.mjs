// HTA pooledTree.js (pooled effect -> two-arm decision tree, rolled back by DecisionTreeEngine) against an independent base-R
// reference (hta-pooled-tree-r-validation.R, written from the model description alone), plus checks that need no R.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledTree: T, PooledModel: M } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/decisionTree.js', 'engine/pooledTree.js'], ['PooledTree', 'PooledModel']);
const here = path.dirname(fileURLToPath(import.meta.url));
const fxPath = path.join(here, 'hta-pooled-tree-r-validation.json');
const near = (got, want, tol, msg) => assert.ok(relDiff(got, want) <= tol || Math.abs(got - want) <= tol, `${msg}: ${got} vs R ${want}`);

const base = () => ({ effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1, tau2: 0.01 },
  tree: { pEvent: 0.2, timeFrame: 1, utility: 0.8, qalyLoss: 0.3, costs: { drugInt: 1500, drugComp: 200, event: 8000, noEvent: 100 } },
  uncertainty: { pEvent: 0.03, utility: 0.05, qalyLoss: 0.05, drugInt: 150, drugComp: 20, cEvent: 1500, cNoEvent: 20 } });

test('the tree is rolled back by the page DecisionTreeEngine and equals a hand calculation', () => {
  const e = T.buildEngine(); assert.equal(e.nodes.size, 7); assert.equal(e.nodes.get('d').type, 'decision'); assert.equal(e.nodes.get('c_int').type, 'chance');
  const s = base(), r = T.run(s, null, [30000]), p1 = 1 - Math.pow(0.8, 0.7);
  near(r.pEventIntervention, p1, 1e-15, 'p1'); assert.equal(r.pEventComparator, 0.2);
  near(r.intervention.cost, p1 * 9500 + (1 - p1) * 1600, 1e-12, 'cost int'); near(r.comparator.cost, 0.2 * 8200 + 0.8 * 300, 1e-12, 'cost comp');
  near(r.intervention.qaly, 0.8 - p1 * 0.3, 1e-12, 'qaly int'); near(r.comparator.qaly, 0.8 - 0.2 * 0.3, 1e-12, 'qaly comp');
  near(r.nmb[30000], 30000 * r.incrementalQaly - r.incrementalCost, 1e-12, 'nmb'); near(r.icer, r.incrementalCost / r.incrementalQaly, 1e-14, 'icer');
  // one tree object serves every draw: nothing of a previous evaluation is left behind
  const r2 = T.run(s, null, [30000], e), r3 = T.run(s, { pEvent: 0.5 }, [], e), r4 = T.run(s, null, [30000], e);
  assert.deepEqual(r2.intervention, r4.intervention); assert.ok(r3.comparator.cost > r2.comparator.cost); assert.equal(e.calculationCache.size, 0);
});

test('the effect measure acts on the event probability exactly as in the Markov model, in the right direction', () => {
  ['HR', 'RR', 'OR'].forEach(m => { const s = base(); s.effect.measure = m;
    [0.05, 0.2, 0.6].forEach(p0 => { s.tree.pEvent = p0; const r = T.run(s); near(r.pEventIntervention, M.applyEffect(m, p0, 0.7), 1e-15, m); assert.ok(r.pEventIntervention < p0, m + ' a ratio below 1 lowers the event risk'); }); });
  const s = base(); s.effect.logEst = 0; s.tree.costs.drugInt = s.tree.costs.drugComp; const r = T.run(s);
  near(r.incrementalCost, 0, 1e-9, 'dC'); near(r.incrementalQaly, 0, 1e-12, 'dQ');
  s.effect.logEst = Math.log(1.3); assert.ok(T.run(s).incrementalQaly < 0, 'a harmful ratio costs QALYs');
  assert.equal(M.applyEffect('OR', 1, 0.7), 1); assert.equal(M.applyEffect('RR', 1, 0.7), 0.7, 'a risk ratio scales a risk of 1'); assert.equal(M.applyEffect('RR', 1, 3), 1); assert.equal(M.applyEffect('HR', 0, Infinity), 0); assert.equal(M.applyEffect('HR', 0.3, Infinity), 1);
  ['HR', 'RR', 'OR'].forEach(m => { const t = base(); t.effect.measure = m; t.effect.logEst = 800; const r = T.run(t); assert.equal(r.pEventIntervention, 1, m + ' overflow'); assert.ok(Number.isFinite(r.incrementalCost) && Number.isFinite(r.incrementalQaly)); });
});

test('errors are returned, not thrown; impossible inputs are refused, not held fixed', () => {
  const bad = (f, re) => { const s = base(); f(s); const r = T.run(s); assert.ok(r.errors && r.errors.length, 'no error'); if (re) assert.ok(r.errors.some(x => re.test(x)), r.errors.join('|')); };
  bad(s => { s.effect.measure = 'SMD'; }, /HR, RR or OR/); bad(s => { s.tree.pEvent = 1.2; }, /probability/); bad(s => { s.tree.timeFrame = 6; }, /time frame/);
  bad(s => { s.tree.timeFrame = 0; }, /time frame/); bad(s => { s.tree.utility = 1.4; }, /utility/); bad(s => { s.tree.qalyLoss = -1; }, /QALY loss/);
  bad(s => { s.tree.costs.event = NaN; }, /Cost of the event/); bad(s => { s.effect.tau2 = -0.02; }, /tau2/); bad(s => { s.effect.se = -1; }, /standard error/);
  bad(s => { s.uncertainty.pEvent = 0.4; }, /too large/); bad(s => { s.uncertainty.cEvent = -5; }, /standard error/); bad(s => { s.tree.costs.drugComp = 0; s.uncertainty.drugComp = 20; }, /zero/);
  assert.ok(T.psa(Object.assign(base(), { effect: { measure: 'HR', logEst: NaN, se: 0.1 } }), 10, 1, [0]).errors.length);
  assert.ok(T.psa(base(), 0, 1, [20000]).errors.length, 'nothing to summarise is an error, not NaN');
});

test('probabilistic run: reproducible by seed, nothing dropped, prediction wider than confidence, EVPI sane', () => {
  const s = base(), a = T.psa(s, 600, 11, [0, 20000, 30000]), b = T.psa(s, 600, 11, [0, 20000, 30000]);
  assert.deepEqual(a.ceac, b.ceac); assert.equal(a.n, 600); assert.equal(a.skipped, 0);
  assert.ok(a.dC.every(Number.isFinite) && a.dQ.every(Number.isFinite));
  a.evpi.forEach(x => assert.ok(x.evpi >= -1e-9)); assert.equal(a.evpi[0].evpi, 0);
  const sd = arr => { const m = arr.reduce((x, y) => x + y, 0) / arr.length; return Math.sqrt(arr.reduce((x, y) => x + (y - m) * (y - m), 0) / arr.length); };
  s.uncertainty = {}; s.effect.tau2 = 0.09;
  const lo = T.sample(s, 4000, 3, 'mean').map(d => d.logEffect), hi = T.sample(s, 4000, 3, 'prediction').map(d => d.logEffect);
  assert.ok(sd(hi) > sd(lo) * 2, 'prediction sd ' + sd(hi) + ' vs ' + sd(lo));
  // Hartung-Knapp interval of 3 studies: t draws span the interval (the same helper as the Markov path)
  const h = base(); h.uncertainty = {}; h.effect.logEst = Math.log(Math.sqrt(0.45)); h.effect.se = M.seFromInterval(0.5, 0.9, 3, 'hk', 0.95); h.effect.df = 2;
  const n = 40000, le = T.sample(h, n, 7).map(d => d.logEffect).sort((x, y) => x - y);
  assert.ok(Math.abs(Math.exp(le[Math.floor(0.025 * n)]) - 0.5) < 0.02 && Math.abs(Math.exp(le[Math.floor(0.975 * n)]) - 0.9) < 0.03);
  // a draw far out in the harmful tail is a valid tree (probability 1), never dropped
  const w = base(); w.effect = { measure: 'OR', logEst: 0, se: 8, tau2: 0, df: 1 }; w.uncertainty = {};
  const r = T.psa(w, 3000, 5, [20000]); assert.equal(r.skipped, 0); assert.equal(r.n, 3000); assert.ok(Number.isFinite(r.meanDeltaCost) && Number.isFinite(r.meanDeltaQaly));
});

test('hand-off to the Evidence to Decision page has the agreed fields and says what the tree is', () => {
  const s = base(), det = T.run(s, null, [20000, 25000, 30000, 35000]), prob = T.psa(s, 300, 1, [20000, 25000, 30000, 35000]);
  const h = T.handoff(s, det, prob, { population: 1000 });
  ['source', 'comparator', 'intervention', 'icer_per_qaly', 'nmb_at_20k', 'nmb_at_25k', 'nmb_at_30k', 'nmb_at_35k', 'prob_ce_20k', 'prob_ce_25k', 'prob_ce_30k', 'prob_ce_35k', 'incremental_cost', 'incremental_qaly', 'budget_impact_year1', 'model_type', 'discount_rate', 'horizon_years', 'nice_reference_case_flags'].forEach(k => assert.ok(k in h, k));
  assert.equal(h.model_type, 'decision_tree_2arm'); assert.equal(h.discount_rate, null, 'a tree of one year or less is not discounted: say null, not 0%'); assert.equal(h.horizon_years, 1); assert.equal(h.source, 'hta');
  near(h.budget_impact_year1, 1000 * (det.intervention.cost - det.comparator.cost), 1e-12, 'budget');
  assert.equal(T.handoff(s, det, prob, {}).budget_impact_year1, null);
  s.tree.timeFrame = 2; assert.equal(T.handoff(s, T.run(s), prob, {}).discount_rate, 0, 'over a year the tree is undiscounted, and the hand-off says 0');
  assert.equal(T.handoff(s, T.run(s), prob, { population: 1000 }).budget_impact_year1, null, 'costs of a 2-year tree are not a first-year budget');
});

// ---- against R: the fixture is committed, so a missing or empty one is a failure, never a skip ----
const haveFx = fs.existsSync(fxPath);
test('R reference file is present and has the agreed coverage', () => {
  assert.ok(haveFx, 'hta-pooled-tree-r-validation.json is missing (run hta-pooled-tree-r-validation.R on a machine with R)');
  const f = JSON.parse(fs.readFileSync(fxPath, 'utf8'));
  assert.ok(f.det.length >= 12); assert.equal(f.psa.length, 4);
  assert.deepEqual([...new Set(f.det.map(c => c.spec.effect.measure))].sort(), ['HR', 'OR', 'RR']);
  f.det.forEach(c => ['costInt', 'qalyInt', 'costComp', 'qalyComp', 'dC', 'dQ', 'pInt', 'pComp'].forEach(k => assert.ok(Number.isFinite(c.expected[k]), k)));
  f.psa.forEach((q, i) => { const n = q.draws.length; assert.ok(n >= 500, 'psa ' + (i + 1) + ' draws'); assert.equal(q.dC.length, n); assert.equal(q.dQ.length, n);
    assert.ok(q.wtp.length >= 5); assert.equal(q.ceac.length, q.wtp.length); assert.equal(q.evpi.length, q.wtp.length); assert.equal(q.meanInb.length, q.wtp.length); });
});
if (haveFx) {
  const fx = JSON.parse(fs.readFileSync(fxPath, 'utf8'));
  test('deterministic cases match R: arm totals, increments, probabilities', () => {
    fx.det.forEach((c, i) => { const r = T.run(c.spec), e = c.expected, tag = 'case ' + (i + 1);
      assert.equal(r.errors.length, 0, tag);
      near(r.intervention.cost, e.costInt, 1e-12, tag + ' cost int'); near(r.comparator.cost, e.costComp, 1e-12, tag + ' cost comp');
      near(r.intervention.qaly, e.qalyInt, 1e-12, tag + ' qaly int'); near(r.comparator.qaly, e.qalyComp, 1e-12, tag + ' qaly comp');
      near(r.incrementalCost, e.dC, 1e-11, tag + ' dC'); near(r.incrementalQaly, e.dQ, 1e-11, tag + ' dQ');
      near(r.pEventIntervention, e.pInt, 1e-13, tag + ' p int'); near(r.pEventComparator, e.pComp, 1e-13, tag + ' p comp'); });
  });
  test('probabilistic cases match R draw by draw and in ICER, CEAC and EVPI', () => {
    fx.psa.forEach((q, i) => { const s = q.spec, tag = 'psa ' + (i + 1), dC = [], dQ = [];
      q.draws.forEach((d, j) => { const r = T.run(s, d, []); assert.equal(r.errors.length, 0, tag + ' draw ' + j); near(r.incrementalCost, q.dC[j], 1e-11, tag + ' dC ' + j); near(r.incrementalQaly, q.dQ[j], 1e-11, tag + ' dQ ' + j); dC.push(r.incrementalCost); dQ.push(r.incrementalQaly); });
      const sm = M.summarise(dC, dQ, q.wtp);
      near(sm.icer, q.icer, 1e-10, tag + ' ICER'); near(sm.meanDeltaCost, q.meanDC, 1e-11, tag + ' mean dC'); near(sm.meanDeltaQaly, q.meanDQ, 1e-11, tag + ' mean dQ');
      sm.ceac.forEach((c, k) => { near(c.prob, q.ceac[k], 1e-12, tag + ' ceac ' + q.wtp[k]); near(c.meanInb, q.meanInb[k], 1e-9, tag + ' mean INB ' + q.wtp[k]); near(sm.evpi[k].evpi, q.evpi[k], 1e-8, tag + ' EVPI ' + q.wtp[k]); });
    });
  });
}

test('a draw that is not a number fails the whole run: nothing is replaced by the typed value, nothing is skipped (Codex review traps)', () => {
  // a Beta whose shape is below 0.1 cannot be drawn from: refused up front, not turned into NaN draws that fall back to the mean
  const a = base(); a.effect.se = 0; a.uncertainty = { pEvent: 0.399999 };
  assert.ok(T.validate(a).some(x => /too extreme|too large/.test(x)), 'extreme Beta refused');
  // the same defect reaching the model by another route: a NaN draw is refused, not replaced by the typed risk
  const s = base(), bad = T.run(s, { pEvent: NaN }); assert.ok(bad.errors.length, 'NaN draw reaches the result as an error');
  // overflowing costs on half the draws: the run fails as a whole (it used to report 821 of 1000 draws and an infinite mean)
  const o = { effect: { measure: 'RR', logEst: 0, se: 0.5, tau2: 0 }, tree: { pEvent: 0.2, timeFrame: 1, utility: 0.8, qalyLoss: 0.3, costs: { drugInt: 8e307, drugComp: -8e307, event: 8e307, noEvent: -8e307 } }, uncertainty: {} };
  const r = T.psa(o, 1000, 5, [0]); assert.ok(r.errors.length > 0 && !r.n, 'overflow is refused, not summarised'); assert.ok(r.skipped > 0);
  // a negative standard error is refused (the page used to turn it into 0)
  const n = base(); n.uncertainty.cEvent = -5; assert.ok(T.validate(n).some(x => /standard error/.test(x)));
  // and the ordinary case is unchanged: every draw kept
  const ok = T.psa(base(), 300, 7, [30000]); assert.equal(ok.errors.length, 0); assert.equal(ok.n, 300); assert.equal(ok.skipped, 0);
});
