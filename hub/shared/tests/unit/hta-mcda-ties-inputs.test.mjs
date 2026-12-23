// HTA mcda.js / networkMCDA.js / expectedLoss.js: exact ties in the simulated rankings, and inputs that were
// taken without a word. Found on new inputs while checking PR #1113 (the archived R check uses order(), which
// breaks ties by position exactly as the engines did, so it could not see the first problem).
//
// 1. Ties. Partial values are clamped to the scale, so two options at or beyond the same end of a scale get the
//    same value: an exact tie, with positive probability in a simulation. The engines gave the better rank to
//    whichever option was LISTED first: effects 25 and 30 on a scale of 0 to 20 gave P(best) = 100% and 0%, and
//    swapping the two rows swapped the answer. weightedSum already gives tied options the same rank. A tie is now
//    shared equally among the tied ranks (R by hand: rank probabilities 0.5 / 0.5).
// 2. Inputs. A missing value in rankAcceptability or detectDominance became NaN and the option was ranked first
//    in every draw; a NaN weight or effect gave NaN scores with ranks 1, 2, 3; a negative weight was accepted;
//    a cost or QALY missing from a probabilistic draw was read as 0. All are refused now, as weightedSum already
//    refused a missing or non-finite value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';

const H = loadHTA([...CORE, 'engine/expectedLoss.js', 'engine/mcda.js', 'engine/networkMCDA.js'], ['ExpectedLossEngine', 'MCDAEngine', 'NetworkMCDAEngine']);
const crit = [{ name: 'c1', direction: 'maximize', scale: [0, 20] }];
const rp = r => Array.from(r).map(t => Array.from(t.rankProb));
const N = () => new H.NetworkMCDAEngine({ seed: 11 });

test('network MCDA: options clamped to the same end of the scale share the ranks, whatever the listing order', () => {
  for (const order of [['T1', 'T2'], ['T2', 'T1']]) {
    const r = N().probabilisticRanking({ treatments: order, effects: { c1: { T1: 25, T2: 30 } }, uncertainty: { c1: { T1: 0.5, T2: 0.5 } } }, crit, { c1: 1 }, 4000).treatments;
    assert.deepEqual(rp(r), [[0.5, 0.5], [0.5, 0.5]], order.join(','));
    Array.from(r).forEach(t => { assert.equal(t.bestProb, 0.5); assert.equal(t.meanRank, 1.5); });
  }
});

test('network MCDA: equal effects without uncertainty share ranks 1 and 2; the third keeps rank 3', () => {
  const r = N().probabilisticRanking({ treatments: ['T1', 'T2', 'T3'], effects: { c1: { T1: 7, T2: 7, T3: 3 } } }, crit, { c1: 1 }, 500).treatments;
  assert.deepEqual(rp(r), [[0.5, 0.5, 0], [0.5, 0.5, 0], [0, 0, 1]]);
});

test('network MCDA: partial clamping (means 19, SD 1, scale top 20): P(best) is 0.5 by symmetry, not 0.513 for the first listed', () => {
  const n = 400000, r = N().probabilisticRanking({ treatments: ['T1', 'T2'], effects: { c1: { T1: 19, T2: 19 } }, uncertainty: { c1: { T1: 1, T2: 1 } } }, crit, { c1: 1 }, n).treatments;
  // first-listed-wins gave 0.5 + 0.5 * P(X > 20)^2 = 0.51259 (16 standard errors from 0.5)
  assert.ok(Math.abs(r[0].bestProb - 0.5) < 4.5 * Math.sqrt(0.25 / n), `P(T1 best) = ${r[0].bestProb}`);
  assert.ok(Math.abs(r[0].bestProb + r[1].bestProb - 1) < 1e-9);
});

test('SMAA: options clamped to the same end share the ranks and the central weights; a tie-free problem is unchanged', () => {
  const M = new H.MCDAEngine({ seed: 3 });
  const alts = [{ name: 'A', values: { c1: 25 } }, { name: 'B', values: { c1: 30 } }, { name: 'C', values: { c1: 5 } }];
  const r = Array.from(M.rankAcceptability(alts, crit, [{ criterion: 'c1', dist: { type: 'gamma', shape: 2, scale: 1 } }], 2000));
  assert.deepEqual(rp(r), [[0.5, 0.5, 0], [0.5, 0.5, 0], [0, 0, 1]]);
  assert.ok(Math.abs(r[0].centralWeight.c1 - 1) < 1e-12 && Math.abs(r[1].centralWeight.c1 - 1) < 1e-12);
  assert.equal(r[2].centralWeight.c1, 0);
  // rows still sum to 1 in a tie-free problem
  const c2 = [...crit, { name: 'c2', direction: 'minimize', scale: [0, 10] }];
  const a2 = [{ name: 'A', values: { c1: 12, c2: 3 } }, { name: 'B', values: { c1: 15, c2: 6 } }, { name: 'C', values: { c1: 5, c2: 1 } }];
  const d2 = c2.map(c => ({ criterion: c.name, dist: { type: 'gamma', shape: 2, scale: 1 } }));
  for (const t of Array.from(new H.MCDAEngine({ seed: 3 }).rankAcceptability(a2, c2, d2, 3000))) assert.ok(Math.abs(Array.from(t.rankProb).reduce((s, v) => s + v, 0) - 1) < 1e-9);
});

test('SMAA: weight draws that are all zero are refused, not reported as rank probabilities of 0', () => {
  const M = new H.MCDAEngine({ seed: 3 });
  assert.throws(() => M.rankAcceptability([{ name: 'A', values: { c1: 2 } }, { name: 'B', values: { c1: 3 } }], crit, [{ criterion: 'c1', dist: { type: 'fixed', value: 0 } }], 100), /weight/i);
});

test('missing or non-finite values and weights are refused everywhere, not ranked', () => {
  const M = new H.MCDAEngine({ seed: 3 }), gam = [{ criterion: 'c1', dist: { type: 'gamma', shape: 2, scale: 1 } }];
  const holed = [{ name: 'A', values: {} }, { name: 'B', values: { c1: 3 } }], nan = [{ name: 'A', values: { c1: NaN } }, { name: 'B', values: { c1: 3 } }];
  const ok = [{ name: 'A', values: { c1: 2 } }, { name: 'B', values: { c1: 3 } }];
  for (const alts of [holed, nan]) {
    assert.throws(() => M.rankAcceptability(alts, crit, gam, 50), /value/i);
    assert.throws(() => M.detectDominance(alts, crit), /value/i);
    assert.throws(() => M.weightSensitivity(alts, crit, { c1: 1 }, 'c1', 4), /value/i);
  }
  assert.throws(() => M.weightedSum(ok, crit, { c1: NaN }), /weight/i);
  const two = [...crit, { name: 'c2', direction: 'maximize', scale: [0, 20] }], ok2 = [{ name: 'A', values: { c1: 5, c2: 1 } }, { name: 'B', values: { c1: 1, c2: 5 } }];
  assert.throws(() => M.weightedSum(ok2, two, { c1: 1.5, c2: -0.5 }), /negative/i);
  assert.equal(Array.from(M.weightedSum(ok2, two, { c1: 1, c2: 0 }))[0].name, 'A', 'a weight of 0 is allowed');
  const E = new H.NetworkMCDAEngine();
  assert.throws(() => E.evaluate({ treatments: ['A', 'B'], effects: { c1: { A: NaN, B: 3 } } }, crit, { c1: 1 }), /effect/i);
  assert.throws(() => E.evaluate({ treatments: ['A', 'B'], effects: { c1: { A: 5, B: 3 }, c2: { A: 1, B: 9 } } }, two, { c1: 2, c2: -1 }), /negative/i);
  assert.throws(() => E.evaluate({ treatments: ['A', 'B'], effects: { c1: { A: 5, B: 3 } } }, crit, { c1: NaN }), /weight/i);
  assert.throws(() => E.probabilisticRanking({ treatments: ['A', 'B'], effects: { c1: { A: 5, B: 3 } }, uncertainty: { c1: { A: NaN, B: 1 } } }, crit, { c1: 1 }, 10), /uncertainty/i);
  assert.throws(() => E.probabilisticRanking({ treatments: ['A', 'B'], effects: { c1: { A: 5, B: 3 } }, uncertainty: { c1: { A: -1, B: 1 } } }, crit, { c1: 1 }, 10), /uncertainty/i);
});

test('expected loss: a cost or QALY missing from a draw, or not finite, is refused, not read as 0', () => {
  const e = new H.ExpectedLossEngine();
  assert.throws(() => e.compute([{ costs: { B: 1 }, qalys: { B: 1 } }, { costs: { A: 200, B: 1 }, qalys: { A: 1, B: 1 } }], ['A', 'B'], [100]), /iteration 1.*"A"/);
  assert.throws(() => e.compute([{ costs: { A: NaN, B: 1 }, qalys: { A: 1, B: 1 } }], ['A', 'B'], [100]), /iteration 1.*"A"/);
  assert.throws(() => e.opportunityCost([{ costs: { A: 2, B: 1 }, qalys: { A: 1 } }], ['A', 'B'], [100], 10), /iteration 1.*"B"/);
  const r = e.compute([{ costs: { A: 0, B: 1 }, qalys: { A: 0, B: 1 } }], ['A', 'B'], [100]);
  assert.equal(r.curves[0].optimalStrategy, 'B', 'a real 0 is still a number');
});
