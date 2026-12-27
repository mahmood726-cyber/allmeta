'use strict';
/* Compares results/r-fits.csv (metafor, from r-check.R) with this simulation's own fits of the same data sets.   node r-compare.cjs */
const fs = require('node:fs'), path = require('node:path');
const S = require('./sim.cjs'), G = require('../../shared/rare-events-glmm.js');
const L = fs.readFileSync(path.join(__dirname, 'results', 'r-fits.csv'), 'utf8').trim().split(/\r?\n/), TH = S.THETA;
console.log(L[0]);
const T = { 2: 4.302652729696142, 4: 2.7764451051977987, 9: 2.2621571627409915 };
let n = 0, rFail = 0, jsFail = 0, both = 0, sameCover = 0, reml = 0, remlMax = 0, warned = 0; const d = [], far = [];
for (const l of L.slice(2)) {
  const c = l.split(','), si = S.SCEN.findIndex(s => s.id === c[0]), rows = S.dataset(si, Number(c[1])), rOk = c[2] === 'TRUE' && c[3] !== 'NA'; n++;
  const f = G.fitModel('UM.FS', rows); if (!rOk) rFail++; if (!f.ok) jsFail++; if ((c[11] || '').trim()) warned++;
  if (rOk && f.ok) {
    const e = Math.max(Math.abs(f.theta - c[3]), Math.abs(f.se_theta - c[4])), t = T[f.k - 1]; both++; d.push(e); if (e > 0.01) far.push(`${c[0]} ${c[1]}: page ${f.theta.toFixed(3)} (${f.se_theta.toFixed(3)}), R ${(+c[3]).toFixed(3)} (${(+c[4]).toFixed(3)})`);
    if (t) { const a = Math.abs(f.theta - TH) <= t * f.se_theta, b = +c[6] <= TH && TH <= +c[7]; if (a === b) sameCover++; } else both--;
  }
  if (c[8] === 'TRUE') { const h = S.hksj(rows); reml++; remlMax = Math.max(remlMax, Math.abs(h.lo - c[9]), Math.abs(h.hi - c[10])); }
}
d.sort((a, b) => a - b);
console.log(`${n} data sets. rma.glmm UM.FS: no fit in ${rFail}, message or warning in ${warned}; this engine: no fit in ${jsFail}.`);
console.log(`log OR and SE, page engine vs rma.glmm: median difference ${d[Math.floor(d.length / 2)].toExponential(1)}, 95% within ${d[Math.floor(d.length * 0.95)].toExponential(1)}, largest ${d[d.length - 1].toExponential(1)}; above 0.01 in ${far.length}.`);
console.log(`t interval covers the true value in both or in neither: ${sameCover} of ${both} (all studies informative). REML + Hartung-Knapp limits, largest difference from metafor::rma: ${remlMax.toExponential(1)} in ${reml}.`);
far.slice(0, 8).forEach(x => console.log('  ' + x));
