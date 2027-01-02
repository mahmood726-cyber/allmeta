// HTA Pro discrete event simulation: a Gompertz clock with a negative shape (a hazard that falls with time,
// h(t) = b * exp(a t), a < 0). Its survival curve levels off at exp(b / a), so some patients never have the event.
// The sampler took log1p of a number below -1 for those patients and returned NaN, and one NaN time made every
// mean of the run NaN (meanLY and meanCost came back null).
// Reference: mean time alive up to the horizon is the integral of S(t) = exp(-(b/a) * (exp(a t) - 1)) from 0 to T,
// here by the midpoint rule on 200,000 steps (R: integrate(function(t) exp(-(b/a)*expm1(a*t)), 0, 30) gives the same).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';

const { DiscreteEventSimulationEngine } = loadHTA([...CORE, 'engine/des.js'], ['DiscreteEventSimulationEngine']);

const model = (a, b) => ({
  initialState: 'alive',
  states: {
    alive: { costPerTime: 1000, utilityPerTime: 0.8, scheduledEvents: [{ event: 'die', distribution: 'gompertz', parameters: { a, b } }] },
    dead: { terminal: true, costPerTime: 0, utilityPerTime: 0 }
  },
  events: { die: { cost: 0 } },
  transitions: [{ trigger: 'die', from: 'alive', to: 'dead' }]
});
const exactMeanLY = (a, b, T) => {
  const M = 200000; let s = 0;
  for (let i = 0; i < M; i++) { const t = (i + 0.5) * T / M; s += (Math.abs(a) < 1e-12 ? Math.exp(-b * t) : Math.exp(-(b / a) * Math.expm1(a * t))) * T / M; }
  return s;
};
const run = async (a, b, T, N) => {
  const eng = new DiscreteEventSimulationEngine({ patients: N, seed: 11, maxTime: T, recordHistory: false });
  return (await eng.run(model(a, b), null, { discountRate: 0, discountRateQalys: 0 })).summary;
};

test('DES Gompertz clock with a falling hazard gives finite results that match the exact mean', async () => {
  const N = 40000, T = 30;
  for (const [a, b] of [[-0.3, 0.25], [-0.8, 0.3], [-0.1, 0.05]]) {
    const s = await run(a, b, T, N);
    const exact = exactMeanLY(a, b, T);
    assert.ok(Number.isFinite(s.meanLY), `a=${a}, b=${b}: mean life years is ${s.meanLY}`);
    assert.ok(Number.isFinite(s.meanCost), `a=${a}, b=${b}: mean cost is ${s.meanCost}`);
    // time alive is bounded by T, so its SD is below T/2: 5 standard errors is at most 5 * 15 / sqrt(N)
    assert.ok(Math.abs(s.meanLY - exact) < 5 * (T / 2) / Math.sqrt(N), `a=${a}, b=${b}: page ${s.meanLY}, exact ${exact}`);
    assert.ok(Math.abs(s.meanCost - 1000 * exact) < 1000 * 5 * (T / 2) / Math.sqrt(N), `a=${a}, b=${b}: cost ${s.meanCost}, exact ${1000 * exact}`);
  }
});

test('DES Gompertz clock: a rising hazard is unchanged and a shape of 0 is the exponential', async () => {
  const N = 40000, T = 30;
  for (const [a, b] of [[0.08, 0.02], [0, 0.1]]) {
    const s = await run(a, b, T, N);
    const exact = exactMeanLY(a, b, T);
    assert.ok(Number.isFinite(s.meanLY) && Math.abs(s.meanLY - exact) < 5 * (T / 2) / Math.sqrt(N), `a=${a}, b=${b}: page ${s.meanLY}, exact ${exact}`);
  }
});
