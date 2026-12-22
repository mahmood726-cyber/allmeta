// HTA semiMarkov.js (semi-Markov cohort model with tunnel states) against an independent R reference
// (hta-semi-markov-r-validation.R -> .json). 30 models: 10 networks (2 to 4 states; Weibull, gamma, log-normal
// and constant sojourn hazards, alone and competing, with and without return transitions) x cycle lengths
// 1, 1/4 and 1/12.
// The reference computes, for a cohort that has spent t cycles in a state, the exact probability of each exit
// during the next cycle from the sojourn-time distributions with stats::integrate, then runs the same
// tunnel-state cohort. There is no R package that does this out of the box; the cohort conventions (arrivals
// start at time-in-state 0 at the cycle boundary; per-cycle costs on start-of-cycle occupancy) are the page's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const H = loadHTA([...CORE, 'engine/semiMarkov.js'], ['SemiMarkovEngine'], { AlmTail });
const fx = readFixture('hta-semi-markov-r-validation.json');
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const runCase = c => {
  const transitions = {};
  c.transitions.forEach(t => { transitions[t.from + '->' + t.to] = t.spec; });
  const costs = {}, utilities = {};
  c.states.forEach((s, i) => { costs[s] = c.cost[i]; utilities[s] = c.util[i]; });
  return new H.SemiMarkovEngine({ maxCycles: 100 }).run({ states: c.states, transitions, initial: c.initial,
    timeHorizon: c.timeHorizon, cycleLength: c.cycleLength, halfCycleCorrection: c.hcc,
    discountRateCosts: c.rc, discountRateOutcomes: c.ro, costs, utilities });
};
const results = fx.cases.map(c => [c, runCase(c)]);

test('fixture: 30 models, three cycle lengths', () => {
  assert.equal(fx.cases.length, 30);
  assert.equal(new Set(fx.cases.map(c => c.cycleLength)).size, 3);
});

test('state occupancy equals the exact tunnel-state cohort', () => {
  for (const [c, r] of results) {
    c.rows.forEach((k, q) => c.trace[q].forEach((v, j) =>
      assert.ok(Math.abs(r.stateTrace[k][j] - v) < 2e-7, `${c.id} cycle ${k} ${c.states[j]}: ${r.stateTrace[k][j]} vs ${v}`)));
  }
});

test('total discounted costs and QALYs', () => {
  for (const [c, r] of results) {
    assert.ok(rel(r.totalCosts, c.totalCosts) < 2e-7, `${c.id} costs ${r.totalCosts} vs ${c.totalCosts}`);
    assert.ok(rel(r.totalQALYs, c.totalQALYs) < 2e-7, `${c.id} QALYs ${r.totalQALYs} vs ${c.totalQALYs}`);
  }
});

test('one Weibull exit: P(leave in cycle t) = 1 - S(t+1)/S(t), in time units', () => {
  const eng = new H.SemiMarkovEngine();
  const spec = { type: 'weibull', shape: 1.6, scale: 8 };
  for (const L of [1, 0.25]) for (const t of [0, 1, 5, 20]) {
    const p = eng._cycleProbabilities([{ toIdx: 1, spec }], t, L);
    const S = u => Math.exp(-Math.pow(u / 8, 1.6));
    assert.ok(Math.abs(p.total - (1 - S((t + 1) * L) / S(t * L))) < 1e-14, `L=${L} t=${t}`);
    assert.ok(Math.abs(p.probs[0].prob - p.total) < 1e-15);
  }
});

test('hazards use exact upper tails (log-normal far in the tail)', () => {
  const eng = new H.SemiMarkovEngine();
  // R: dlnorm(400, 2, 0.6) / plnorm(400, 2, 0.6, lower.tail = FALSE) = 0.0283192898278397
  const hz = eng.sojournHazard({ type: 'lognormal', meanlog: 2, sdlog: 0.6 }, 400);
  assert.ok(Math.abs(hz - 0.0283192898278397) < 1e-9, String(hz));
});
