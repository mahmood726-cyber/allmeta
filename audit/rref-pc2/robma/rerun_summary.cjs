// Re-run check for the cases whose first-run |z| exceeded 4: three further RoBMA runs (seeds 5001.., 6001.., 7001..; 100,000 draws x 4 chains)
// against the page engine. The first-run MCSE of the joint model probabilities is a crude between-chain SD / sqrt(4), so z > 4 there is not by itself a discrepancy.
//   node audit/rref-pc2/robma/rerun_summary.cjs   -> rerun_summary.txt
'use strict';
const fs = require('fs'), path = require('path'); const R = require(path.resolve(__dirname, '..', '..', '..', 'shared', 'robma.js'));
const first = JSON.parse(fs.readFileSync(path.join(__dirname, 'robma_ref.json'), 'utf8')).results; const lines = [];
const cases = {}; for (const s of [5000, 6000, 7000]) for (const r of JSON.parse(fs.readFileSync(path.join(__dirname, `rerun_seed${s}.json`), 'utf8')).results) (cases[r.case] ||= []).push(r);
for (const [name, runs] of Object.entries(cases)) { const f = first.find(c => c.case === name); const arr = v => (Array.isArray(v) ? v : [v]);
  const p = R.analysis(arr(f.yi), arr(f.sei), { muSD: f.muSD, tauSD: f.tauSD, priors: [.25, .25, .25, .25] }).postProb;
  lines.push(name); for (const m of ['H0FE', 'H1FE', 'H0RE', 'H1RE']) { const v = runs.map(r => r.jointProb[m].p);
    lines.push(`  ${m}: page ${p[m].toFixed(5)} | first run ${f.jointProb[m].p.toFixed(5)} | re-runs ${v.map(x => x.toFixed(5)).join(', ')} | page minus mean of re-runs ${(p[m] - v.reduce((a, b) => a + b, 0) / v.length).toExponential(2)}`); } }
fs.writeFileSync(path.join(__dirname, 'rerun_summary.txt'), lines.join('\n') + '\n'); console.log(lines.join('\n'));
