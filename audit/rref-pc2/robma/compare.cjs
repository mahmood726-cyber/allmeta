// Compares the robma page engine (shared/robma.js analysis(), run here with equal prior weights 1/4 and the case's muSD / tauSD) with the
// stored RoBMA 5.0.0 BMA() results (robma_ref.json). RoBMA's numbers are MCMC (spike-and-slab, JAGS), so the yardstick is the Monte-Carlo SE
// RoBMA itself reports: |page - RoBMA| <= 4 * MCSE.  Quantities: P(effect), P(heterogeneity) (= inclusion probabilities, the same numbers as
// the inclusion Bayes factors on another scale), model-averaged mu, the four joint model probabilities.
//   node audit/rref-pc2/robma/compare.cjs   -> compare_results.json + compare_summary.txt
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..', '..');
const R = require(path.join(root, 'shared', 'robma.js'));
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'robma_ref.json'), 'utf8'));
const rows = [], checks = [];
const num = v => (typeof v === 'string' ? Number(v) : v);
for (const c of ref.results) {
  const arr = v => (Array.isArray(v) ? v : [v]); c.yi = arr(c.yi); c.sei = arr(c.sei);
  const row = { case: c.case, k: c.yi.length, muSD: c.muSD, tauSD: c.tauSD };
  if (c.error) { row.status = 'RoBMA error: ' + c.error.slice(0, 120); rows.push(row); continue; }
  let r; try { r = R.analysis(c.yi, c.sei, { muSD: c.muSD, tauSD: c.tauSD, priors: [0.25, 0.25, 0.25, 0.25] }); } catch (e) { row.status = 'page error: ' + e.message; rows.push(row); continue; }
  const pp = r.postProb, pEff = pp.H1FE + pp.H1RE, pHet = pp.H0RE + pp.H1RE;
  // convergence flag: only the continuous quantity (model-averaged mu) is judged by Rhat / ESS; an indicator that sits in one state for (almost) every draw has Rhat NA or >1
  // although its inclusion probability is 0 or 1 to MC resolution, so the probabilities get an absolute floor of 5e-4 (40 of 80,000 draws) instead.
  const poor = !(c.muMA.R_hat < 1.05 && c.muMA.ESS > 400);
  const q = [['P(effect)', pEff, c.pEffect.Mean, c.pEffect.MCMC_error], ['P(heterogeneity)', pHet, c.pHetero.Mean, c.pHetero.MCMC_error], ['muMA', num(r.muMA), c.muMA.Mean, c.muMA.MCMC_error]];
  for (const m of ['H0FE', 'H1FE', 'H0RE', 'H1RE']) q.push(['P(' + m + ')', pp[m], c.jointProb[m].p, c.jointProb[m].se]);
  row.status = poor ? 'RoBMA flag: muMA Rhat>=1.05 or ESS<=400' : 'ok';
  row.rhatMax = Math.max(c.pEffect.R_hat, c.pHetero.R_hat, c.muMA.R_hat); row.essMin = Math.min(c.pEffect.ESS, c.pHetero.ESS, c.muMA.ESS);
  row.q = q.map(([name, page, rob, mcse]) => { const d = page - rob, z = mcse > 0 ? d / mcse : (Math.abs(d) < 1e-9 ? 0 : Infinity);
    return { name, page, robma: rob, mcse, diff: d, z, within4: Math.abs(d) <= 4 * mcse + (name === 'muMA' ? 1e-4 * Math.max(1, Math.abs(rob)) : 5e-4) }; });
  row.logBfEffect = { page: r.logBfEffect, robma: Math.log(c.pEffect.Mean / (1 - c.pEffect.Mean)) };   // equal prior weights: inclusion odds = BF
  row.logBfHetero = { page: r.logBfHetero, robma: Math.log(c.pHetero.Mean / (1 - c.pHetero.Mean)) };
  if (!poor) row.q.forEach(x => checks.push({ case: c.case, ...x }));
  rows.push(row);
}
const ok = rows.filter(r => r.status === 'ok'), flagged = rows.filter(r => r.status !== 'ok');
const inside = checks.filter(x => x.within4).length;
const byName = {}; checks.forEach(x => { const b = (byName[x.name] ||= { n: 0, within4: 0, maxAbs: 0, maxZ: 0 }); b.n++; b.within4 += x.within4 ? 1 : 0; b.maxAbs = Math.max(b.maxAbs, Math.abs(x.diff)); if (isFinite(x.z)) b.maxZ = Math.max(b.maxZ, Math.abs(x.z)); });
const worst = checks.filter(x => isFinite(x.z)).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 8).map(x => `${x.case} ${x.name}: page ${x.page.toPrecision(5)} RoBMA ${x.robma.toPrecision(5)} (z=${x.z.toFixed(2)})`);
const summary = [`RoBMA ${ref.versions ? ref.versions.RoBMA : '(final run not finished)'} BMA() vs robma page; sample=${ref.sample} x ${ref.chains} chains`,
  `cases: ${rows.length}; compared: ${ok.length}; flagged/not compared: ${flagged.length}`, `comparisons (7 quantities per compared case): ${checks.length}; within 4 MCSE: ${inside}`,
  ...Object.entries(byName).map(([k, b]) => `  ${k}: ${b.within4}/${b.n} within 4 MCSE; max |diff| ${b.maxAbs.toExponential(2)}; max |z| ${b.maxZ.toFixed(2)}`),
  'largest |z|:', ...worst.map(x => '  ' + x), 'not compared:', ...flagged.map(r => `  ${r.case}: ${r.status}`)].join('\n');
fs.writeFileSync(path.join(__dirname, 'compare_results.json'), JSON.stringify({ versions: ref.versions, sample: ref.sample, chains: ref.chains, rows }, null, 1));
fs.writeFileSync(path.join(__dirname, 'compare_summary.txt'), summary + '\n'); console.log(summary);
