// HTA Pro discrete-event simulation (HTA/src/engine/des.js) against exact R reference values
// (hta-des-r-validation.R -> hta-des-r-validation.json).
//
// The reference is not a simulator: it is the exact expectation of what the simulation estimates
// (continuous-time Markov chain integrals by matrix exponential, closed forms for fixed paths, R quantile
// functions). Simulated means must sit within Monte Carlo error of it; fixed paths and inverse CDFs must equal it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const { DiscreteEventSimulationEngine } = loadHTA([...CORE, 'engine/des.js'], ['DiscreteEventSimulationEngine']);
const fx = readFixture('hta-des-r-validation.json');
const N = 20000, Z_LIMIT = 5;

function ctmcModel(c) {
  const states = {}, events = {}, transitions = [];
  for (let i = 0; i < c.n; i++) states['s' + i] = { costPerTime: c.cost[i], utilityPerTime: c.utility[i], terminal: c.terminal[i], scheduledEvents: [] };
  for (let i = 0; i < c.n; i++) for (let j = 0; j < c.n; j++) if (c.rate[i][j] > 0) {
    const name = `s${i}_to_s${j}`;
    events[name] = { cost: c.event_cost[i][j] };
    states['s' + i].scheduledEvents.push({ event: name, distribution: 'exponential', parameters: { rate: c.rate[i][j] } });
    transitions.push({ trigger: name, from: 's' + i, to: 's' + j });
  }
  return { initialState: 's0', states, events, transitions };
}
const meanSe = xs => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1); return [m, Math.sqrt(v / xs.length)]; };

test('exponential-clock models: every reported mean is within Monte Carlo error of the exact Markov-chain value', async () => {
  let worst = 0, comparisons = 0;
  for (const c of fx.ctmc) {
    const eng = new DiscreteEventSimulationEngine({ patients: N, seed: 4000 + comparisons, maxTime: c.T, recordHistory: true });
    const r = await eng.run(ctmcModel(c), null, { discountRate: c.rc, discountRateQalys: c.rq });
    const z = (label, reported, perPatient, exact) => {
      const [m, se] = meanSe(perPatient);
      assert.ok(Math.abs(m - reported) <= 1e-9 * Math.max(1, Math.abs(m)), `${c.id} ${label}: reported ${reported} is not the mean of the patients (${m})`);
      const zz = se > 0 ? Math.abs(m - exact) / se : (Math.abs(m - exact) <= 1e-9 * Math.max(1, Math.abs(exact)) ? 0 : Infinity);
      worst = Math.max(worst, zz); comparisons++;
      assert.ok(zz <= Z_LIMIT, `${c.id} ${label}: simulated ${m} (SE ${se}) vs exact ${exact}, z = ${zz.toFixed(2)}`);
    };
    const P = Array.from(r.patients);
    z('mean life-years', r.summary.meanLY, P.map(p => p.accumulators.lifeYears), c.mean_ly);
    z('mean cost', r.summary.meanCost, P.map(p => p.accumulators.costs), c.mean_cost);
    z('mean QALYs', r.summary.meanQALY, P.map(p => p.accumulators.qalys), c.mean_qaly);
    z('mean discounted cost', r.summary.meanDiscountedCost, P.map(p => p.accumulators.discountedCosts), c.mean_disc_cost);
    z('mean discounted QALYs', r.summary.meanDiscountedQALY, P.map(p => p.accumulators.discountedQalys), c.mean_disc_qaly);
    // state and event tables, per patient from the recorded history
    const per = P.map(p => {
      const time = new Array(c.n).fill(0), entries = new Array(c.n).fill(0), count = {}, tsum = {};
      let last = null, lastT = 0, end = c.T;
      for (const h of Array.from(p.history)) {
        if (h.type === 'state_entry') { const k = +h.state.slice(1); entries[k]++; if (last !== null) time[last] += h.time - lastT; last = k; lastT = h.time; if (c.terminal[k]) end = h.time; }
        else { count[h.type] = (count[h.type] || 0) + 1; tsum[h.type] = (tsum[h.type] || 0) + h.time; }
      }
      time[last] += (c.terminal[last] ? c.T : end) - lastT;         // the exact occupancy of a terminal state runs to the horizon
      return { time, entries, count, tsum };
    });
    for (let i = 0; i < c.n; i++) {
      const st = r.stateStatistics['s' + i];
      if (!c.terminal[i]) z(`time in s${i}`, st.totalTime / N, per.map(q => q.time[i]), c.state_time[i]);
      z(`entries to s${i}`, st.entries / N, per.map(q => q.entries[i]), c.state_entries[i]);
      for (let j = 0; j < c.n; j++) if (c.rate[i][j] > 0) {
        const name = `s${i}_to_s${j}`, ev = r.eventStatistics[name];
        z(`count of ${name}`, ev.count / N, per.map(q => q.count[name] || 0), c.event_count[i][j]);
        z(`time sum of ${name}`, ev.totalTime / N, per.map(q => q.tsum[name] || 0), c.event_time_sum[i][j]);
      }
    }
  }
  console.log(`ctmc: ${fx.ctmc.length} models, ${comparisons} comparisons, worst z ${worst.toFixed(2)}`);
});

test('fixed sojourn times: totals and discounted totals equal the closed form', async () => {
  let max = 0;
  for (const c of fx.fixed) {
    const n = c.duration.length, states = { end: { terminal: true, costPerTime: 0, utilityPerTime: 0 } }, events = {}, transitions = [];
    for (let k = 0; k < n; k++) {
      states['s' + k] = { costPerTime: c.cost[k], utilityPerTime: c.utility[k], scheduledEvents: [{ event: 'e' + k, distribution: 'fixed', parameters: { time: c.duration[k] } }] };
      events['e' + k] = { cost: c.event_cost[k], utilityDecrement: c.utility_decrement[k] };
      transitions.push({ trigger: 'e' + k, from: 's' + k, to: k + 1 < n ? 's' + (k + 1) : 'end' });
    }
    const eng = new DiscreteEventSimulationEngine({ patients: 3, seed: 1, maxTime: c.T });
    const s = (await eng.run({ initialState: 's0', states, events, transitions }, null, { discountRate: c.rc, discountRateQalys: c.rq })).summary;
    for (const [k, got, want] of [['life-years', s.meanLY, c.ly], ['cost', s.meanCost, c.cost_total], ['QALYs', s.meanQALY, c.qaly_total],
      ['discounted cost', s.meanDiscountedCost, c.disc_cost], ['discounted QALYs', s.meanDiscountedQALY, c.disc_qaly]]) {
      const d = relDiff(got, want); max = Math.max(max, d);
      assert.ok(d <= 1e-12, `${c.id} ${k}: page ${got} R ${want}`);
    }
  }
  console.log(`fixed: ${fx.fixed.length} paths, max relative difference ${max.toExponential(1)}`);
});

test('time-to-event draws are the R quantiles at the same probabilities', () => {
  const eng = new DiscreteEventSimulationEngine({ seed: 1 });
  let max = 0;
  for (const g of fx.quantiles) fx.u.forEach((u, i) => {
    eng.rng = { random: () => u };   // the engine reads rng.random() when the generator has one
    const d = relDiff(eng.sampleTimeToEvent(g.dist, g.par, { attributes: {} }), g.q[i]); max = Math.max(max, d);
    // the log-normal goes through a 1e-9 normal-quantile approximation (Acklam); the others are closed forms
    assert.ok(d <= (g.dist === 'lognormal' ? 1e-8 : 1e-12), `${g.dist} ${JSON.stringify(g.par)} u=${u}: ${d}`);
  });
  console.log(`quantiles: ${fx.quantiles.length} distributions x ${fx.u.length} probabilities, max relative difference ${max.toExponential(1)}`);
});

test('gamma draws (rejection sampler) follow pgamma', () => {
  const M = 200000; let worst = 0;
  fx.gamma.forEach((g, gi) => {
    const eng = new DiscreteEventSimulationEngine({ seed: 900 + gi });
    const below = g.cuts.map(() => 0); let sum = 0, sq = 0;
    for (let i = 0; i < M; i++) { const x = eng.sampleTimeToEvent('gamma', { shape: g.shape, scale: g.scale }, { attributes: {} }); sum += x; sq += x * x; g.cuts.forEach((cut, k) => { if (x <= cut) below[k]++; }); }
    g.cuts.forEach((cut, k) => { const z = Math.abs(below[k] / M - g.p[k]) / Math.sqrt(g.p[k] * (1 - g.p[k]) / M); worst = Math.max(worst, z); assert.ok(z <= Z_LIMIT, `shape ${g.shape}: P(X <= ${cut}) ${below[k] / M} vs ${g.p[k]} (z ${z.toFixed(2)})`); });
    const zMean = Math.abs(sum / M - g.mean) / (g.sd / Math.sqrt(M)); worst = Math.max(worst, zMean);
    assert.ok(zMean <= Z_LIMIT, `shape ${g.shape}: mean ${sum / M} vs ${g.mean}`);
  });
  console.log(`gamma: worst z ${worst.toFixed(2)}`);
});

// ---- the page's conversion of a cohort (Markov) model into clocks: AdvancedFeaturesUI.convertToDesModel ----
const { AdvancedFeaturesUI } = loadHTA([...CORE, 'ui/advancedUI.js'], ['AdvancedFeaturesUI']);
const convert = project => AdvancedFeaturesUI.prototype.convertToDesModel.call(
  { evaluateExpression: AdvancedFeaturesUI.prototype.evaluateExpression }, project);

test('cohort model -> clocks: rates equal the R competing-risk conversion and respect the cycle length', () => {
  let max = 0;
  for (const c of fx.conversion) {
    const states = { A: { cost: 100, utility: 0.8, type: 'transient', initial_probability: 1 } }, transitions = {};
    c.p.forEach((p, j) => { states['X' + j] = { cost: 0, utility: 0, type: 'absorbing', initial_probability: 0 }; transitions['t' + j] = { from: 'A', to: 'X' + j, probability: p }; });
    transitions.stay = { from: 'A', to: 'A', probability: 'C' };
    const m = convert({ settings: { cycle_length: c.cycle_length }, parameters: {}, states, transitions });
    assert.equal(m.states.A.scheduledEvents.length, c.p.length);
    c.p.forEach((p, j) => {
      const ev = Array.from(m.states.A.scheduledEvents).find(e => e.event === `A_to_X${j}`);
      const d = relDiff(ev.parameters.rate, c.rate[j]); max = Math.max(max, d);
      assert.ok(d <= 1e-13, `rate ${j}: page ${ev.parameters.rate} R ${c.rate[j]}`);
    });
  }
  console.log(`conversion: ${fx.conversion.length} states, max relative difference ${max.toExponential(1)}`);
});

test('cohort model -> clocks: complements, expressions and refusals', () => {
  const base = { parameters: { p_prog: { value: 0.2 }, c_a: 400, c_b: 600 }, settings: { cycle_length: 1 } };
  const m = convert({ ...base,
    states: { stable: { cost: 'c_a + c_b', utility: 0.8, type: 'transient', initial_probability: 1 }, prog: { cost: 'c_b', utility: 0.5, type: 'transient' }, dead: { cost: 0, utility: 0, type: 'absorbing' } },
    transitions: { a: { from: 'stable', to: 'prog', probability: 'p_prog' }, b: { from: 'stable', to: 'stable', probability: 0.7 }, c: { from: 'stable', to: 'dead', probability: 'C' },
                   d: { from: 'prog', to: 'dead', probability: 0.3 } } });
  assert.equal(m.initialState, 'stable');
  assert.equal(m.states.stable.costPerTime, 1000);                     // expression evaluated (was read as 0)
  assert.equal(m.states.prog.costPerTime, 600);
  assert.equal(m.states.dead.terminal, true);
  const rate = name => Array.from(m.states[name.split('_to_')[0]].scheduledEvents).find(e => e.event === name).parameters.rate;
  // stable: exits 0.2 (prog) and complement 1 - 0.2 - 0.7 = 0.1 (dead): P = 0.3
  assert.ok(Math.abs(rate('stable_to_prog') - (-Math.log(0.7)) * (0.2 / 0.3)) < 1e-14);
  assert.ok(Math.abs(rate('stable_to_dead') - (-Math.log(0.7)) * (0.1 / 0.3)) < 1e-14);   // the complement used to be replaced by 0.1 per cycle on its own clock
  assert.ok(Math.abs(rate('prog_to_dead') - (-Math.log(0.7))) < 1e-14);
  assert.equal(Array.from(m.transitions).length, 3);                   // the self-loop is not an event
  const bad = t => () => convert({ ...base, states: { A: { cost: 0, utility: 1, type: 'transient', initial_probability: 1 }, B: { cost: 0, utility: 0, type: 'absorbing' } }, transitions: t });
  assert.throws(bad({ t: { from: 'A', to: 'B', probability: 'no_such_parameter' } }));              // was silently 0.1
  assert.throws(bad({ t: { from: 'A', to: 'B', probability: 1 } }), /probability 1/);               // was silently never left
  assert.throws(bad({ t: { from: 'A', to: 'B', probability: 0.7 }, u: { from: 'A', to: 'A', probability: 0.6 } }), /above 1/);
});
