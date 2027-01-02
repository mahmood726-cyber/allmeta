// Drives the HTA page engines over the grids in prereg.json. Usage: node run-page.cjs <out.json>
const fs = require('node:fs'), path = require('node:path');
const P = JSON.parse(fs.readFileSync(path.join(__dirname, 'prereg.json'), 'utf8'));
const { harness, project } = require('../../tests/lane-harness.cjs');
const { MarkovEngine, PSAEngine, EVPICalculator } = harness();
function mulberry32(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const norm = r => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const out = { dampack: [], bcea: [], heemod: [] };

// ---- dampack: cost-effectiveness frontier
{ const r = mulberry32(P.dampack.seed);
  for (let i = 1; i <= P.dampack.cases; i++) {
    const n = 3 + Math.floor(r() * 6), rows = [];
    for (let s = 0; s < n; s++) {
      let eff = 1 + 5 * r(); if (i > 150) eff = Math.round(eff * 10) / 10;
      rows.push({ strategy: 'S' + (s + 1), cost: Math.round(1000 * 10 * r() * 100) / 100, effect: eff });
    }
    const c = { id: 'dampack-' + i, input: rows };
    try { c.page = JSON.parse(JSON.stringify(MarkovEngine.calculateIcers(rows))); } catch (e) { c.error = String(e.message); }
    out.dampack.push(c);
  } }

// ---- BCEA: CEAC / EIB / EVPI / ICER from PSA draws
{ const r = mulberry32(P.bcea.seed), psa = new PSAEngine(), evpi = new EVPICalculator();
  for (let i = 1; i <= P.bcea.cases; i++) {
    const n = P.bcea.draws_per_case, mA = 1 + r(), mB = mA + (r() - 0.3) * 0.8, cA = 1000 + 2000 * r(), cB = cA + 500 + 4000 * (r() - 0.2);
    const sdE = 0.1 + 0.3 * r(), sdC = 100 + 600 * r(), rho = 0.5 * (r() - 0.5);
    const e = [], c = [];
    for (let k = 0; k < n; k++) { const z1 = norm(r), z2 = norm(r), z3 = norm(r), z4 = norm(r);
      e.push([mA + sdE * z1, mB + sdE * z2]); c.push([cA + sdC * z3, cB + sdC * (rho * z3 + Math.sqrt(1 - rho * rho) * z4)]); }
    const dE = e.map(x => x[1] - x[0]), dC = c.map(x => x[1] - x[0]);
    const cs = { id: 'bcea-' + i, e, c, wtp: P.bcea.wtp_grid, page: { ceac: [], eib: [], evpi: [] } };
    try {
      const info = { wtpMin: 0, wtpMax: 0, wtpStep: 1, thresholds: [] };
      for (const w of P.bcea.wtp_grid) {
        cs.page.ceac.push(psa.computeProbCE(dC, dE, w));
        const x = evpi.calculate({ scatter: { incremental_costs: dC, incremental_qalys: dE } }, w, 1, 1);
        cs.page.eib.push(x.expectedNMB); cs.page.evpi.push(x.evpiPerPatient);
      }
      const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
      cs.page.icer = psa.computeSummary(dC, dE, dC.map((v, k) => v / dE[k]), {}).mean_icer;
    } catch (e) { cs.error = String(e.message); }
    out.bcea.push(cs);
  } }

// ---- heemod: Markov cohort totals
{ const r = mulberry32(P.heemod.seed);
  const methods = Object.keys(P.heemod.half_cycle_methods);
  for (let i = 0; i < P.heemod.models; i++) {
    const cycles = P.heemod.cycles[i % 3], rate = P.heemod.discount_rates[Math.floor(i / 3) % 2], method = methods[Math.floor(i / 6) % 3];
    const row = () => { const a = 0.05 + 0.3 * r(), b = 0.01 + 0.1 * r(); const c = 0.05 + 0.3 * r(); return { well: [1 - a - b, a, b], sick: [0, 1 - c, c] }; };
    const strat = { A: row(), B: row() };
    const cost = { well: Math.round(200 * r()), sick: 500 + Math.round(2000 * r()) }, util = { well: 0.7 + 0.3 * r(), sick: 0.3 + 0.3 * r() };
    const cB = { well: cost.well + Math.round(300 * r()), sick: cost.sick }, uB = { well: util.well + 0.05 * r(), sick: util.sick };
    const m = { id: `heemod-${i + 1}`, cycles, rate, method, strat, cost: { A: cost, B: cB }, util: { A: util, B: uB }, page: {} };
    try {
      for (const s of ['A', 'B']) {
        const p = project({ time_horizon: cycles, cycle_length: 1, discount_rate_costs: rate, discount_rate_qalys: rate, half_cycle_correction: method });
        p.parameters = {}; p.states = {
          well: { label: 'Well', initial_probability: 1, cost: m.cost[s].well, utility: m.util[s].well },
          sick: { label: 'Sick', initial_probability: 0, cost: m.cost[s].sick, utility: m.util[s].sick },
          dead: { label: 'Dead', type: 'absorbing', initial_probability: 0, cost: 0, utility: 0 } };
        const T = strat[s]; p.transitions = {};
        ['well', 'sick'].forEach(f => ['well', 'sick', 'dead'].forEach((t, j) => { p.transitions[f + t] = { from: f, to: t, probability: T[f][j] }; }));
        p.transitions.dd = { from: 'dead', to: 'dead', probability: 1 }; p.strategies = {};
        const res = new MarkovEngine().run(p, {});
        m.page[s] = { cost: res.total_costs, qaly: res.total_qalys };
      }
    } catch (e) { m.error = String(e.message); }
    out.heemod.push(m);
  } }
fs.writeFileSync(process.argv[2], JSON.stringify(out));
console.log('dampack', out.dampack.length, 'bcea', out.bcea.length, 'heemod', out.heemod.length,
  'page errors', ['dampack', 'bcea', 'heemod'].map(k => out[k].filter(x => x.error).length).join('/'));
