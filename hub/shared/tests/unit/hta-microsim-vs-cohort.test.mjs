// The microsimulation is the patient-level version of the cohort model (engine/markov.js, itself checked against R:
// heemod/hesim fixtures), so on a model without patient memory its means must converge on the cohort totals.
// Before the fix the trapezoidal rule covered N-1 cycles instead of N, a 0.5/0.5 start gave 0.75/0.25, a
// "complement" transition and cycle/time/age were read as 0, and absorbing states with a payoff stopped counting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';
const { MarkovEngine, MicrosimulationEngine } =
  loadHTA([...CORE, 'engine/markov.js', 'engine/microsimulation.js'], ['MarkovEngine', 'MicrosimulationEngine']);

const cohort = (project, overrides) => new MarkovEngine().run(project, overrides);
const micro = (project, overrides, patients = 20000, seed = 7) =>
  new MicrosimulationEngine({ patients, seed, recordSummary: false, progressInterval: 1e9 }).run(project, overrides);
function agrees(sim, ref, n, z = 4) {
  const near = (a, b, sd, what) => assert.ok(Math.abs(a - b) <= z * sd / Math.sqrt(n) + 1e-9 * Math.abs(b) + 1e-12,
    `${what}: microsimulation ${a}, cohort ${b}, standard error ${sd / Math.sqrt(n)}`);
  near(sim.summary.mean_costs, ref.total_costs, sim.summary.sd_costs, 'costs');
  near(sim.summary.mean_qalys, ref.total_qalys, sim.summary.sd_qalys, 'QALYs');
}
const threeState = (method, extra = {}) => ({
  settings: { time_horizon: 10, cycle_length: 1, discount_rate_costs: 0.035, discount_rate_qalys: 0.035, half_cycle_correction: method, starting_age: 60 },
  parameters: { p_ill: { value: 0.2 }, p_die: { value: 0.1 }, c_well: { value: 1000 }, c_ill: { value: 5000 } },
  states: {
    well: { label: 'Well', initial_probability: 1, cost: 'c_well', utility: 0.9 },
    ill: { label: 'Ill', initial_probability: 0, cost: 'c_ill', utility: 0.5 },
    dead: { label: 'Dead', type: 'absorbing', initial_probability: 0, cost: 0, utility: 0 }
  },
  transitions: {
    a: { from: 'well', to: 'ill', probability: 'p_ill' }, b: { from: 'well', to: 'dead', probability: 0.02 },
    c: { from: 'ill', to: 'dead', probability: 'p_die' }
  },
  ...extra
});

test('a patient who never moves is followed for exactly N cycles under every correction method (closed form)', async () => {
  for (const method of ['trapezoidal', 'start', 'end', 'none']) {
    const project = {
      settings: { time_horizon: 5, cycle_length: 1, discount_rate_costs: 0, discount_rate_qalys: 0.05, half_cycle_correction: method },
      parameters: {}, transitions: {}, states: { alive: { label: 'Alive', initial_probability: 1, cost: 100, utility: 0.8 } }
    };
    const s = (await micro(project, {}, 10)).summary;
    assert.ok(Math.abs(s.mean_costs - 500) < 1e-9, `${method}: 5 cycles at 100 cost ${s.mean_costs}`);
    const w = t => method === 'trapezoidal' ? (t === 0 || t === 5 ? 0.5 : 1) : method === 'end' ? +(t > 0) : +(t < 5);
    let q = 0; for (let t = 0; t <= 5; t++) q += 0.8 * w(t) / 1.05 ** t;
    assert.ok(Math.abs(s.mean_qalys - q) < 1e-12, `${method}: QALYs ${s.mean_qalys}, expected ${q}`);
    assert.ok(Math.abs(s.mean_lys - q / 0.8) < 1e-12);
  }
});

test('three-state model: means agree with the cohort model for every correction method', async () => {
  for (const method of ['trapezoidal', 'start', 'end', 'none']) {
    const project = threeState(method), sim = await micro(project, {});
    const ref = cohort(project, {});
    agrees(sim, ref, 20000);
    assert.ok(Math.abs(sim.summary.mean_lys - ref.life_years) < 0.06, `life years ${sim.summary.mean_lys} vs ${ref.life_years}`);
  }
});

test('a 0.5 / 0.3 / 0.2 start is sampled as 0.5 / 0.3 / 0.2', async () => {
  const project = threeState('none');
  project.states.well.initial_probability = 0.5; project.states.ill.initial_probability = 0.3; project.states.dead.initial_probability = 0.2;
  const engine = new MicrosimulationEngine({ seed: 3 }), count = { well: 0, ill: 0, dead: 0 };
  for (let i = 0; i < 20000; i++) count[engine.createPatient(i, project, {}).currentState]++;
  assert.ok(Math.abs(count.well / 20000 - 0.5) < 0.015 && Math.abs(count.ill / 20000 - 0.3) < 0.015 && Math.abs(count.dead / 20000 - 0.2) < 0.015, JSON.stringify(count));
  agrees(await micro(project, {}), cohort(project, {}), 20000);
});

test('complement transitions, cycle/time/age and expression-valued parameters and overrides are read', async () => {
  const project = threeState('trapezoidal');
  project.settings.cycle_length = 0.5;
  project.parameters.p_ill.value = '0.1 + 0.02 * cycle';
  project.parameters.c_late = { value: 'c_well * 2' };
  project.states.well.cost = 'if(time >= 3, c_late, c_well)';
  project.transitions.b.probability = 'min(1, 0.0005 * (age - 30))';
  project.transitions.stay = { from: 'well', to: 'well', probability: 'complement' };
  project.transitions.c = { from: 'ill', to: 'ill', probability: 0.7 };
  project.transitions.d = { from: 'ill', to: 'dead', probability: 'C' };
  const overrides = { p_ill: 'p_ill * 0.5', c_ill: 'c_well * 7' };
  // self-reference needs a numeric base, as in the cohort model
  project.parameters.p_ill.value = 0.24;
  const sim = await micro(project, overrides), ref = cohort(project, overrides);
  assert.equal(sim.warnings.length, 0, sim.warnings.join());
  agrees(sim, ref, 20000);
  project.parameters.p_ill.value = '0.1 + 0.02 * cycle';
  agrees(await micro(project, {}), cohort(project, {}), 20000);
});

test('an absorbing state with a cost and a utility keeps counting (cured patients)', async () => {
  const project = threeState('trapezoidal');
  project.states.cured = { label: 'Cured', type: 'absorbing', initial_probability: 0, cost: 50, utility: 0.95 };
  project.transitions.e = { from: 'ill', to: 'cured', probability: 0.3 };
  const sim = await micro(project, {}), ref = cohort(project, {});
  agrees(sim, ref, 20000);
  assert.ok(Math.abs(sim.summary.mean_lys - ref.life_years) < 0.06);
});

test('patient age advances once per cycle and time in a state is credited to that state', async () => {
  const engine = new MicrosimulationEngine({ patients: 1, seed: 5 }), ages = [];
  const project = threeState('none');
  project.transitions = { a: { from: 'well', to: 'ill', probability: '_time_in_state >= 3' } };
  engine.random = () => 0.5;
  const real = engine.accruePayoff?.bind(engine);
  if (real) engine.accruePayoff = (p, proj, values, cycle, ...r) => { ages.push(engine.evaluateExpression('_age', values, p, cycle)); return real(p, proj, values, cycle, ...r); };
  const patient = engine.simulatePatient(0, project, { c_well: 1000, c_ill: 5000 });
  for (let i = 1; i < ages.length; i++) assert.ok(Math.abs(ages[i] - ages[i - 1] - 1) < 1e-12, `age moved from ${ages[i - 1]} to ${ages[i]}`);
  assert.equal(ages.length, 11);
  assert.equal(patient.trackers.timeInStates.well, 4);
  assert.equal(patient.trackers.timeInStates.ill, 6);
});

test('an expression that cannot be read is counted as 0 with a warning, not silently', async () => {
  const project = threeState('none');
  project.states.ill.cost = 'c_typo * 2';
  const sim = await micro(project, {}, 200);
  assert.ok(sim.warnings.some(w => w.includes('c_typo')), JSON.stringify(sim.warnings));
});
