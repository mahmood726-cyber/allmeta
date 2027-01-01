'use strict';
// Runs the page's own fit on synthetic networks and writes the results next to the inputs (cases.json).
// usage: node run_page.cjs <out.json> [bootstrapIterations]
const fs = require('node:fs'); const path = require('node:path');
const { load } = require('../../nma-dose-response-app/tests/limitations-helper.cjs');
const { network } = require('./gen.cjs');
const emaxT = { A: { emax: 2.0, ed50: 4 }, B: { emax: 1.6, ed50: 9 }, C: { emax: 3.2, ed50: 25 } };
const hillT = { A: { emax: 2.0, ed50: 5, hill: 1.8 }, B: { emax: 1.6, ed50: 12, hill: 2.2 }, C: { emax: 3.2, ed50: 30, hill: 1.5 } };
const logT = { A: { slope: 0.5, shift: 1 }, B: { slope: 0.35, shift: 1 }, C: { slope: 0.3, shift: 1 } };
const quadT = { A: { b1: 0.25, b2: -0.008 }, B: { b1: 0.12, b2: -0.002 }, C: { b1: 0.06, b2: -0.0006 } };
const base = { randomEffects: false, freeBaseline: false, multiArm: false, covariate: false, tau2Method: 'reml', target: 10, reference: 'Placebo' };
const CASES = [
  { name: 'emax_fe', model: 'emax', csv: network(11, 'emax', emaxT, 0.10), ...base },
  { name: 'hill_fe', model: 'hill', csv: network(12, 'hill', hillT, 0.05), ...base },
  { name: 'loglin_fe', model: 'log_linear', csv: network(13, 'loglin', logT, 0.10), ...base },
  { name: 'rcs_fe', model: 'rcs', csv: network(14, 'quad', quadT, 0.08), ...base },
  { name: 'fp_fe', model: 'fp', csv: network(15, 'quad', quadT, 0.08), ...base },
  { name: 'emax_freebaseline', model: 'emax', csv: network(16, 'emax', emaxT, 0.10), ...base, freeBaseline: true },
  { name: 'loglin_freebaseline', model: 'log_linear', csv: network(17, 'loglin', logT, 0.10), ...base, freeBaseline: true },
  { name: 'emax_multiarm_heuristic', model: 'emax', csv: network(18, 'emax', emaxT, 0.10), ...base, multiArm: true },
  { name: 'loglin_covariate', model: 'log_linear', csv: network(19, 'loglin', logT, 0.10, { covariate: 0.6 }), ...base, covariate: true },
  { name: 'emax_re_reml', model: 'emax', csv: network(21, 'emax', emaxT, 0.10, { sdStudy: 0.3 }), ...base, randomEffects: true, tau2Method: 'reml' },
  ...['reml', 'dl', 'pm', 'sj', 'eb'].map(m => ({ name: 'loglin_re_' + m, model: 'log_linear', csv: network(22, 'loglin', logT, 0.10), ...base, randomEffects: true, tau2Method: m })),
  { name: 'rcs_re_dl', model: 'rcs', csv: network(23, 'quad', quadT, 0.08), ...base, randomEffects: true, tau2Method: 'dl' },
  { name: 'exact_fit', model: 'emax', csv: ['study,treatment,dose,effect,se', 'S1,Placebo,0,0.30,0.1', 'S1,A,1,0.70,0.1', 'S2,Placebo,0,-0.20,0.1', 'S2,A,5,0.95,0.1'].join('\n'), ...base },
  { name: 'loglin_single_dosresmeta_equalse', model: 'log_linear', csv: network(52, 'loglin', { A: logT.A }, 0.10, { seConst: true }), ...base, dosresmeta: true },
  { name: 'loglin_single_dosresmeta', model: 'log_linear', csv: network(51, 'loglin', { A: logT.A }, 0.10), ...base, dosresmeta: true },
  // Bayesian comparison networks: min positive dose 2 for every agent so the page's log(1 + dose/(min/2)) equals MBNMAdose's log(dose + 1)
  { name: 'bayes_loglin', model: 'log_linear', csv: network(31, 'loglin', logT, 0.10).replace(/,1,/g, ',2,'), ...base, bayes: 'loglin' },
  { name: 'bayes_emax', model: 'emax', csv: network(32, 'emax', emaxT, 0.05), ...base, bayes: 'emax' },
  { name: 'bayes_hill', model: 'hill', csv: network(33, 'hill', hillT, 0.02), ...base, bayes: 'hill' }
];
const num = v => (typeof v === 'number' ? v : undefined);
async function runCase(c) {
  const p = await load(); const api = p.ctx.__p61; const el = id => p.document.getElementById(id);
  api.state.rawData = api.parseCSV(c.csv);
  el('randomEffectsToggle').checked = c.randomEffects; el('baselineToggle').checked = c.freeBaseline;
  el('multiArmToggle').checked = c.multiArm; el('covariateToggle').checked = c.covariate;
  el('tau2Method').value = c.tau2Method; el('referenceSelect').value = c.reference; el('targetDose').value = String(c.target);
  el('modelSelect').value = c.model;
  api.updateAnalysis();
  const s = api.state; const fits = {};
  for (const t of Object.keys(s.fits)) {
    const f = s.fits[t]; fits[t] = JSON.parse(JSON.stringify(f, (k, v) => (typeof v === 'number' && !isFinite(v) ? String(v) : v)));
  }
  const doses = Array.from(new Set(s.rawData.map(r => r.dose).concat([s.targetDose]))).sort((a, b) => a - b);
  const curves = {};
  for (const t of Object.keys(s.fits)) curves[t] = doses.map(d => api.predictModel(s.fits[t], d) - api.predictModel(s.fits[t], 0));
  const stats = {}; for (const x of s.lastStats) stats[x.treatment] = { target: x.target, auc: x.auc, aicc: String(x.aicc), df: x.df, logLik: String(x.logLik), model: x.model, emax: x.emax, ed50: x.ed50, hill: x.hill };
  return { ...c, page: { fits, doses, curves, stats, rss: s.globalQ, df: s.residualDf, tau2: s.globalTau2, covariateBeta: s.covariateBeta, i2: s.globalI2, warnings: s.validation && s.validation.warnings, range: s.range, rows: s.rawData.length, targetUsed: s.targetDose } };
}
// Rank / SUCRA case: page study-bootstrap
async function runRank(iter, seed) {
  const c = { name: 'rank_emax_bootstrap', model: 'emax', csv: network(41, 'emax', { A: { emax: 1.7, ed50: 5 }, B: { emax: 1.9, ed50: 3 }, C: { emax: 3.6, ed50: 20 } }, 0.40), ...base, target: 10 };
  const p = await load(); const api = p.ctx.__p61; const el = id => p.document.getElementById(id);
  api.state.rawData = api.parseCSV(c.csv);
  el('randomEffectsToggle').checked = false; el('baselineToggle').checked = false; el('multiArmToggle').checked = false; el('covariateToggle').checked = false;
  el('referenceSelect').value = 'Placebo'; el('targetDose').value = '10'; el('modelSelect').value = 'emax';
  api.updateAnalysis();
  el('bootstrapIter').value = String(iter); el('bootstrapSeed').value = String(seed);
  p.ctx.setTimeout = fn => { setImmediate(fn); return 0; }; // the harness stub never fires; the bootstrap yields with setTimeout
  const t0 = Date.now(); await api.runBootstrap(); const b = api.state.bootstrapResult;
  const point = {}; for (const x of api.state.lastStats) point[x.treatment] = x.target;
  return { ...c, bootstrap: { iterations: iter, seed, valid: b.validIterations, validRank: b.validRankIterations, pBest: b.pBest, sucra: b.sucra, seconds: (Date.now() - t0) / 1000, point } };
}
(async () => {
  const out = process.argv[2] || 'cases.json'; const iter = Number(process.argv[3] || 2000);
  const res = []; for (const c of CASES) { try { res.push(await runCase(c)); } catch (e) { res.push({ ...c, error: String(e && e.stack || e) }); } }
  const rank = await runRank(iter, 20270101);
  fs.writeFileSync(out, JSON.stringify({ cases: res, rank }, null, 1));
  console.log('wrote', out, res.length, 'cases; bootstrap', JSON.stringify(rank.bootstrap));
})();
