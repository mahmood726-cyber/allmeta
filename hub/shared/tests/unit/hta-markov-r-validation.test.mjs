// HTA Pro Markov cohort engine against the independent R reference in hta-markov-r-validation.R
// (fixture: hta-markov-r-validation.json, regenerate with Rscript).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const { MarkovEngine } = loadHTA([...CORE, 'engine/markov.js'], ['MarkovEngine']);
const fx = readFixture('hta-markov-r-validation.json');
const TOL = 1e-10;
const close = (a, b, what) => { const d = Math.abs(a - b) <= 1e-12 ? 0 : relDiff(a, b); assert.ok(d <= TOL, `${what}: page ${a} R ${b} rel ${d}`); return d; };

function projectA(c) {
  const ids = Array.from({ length: c.k }, (_, i) => 's' + i);
  const states = {}, transitions = {};
  ids.forEach((id, i) => { states[id] = { label: 'State ' + i, type: 'transient', initial_probability: c.init[i], cost: c.cost[i], utility: c.util[i], life_year_weight: 1 }; });
  ids.forEach((a, i) => ids.forEach((b, j) => { if (c.P[i][j] !== 0) transitions[`${a}_${b}`] = { from: a, to: b, probability: c.P[i][j] }; }));
  return { version: '0.1', metadata: { id: c.id }, model: { type: 'markov_cohort' },
    settings: { time_horizon: c.cycles * c.cycle_length, cycle_length: c.cycle_length, discount_rate_costs: c.drc, discount_rate_qalys: c.drq, half_cycle_correction: c.hcc },
    parameters: {}, states, transitions };
}
function projectB(c) {
  return { version: '0.1', metadata: { id: c.id }, model: { type: 'markov_cohort' },
    settings: { time_horizon: c.cycles * c.cycle_length, cycle_length: c.cycle_length, discount_rate_costs: c.drc, discount_rate_qalys: c.drq, half_cycle_correction: c.hcc, starting_age: c.a0 },
    parameters: { p_prog: { value: c.p_prog }, p_dh: { value: c.p_dh }, p_dd: { value: c.p_dd }, f: { value: c.f }, rr: { value: 1 }, a0: { value: c.a0 },
      c_h: { value: c.c_h }, c_d: { value: c.c_d }, c_trt: { value: 0 }, u_h: { value: c.u_h }, u_d: { value: c.u_d } },
    states: { healthy: { label: 'Healthy', initial_probability: 1, cost: 'c_h + c_trt', utility: 'u_h' },
      diseased: { label: 'Diseased', initial_probability: 0, cost: 'c_d', utility: 'u_d' },
      dead: { label: 'Dead', type: 'absorbing', initial_probability: 0, cost: 0, utility: 0 } },
    transitions: {
      hh: { from: 'healthy', to: 'healthy', probability: 'complement' },
      hd: { from: 'healthy', to: 'diseased', probability: 'p_prog * rr' },
      hx: { from: 'healthy', to: 'dead', probability: 'p_dh * (1 + f * (age - a0))' },
      dd: { from: 'diseased', to: 'diseased', probability: 'complement' },
      dx: { from: 'diseased', to: 'dead', probability: 'p_dd * (1 + f * (age - a0))' },
      xx: { from: 'dead', to: 'dead', probability: 1 } } };
}

test('fixture holds 240 time-homogeneous and 120 age-dependent models', () => {
  assert.equal(fx.cases.filter(c => c.type === 'A').length, 240);
  assert.equal(fx.cases.filter(c => c.type === 'B').length, 120);
});

test('time-homogeneous cohort models: totals and final distribution equal R', () => {
  let max = 0;
  for (const c of fx.cases.filter(c => c.type === 'A')) {
    const engine = new MarkovEngine();
    const r = engine.run(projectA(c));
    assert.equal(r.warnings.length, 0, c.id + ' ' + JSON.stringify(r.warnings));
    max = Math.max(max, close(r.total_costs, c.total_costs, c.id + ' costs'), close(r.total_qalys, c.total_qalys, c.id + ' qalys'), close(r.life_years, c.life_years, c.id + ' LY'));
    Object.values(r.final_distribution).forEach((v, i) => assert.ok(Math.abs(v - c.final[i]) <= 1e-12, `${c.id} final[${i}] ${v} vs ${c.final[i]}`));
  }
  console.log('markov A max rel diff', max);
});

test('age-dependent two-strategy models: totals, increments and ICER equal R', () => {
  let max = 0;
  for (const c of fx.cases.filter(c => c.type === 'B')) {
    const engine = new MarkovEngine();
    const r = engine.runIncremental(projectB(c), { rr: c.rr, c_trt: c.c_trt }, {});
    ['total_costs', 'total_qalys', 'life_years'].forEach((k, i) => {
      max = Math.max(max, close(r.comparator[k], c.comp[i], `${c.id} comparator ${k}`), close(r.intervention[k], c.int[i], `${c.id} intervention ${k}`));
    });
    // increments are differences of near-equal totals: compare on the scale of the totals
    assert.ok(Math.abs(r.incremental.costs - c.inc_costs) <= 1e-10 * Math.max(Math.abs(c.int[0]), 1), c.id + ' inc costs');
    assert.ok(Math.abs(r.incremental.qalys - c.inc_qalys) <= 1e-10 * Math.max(Math.abs(c.int[1]), 1), c.id + ' inc qalys');
    if (typeof r.incremental.icer === 'number') {
      const d = relDiff(r.incremental.icer, c.icer);
      assert.ok(d <= 1e-6, `${c.id} ICER ${r.incremental.icer} vs ${c.icer}`);
    } else {
      // Dominant / Dominated: R ratio is negative
      assert.ok(c.icer < 0, `${c.id} ICER label ${r.incremental.icer} but R ratio ${c.icer}`);
    }
  }
  console.log('markov B max rel diff', max);
});
