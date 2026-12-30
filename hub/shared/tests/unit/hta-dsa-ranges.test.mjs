// HTA Pro one-way sensitivity analysis (tornado). Pins from hta-dsa-ranges-reference.R: an independent cohort
// model of the demo project with qbeta/qgamma/qlnorm ranges (R 4.5.1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const load = () => loadHTA([...CORE, 'engine/markov.js', 'engine/psa.js'], ['DSAEngine'], { AlmTail });
const near = (x, r, tol = 1e-8) => assert.ok(Math.abs(x - r) <= tol * Math.abs(r), `page ${x}, R ${r}`);

const demo = () => ({
  settings: { time_horizon: 40, cycle_length: 1, discount_rate_costs: 0.035, discount_rate_qalys: 0.035, half_cycle_correction: 'trapezoidal', starting_age: 55 },
  parameters: {
    p_progression_drugA: { value: 0.15, distribution: { type: 'beta', alpha: 15, beta: 85 } },
    p_progression_soc: { value: 0.25, distribution: { type: 'beta', alpha: 25, beta: 75 } },
    p_death_stable: { value: 0.02, distribution: { type: 'beta', alpha: 2, beta: 98 } },
    p_death_progressed: { value: 0.15, distribution: { type: 'beta', alpha: 15, beta: 85 } },
    c_drugA: { value: 5000, distribution: { type: 'gamma', mean: 5000, se: 500 } },
    c_soc: { value: 1000, distribution: { type: 'gamma', mean: 1000, se: 100 } },
    c_progressed: { value: 8000, distribution: { type: 'gamma', mean: 8000, se: 800 } },
    u_stable: { value: 0.85, distribution: { type: 'beta', alpha: 85, beta: 15 } },
    u_progressed: { value: 0.6, distribution: { type: 'beta', alpha: 60, beta: 40 } }
  },
  states: {
    stable: { label: 'Stable', type: 'transient', initial_probability: 1, cost: 'c_drugA', utility: 'u_stable' },
    progressed: { label: 'Progressed', type: 'transient', initial_probability: 0, cost: 'c_progressed', utility: 'u_progressed' },
    dead: { label: 'Dead', type: 'absorbing', initial_probability: 0, cost: 0, utility: 0 }
  },
  transitions: {
    ss: { from: 'stable', to: 'stable', probability: '1 - p_progression_drugA - p_death_stable' },
    sp: { from: 'stable', to: 'progressed', probability: 'p_progression_drugA' },
    sd: { from: 'stable', to: 'dead', probability: 'p_death_stable' },
    pp: { from: 'progressed', to: 'progressed', probability: '1 - p_death_progressed' },
    pd: { from: 'progressed', to: 'dead', probability: 'p_death_progressed' },
    dd: { from: 'dead', to: 'dead', probability: 1 }
  },
  strategies: {
    drug_a: { label: 'Drug A', is_comparator: false, parameter_overrides: {} },
    soc: { label: 'SoC', is_comparator: true, parameter_overrides: { c_drugA: 'c_soc', p_progression_drugA: 'p_progression_soc' } }
  }
});

test('the analysis runs for parameters with a distribution, and low/high ICERs equal R', () => {
  const { DSAEngine } = load();
  const r = new DSAEngine().run(demo(), {}, {}, { metric: 'icer', range: 0.2 });
  near(r.baseline, 14320.92066966055);
  const pins = {
    p_progression_drugA: [8328.83985795, 63101.75869903], p_progression_soc: [57061.05176426, 9128.01349108],
    p_death_stable: [13511.6075833, 16367.0316828], p_death_progressed: [14488.9204973, 14248.0630892],
    c_drugA: [10495.7506597, 18534.6295351], c_soc: [14807.6234640, 13784.7813937], c_progressed: [14990.5398563, 13583.2854022],
    u_stable: [16151.1368238, 13095.6717272], u_progressed: [13721.7652498, 14948.1811697]
  };
  assert.equal(r.parameters.length, 9);
  for (const p of r.parameters) { near(p.lowResult, pins[p.parameter][0]); near(p.highResult, pins[p.parameter][1]); }
  assert.deepEqual(Array.from(r.parameters.slice(0, 3), p => p.parameter), ['p_progression_drugA', 'p_progression_soc', 'c_drugA']);
});

test('ranges follow every parameterisation the PSA samples', () => {
  const { DSAEngine } = load();
  const d = new DSAEngine();
  const check = (dist, base, lo, hi) => { const g = d.getDistributionRange(dist, base); near(g.low, lo); near(g.high, hi); };
  check({ type: 'beta', mean: 0.15, se: 0.035 }, 0.15, 0.0881795870785, 0.224654319553);   // was Beta(10, 10), about 0.5
  check({ type: 'gamma', shape: 100, scale: 15 }, 1500, 1220.45986876, 1807.9342163);
  check({ type: 'gamma', shape: 100, rate: 1 / 15 }, 1500, 1220.45986876, 1807.9342163);
  check({ type: 'lognormal', meanlog: 1.2, sdlog: 0.3 }, 3.3, 1.84413587001, 5.97742094816);
  const g = d.getDistributionRange({ type: 'weibull' }, 100, 0.1);   // no known distribution: the range typed on the page
  near(g.low, 90); near(g.high, 110);
});

test('a beta that cannot exist falls back to the typed range (it gave 0 at both ends)', () => {
  const { DSAEngine } = load();
  const d = new DSAEngine();
  for (const dist of [{ type: 'beta', mean: 0.5, se: 0.6 }, { type: 'beta', alpha: 0, beta: 3 }]) {
    const g = d.getDistributionRange(dist, 0.5, 0.1);
    near(g.low, 0.45); near(g.high, 0.55);
  }
});

test('a dominant or dominated end is not reported as an ICER of 0', () => {
  const { DSAEngine } = load();
  const project = demo();
  project.parameters.c_drugA.value = 1500;   // base case: cheaper and better
  const r = new DSAEngine().run(project, {}, {}, { metric: 'icer', range: 0.2 });
  assert.ok(Number.isNaN(r.baseline));
  assert.equal(r.baselineNoIcer, 'dominant');
  const pa = r.parameters.find(p => p.parameter === 'p_progression_drugA');
  assert.ok(Number.isNaN(pa.lowResult));
  assert.equal(pa.lowNoIcer, 'dominant');
  near(pa.highResult, 6070.839814196377);
  assert.equal(r.parameters.at(-1).lowNoIcer, 'dominant');   // unchanged at both ends: last
});

test('an ICER of a less costly, less effective end is marked and not subtracted from an ordinary one', () => {
  const { DSAEngine } = load();
  const project = demo();
  project.parameters.c_drugA.value = 1500;
  project.parameters.c_progressed = { value: 500 };
  project.parameters.p_progression_drugA = { value: 0.2, distribution: { type: 'uniform', min: 0.1, max: 0.4 } };
  const r = new DSAEngine().run(project, {}, {}, { metric: 'icer' });
  const p = r.parameters.find(x => x.parameter === 'p_progression_drugA');
  assert.equal(p.lowSavings, false);
  assert.equal(p.highSavings, true);
  near(p.lowResult, 2681.792901005); near(p.highResult, 85.8943770429);   // the same cohort model in R
  assert.ok(Number.isNaN(p.swing), `swing ${p.swing}`);
  assert.equal(new DSAEngine().run(project, {}, {}, { metric: 'nmb' }).parameters.every(x => Number.isFinite(x.swing) && !x.highSavings), true);
});

test('threshold search treats a dominated strategy as not cost-effective', () => {
  const { DSAEngine } = load();
  const project = demo();
  project.parameters.p_progression_drugA.distribution = { type: 'uniform', min: 0.05, max: 0.6 };   // high end is dominated
  const x = new DSAEngine().findThresholdCrossing(project, 'p_progression_drugA', 20000, { tolerance: 1e-6 });
  assert.ok(x, 'a crossing exists between 0.05 and 0.6');
  near(x.thresholdIcer, 20000, 1e-3);
});
