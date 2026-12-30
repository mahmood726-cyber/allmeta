// Compares the nma-dose-response-app engine (page_results.json) with the stored R results:
//   A. dosresmeta (dosresmeta_results.json): agent-restricted fixed-effect log-linear slope lambda_a, page "agent:<a>" runs. Tolerance 1e-6 relative (the repo's parity rule).
//   B. MBNMAdose loglin_page (mbnma_results.json): the same curve lambda_a*log(dose+shift_a) in the whole network, page 'log_linear'
//      network fit vs posterior mean of rate[a]. MBNMAdose is MCMC, so |diff| <= 4 * sd / sqrt(n.eff) (+1e-6 floor).
//   C. MBNMAdose emax rel/rel (same two-parameter-per-agent Emax form): effect vs Placebo at every observed dose, page minus MBNMAdose in units of the posterior sd.
//      Descriptive only: Emax/ED50 are weakly identified on most agents, the page returns an optimiser mode (possibly at a bound), MBNMAdose a posterior mean.
//   D. MBNMAdose native dloglin (log(dose+1)): descriptive only, a different curve from the page's log(dose+shift).
//   node audit/rref-pc2/nma-dose-response-app/compare.cjs   -> compare_results.json, compare_summary.txt
'use strict';
const fs = require('fs'), path = require('path');
const J = f => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
const page = J('page_results.json').runs, mb = J('mbnma_results.json'), dr = J('dosresmeta_results.json');
const find = (ds, model, scope) => page.find(r => r.dataset === ds && r.model === model && r.scope === scope);
const out = { A: [], B: [], C: [], D: [] };
// A
for (const r of dr.results) {
  const p = find(r.dataset, 'log_linear', 'agent:' + r.agent); const row = { dataset: r.dataset, agent: r.agent, nStudies: r.nStudies };
  if (r.error) { row.status = 'dosresmeta error: ' + r.error; out.A.push(row); continue; }
  const f = p && p.fits && p.fits[r.agent]; row.dosresmeta = r.lambda; row.dosresmetaSe = r.se;
  const warn = (p && p.warnings || []).filter(w => /not fitted|No curve/i.test(w));
  if (!f) { row.status = 'page returned no curve'; row.pageWarnings = warn; out.A.push(row); continue; }
  row.page = f.slope; row.shiftPage = f.shift; row.shiftR = r.shift; row.relDiff = Math.abs(f.slope - r.lambda) / Math.max(1, Math.abs(r.lambda));
  row.match = row.relDiff <= 1e-6; row.status = row.match ? 'match' : (warn.length ? 'MISMATCH, page warned: ' + warn.join(' | ') : 'MISMATCH, page gave no warning');
  out.A.push(row);
}
// B C D
for (const [ds, rr] of Object.entries(mb.results)) {
  const net = find(ds, 'log_linear', 'network'), em = find(ds, 'emax', 'network');
  const idx = (run, a) => run.agents.indexOf(a) + 1;   // JAGS index of agent a in MBNMAdose's agent order
  const pr = (run, a) => (run.params || []).find(q => q.name === 'rate[' + idx(run, a) + ']');
  const run = rr.loglin_page;
  if (run && !run.error && net && !net.error) for (const a of run.agents.filter(x => x !== 'Placebo')) {
    const q = pr(run, a), f = net.fits[a]; const row = { dataset: ds, agent: a, maxRhat: run.maxRhat };
    if (!q || !f) { row.status = 'missing ' + (!q ? 'MBNMAdose parameter' : 'page curve'); out.B.push(row); continue; }
    const mcse = q.sd / Math.sqrt(q['n.eff']); const d = f.slope - q.mean;
    Object.assign(row, { page: f.slope, mbnma: q.mean, mbnmaSd: q.sd, neff: q['n.eff'], diff: d, zMcse: d / mcse, inSd: d / q.sd, within: Math.abs(d) <= 4 * mcse + 1e-6, shift: rr.shift[a], shiftPage: f.shift });
    row.status = row.within ? 'within 4 MCSE' : 'outside 4 MCSE'; out.B.push(row);
  } else out.B.push({ dataset: ds, status: 'no run: ' + (run && run.error || 'page error') });
  const cmp = (run, pageRun, target, mapBack) => {
    if (!run || run.error || !pageRun || pageRun.error) { out[target].push({ dataset: ds, status: 'no run: ' + ((run && run.error) || (pageRun && pageRun.error) || 'missing') }); return; }
    for (const a of Object.keys(run.pred || {})) for (const q of run.pred[a]) {
      const dose = mapBack ? q.dose_mbnma - rr.shift[a] + 1 : q.dose_mbnma; const pp = (pageRun.pred[a] || []).find(x => Math.abs(x[0] - dose) < 1e-6 * Math.max(1, dose));
      const f = pageRun.fits[a] || {};
      out[target].push({ dataset: ds, agent: a, dose, page: pp ? pp[1] : null, mbnma: q.mean, mbnmaSd: q.sd, diff: pp && pp[1] != null ? pp[1] - q.mean : null, inSd: pp && pp[1] != null ? (pp[1] - q.mean) / q.sd : null,
        maxRhat: run.maxRhat, minNeff: run.minNeff, pageEmax: f.emax, pageEd50: f.ed50 });
    }
  };
  cmp(rr.emax, em, 'C', false); cmp(rr.loglin_native, net, 'D', false);
}
const A = out.A, Am = A.filter(r => r.match !== undefined);
const sa = { rows: A.length, compared: Am.length, match: Am.filter(r => r.match).length, mismatch: Am.filter(r => !r.match).length, mismatchWithPageWarning: Am.filter(r => !r.match && /page warned/.test(r.status)).length, noCurveOrError: A.length - Am.length, maxRelDiffOfMatches: Math.max(0, ...Am.filter(r => r.match).map(r => r.relDiff)) };
const Bm = out.B.filter(r => r.within !== undefined); const sb = { rows: Bm.length, within: Bm.filter(r => r.within).length, maxAbsDiff: Math.max(0, ...Bm.map(r => Math.abs(r.diff))), maxAbsZ: Math.max(0, ...Bm.map(r => Math.abs(r.zMcse))), maxAbsInSd: Math.max(0, ...Bm.map(r => Math.abs(r.inSd))) };
const summ = rows => { const x = rows.filter(r => r.inSd != null && isFinite(r.inSd)); const a = x.map(r => Math.abs(r.inSd)).sort((p, q) => p - q); return { points: x.length, medianAbsInSd: a.length ? a[a.length >> 1] : null, p90AbsInSd: a.length ? a[Math.floor(a.length * 0.9)] : null, maxAbsInSd: a.length ? a[a.length - 1] : null, within1Sd: x.filter(r => Math.abs(r.inSd) <= 1).length }; };
const conv = r => r.maxRhat < 1.05 && r.minNeff >= 400;
const sc = { all: summ(out.C), mbnmaConverged: summ(out.C.filter(conv)), mbnmaNotConverged: summ(out.C.filter(r => !conv(r))) }, sd = { all: summ(out.D), mbnmaConverged: summ(out.D.filter(conv)) };
sc.byDataset = {}; for (const r of out.C) { const b = (sc.byDataset[r.dataset] ||= { points: 0, maxAbsInSd: 0, mbnmaMaxRhat: r.maxRhat, mbnmaMinNeff: r.minNeff }); b.points++; if (r.inSd != null) b.maxAbsInSd = Math.max(b.maxAbsInSd, Math.abs(r.inSd)); }
const byData = {}; for (const r of Bm) { const b = (byData[r.dataset] ||= { n: 0, within: 0, maxAbs: 0 }); b.n++; b.within += r.within ? 1 : 0; b.maxAbs = Math.max(b.maxAbs, Math.abs(r.diff)); }
const summary = { A_dosresmeta_vs_page_agent_restricted_loglinear: sa, B_mbnma_vs_page_network_loglinear_same_curve: { ...sb, byDataset: byData }, C_emax_page_vs_mbnma_effect_at_observed_doses: sc, D_native_dloglin_vs_page_loglinear_different_curve: sd,
  mbnmaSettings: { versions: mb.versions, n_iter: mb.n_iter, n_chains: mb.n_chains }, dosresmetaVersions: dr.versions };
fs.writeFileSync(path.join(__dirname, 'compare_results.json'), JSON.stringify({ summary, ...out }, null, 1));
const lines = [JSON.stringify(summary, null, 1), '', 'A mismatches:', ...A.filter(r => r.match === false).map(r => `  ${r.dataset}/${r.agent}: page ${r.page} dosresmeta ${r.dosresmeta} -> ${r.status}`),
  '', 'A no curve / error:', ...A.filter(r => r.match === undefined).map(r => `  ${r.dataset}/${r.agent}: ${r.status}`), '', 'B outside 4 MCSE:', ...Bm.filter(r => !r.within).map(r => `  ${r.dataset}/${r.agent}: page ${r.page} mbnma ${r.mbnma} sd ${r.mbnmaSd} z ${r.zMcse.toFixed(1)} Rhat ${r.maxRhat}`)];
fs.writeFileSync(path.join(__dirname, 'compare_summary.txt'), lines.join('\n') + '\n'); console.log(lines.join('\n'));
