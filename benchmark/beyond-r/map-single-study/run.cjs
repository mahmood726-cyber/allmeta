// node run.cjs  -> results.json. Coverage of the 95% predictive interval for the NEW study's true effect theta2, given ONE historical study.
// Truth: theta1, theta2 ~ N(mu, tau^2); y1 ~ N(theta1, s1^2); tau fixed at the grid value or drawn from the prior. Rules compared:
//   naive      : N(y1, s1^2) (what pooling the one study as if it were the new study's truth gives; power prior a0 = 1)
//   MAP-single : closed-form mixture with tau ~ HN(prior scale)    (the page's new panel)
// mu has a flat prior, so by symmetry the coverage does not depend on mu; simulated with mu = 0.  Seeded, 40000 draws per cell.
'use strict';
const fs = require('fs'), path = require('path'); const M = require('../../../shared/map-single-study.js');
function mulberry(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry(20261223), nrm = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const R = 40000, s1 = 0.15, taus = [0, 0.05, 0.1, 0.25, 0.5, 1.0], priors = [0.1, 0.25, 0.5], out = [];
const hw = {}; for (const sc of priors) { const o = { y1: 0, s1, tau: { type: 'halfnormal', scale: sc } }; hw[sc] = M.quantile(o, 0.975); }
const z = 1.959963984540054; const naiveHalf = z * s1;
function cell(label, tauDraw) {
  const c = { naive: 0 }; priors.forEach(sc => c['map_hn' + sc] = 0);
  for (let r = 0; r < R; r++) {
    const tau = tauDraw(); const th1 = tau * nrm(), th2 = tau * nrm(), y1 = th1 + s1 * nrm();
    if (Math.abs(th2 - y1) <= naiveHalf) c.naive++; priors.forEach(sc => { if (Math.abs(th2 - y1) <= hw[sc]) c['map_hn' + sc]++; });
  }
  for (const k in c) c[k] /= R; out.push(Object.assign({ truth: label }, c));
}
for (const t of taus) cell('tau = ' + t, () => t);
for (const sc of priors) cell('tau ~ HN(' + sc + ') (prior true)', () => Math.abs(sc * nrm()));
const widths = { naive: 2 * naiveHalf }; priors.forEach(sc => widths['map_hn' + sc] = 2 * hw[sc]);
fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify({ s1, R, seed: 20261223, halfWidths: widths, cells: out }, null, 1));
console.log('widths', JSON.stringify(widths)); for (const o of out) console.log(Object.entries(o).map(([k, v]) => typeof v === 'number' ? k + ' ' + v.toFixed(3) : v).join(' | '));
