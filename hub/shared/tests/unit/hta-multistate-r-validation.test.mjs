// HTA multiStateModel.js (continuous-time Markov cohort model) against an independent R reference
// (hta-multistate-r-validation.R -> .json). 40 models: 2 to 6 states, with and without an absorbing state,
// rates from 0.01 to 60 per unit time, cycle lengths 1/12 to 2.
// expm / msm / mstate do not load in webR: exp(Q t) is computed in base R by scaling and squaring with a
// 25-term Taylor series, cross-checked against the eigen-decomposition (the two agree to 3e-12).
// Costs and QALYs follow the page's own convention (reward x occupancy x cycle length, discounted at the end
// of the cycle; half-cycle correction = mean of start and end occupancy), applied to R's occupancies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const H = loadHTA([...CORE, 'engine/multiStateModel.js'], ['MultiStateModelEngine'], {});
const fx = readFixture('hta-multistate-r-validation.json');
const eng = new H.MultiStateModelEngine();
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const runCase = c => {
  const states = c.init.map((p, i) => ({ name: 's' + i, initial: p, absorbing: i === c.absorbing }));
  const transitions = [];
  c.Q.forEach((row, i) => row.forEach((q, j) => { if (i !== j && q > 0) transitions.push({ from: 's' + i, to: 's' + j, rate: q }); }));
  const rewards = {};
  states.forEach((s, i) => { rewards[s.name] = { cost: c.cost[i], qaly: c.qaly[i] }; });
  return eng.run({ states, transitions, rewards, timeHorizon: c.horizon, cycleLength: c.dt,
    discountRateCosts: c.rc, discountRateOutcomes: c.ro, halfCycleCorrection: c.hcc });
};
const results = fx.cases.map(c => [c, runCase(c)]);

test('fixture: 40 models, absorbing and irreducible', () => {
  assert.equal(fx.cases.length, 40);
  assert.ok(fx.cases.some(c => c.absorbing < 0) && fx.cases.some(c => c.absorbing >= 0));
});

test('transition probabilities equal exp(Q t)', () => {
  for (const [c, r] of results) {
    c.P.forEach((row, i) => row.forEach((p, j) => assert.ok(Math.abs(r.transitionProbMatrix[i][j] - p) < 1e-10, `${c.id} P[${i}][${j}]`)));
    c.Q.forEach((row, i) => row.forEach((q, j) => assert.ok(Math.abs(r.transitionRateMatrix[i][j] - q) <= 1e-12 * Math.max(1, Math.abs(q)), `${c.id} Q[${i}][${j}]: ${r.transitionRateMatrix[i][j]} vs ${q}`)));
  }
});

test('state occupancy over time equals initial x exp(Q t)', () => {
  for (const [c, r] of results) {
    c.rows.forEach((k, q) => c.trace[q].forEach((v, j) => assert.ok(Math.abs(r.stateTrace[k][j] - v) < 1e-9, `${c.id} cycle ${k} state ${j}: ${r.stateTrace[k][j]} vs ${v}`)));
  }
});

test('total discounted costs and QALYs', () => {
  for (const [c, r] of results) {
    assert.ok(rel(r.totalCosts, c.totalCosts) < 1e-9, `${c.id} costs ${r.totalCosts} vs ${c.totalCosts}`);
    assert.ok(rel(r.totalQalys, c.totalQalys) < 1e-9, `${c.id} QALYs ${r.totalQalys} vs ${c.totalQalys}`);
  }
});

test('mean sojourn time is 1 / exit rate', () => {
  for (const [c, r] of results) c.sojourn.forEach((v, i) => { if (v != null) assert.ok(rel(r.sojournTimes['s' + i], v) < 1e-12, `${c.id} state ${i}`); });
});

test('steady state: the stationary distribution, or everyone in the absorbing state', () => {
  for (const [c, r] of results) {
    if (c.absorbing < 0) c.stationary.forEach((v, i) => assert.ok(Math.abs(r.steadyState[i] - v) < 1e-10, `${c.id} state ${i}: ${r.steadyState[i]} vs ${v}`));
    else assert.ok(Math.abs(r.steadyState[c.absorbing] - 1) < 1e-10, `${c.id}: ${r.steadyState[c.absorbing]}`);
  }
});
