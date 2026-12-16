'use strict';
// Amendment A2.2: coverage of 95% intervals for a new effect in a new cluster (4 clusters x 3 effects).
// Deterministic (seeded); used by beats-r-prediction-coverage.test.cjs. Run directly to print the table.
const B = require('../../shared/bayesian-multilevel-ma.js');
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function wilson(x, n) { const z = 1.959963984540054, p = x / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [c - h, c + h]; }
function simulate(nRep = 400, seed = 20261205) {
  const rnd = mulberry32(seed);
  let spare = null;
  const norm = () => { if (spare !== null) { const s = spare; spare = null; return s; } const u = rnd() || 1e-300, v = rnd(), r = Math.sqrt(-2 * Math.log(u)); spare = r * Math.sin(2 * Math.PI * v); return r * Math.cos(2 * Math.PI * v); };
  const SB = 0.3, SW = 0.2, V = 0.04, hit = { z: 0, t: 0, bayes: 0 }, width = { z: 0, t: 0, bayes: 0 };
  for (let rep = 0; rep < nRep; rep++) {
    const rows = [];
    for (let c = 0; c < 4; c++) { const u = SB * norm(); for (let j = 0; j < 3; j++) rows.push({ cluster: 'c' + c, y: u + SW * norm() + Math.sqrt(V) * norm(), v: V }); }
    const target = SB * norm() + SW * norm();
    const r = B.remlPanel(rows), f = B.fit(rows);
    if (!f.ok) throw new Error('fit refused in simulation: ' + f.reason);
    const iv = { z: [r.piZLo, r.piZHi], t: [r.piLo, r.piHi], bayes: [f.predictive.newCluster.lo, f.predictive.newCluster.hi] };
    for (const k of Object.keys(iv)) { if (target >= iv[k][0] && target <= iv[k][1]) hit[k]++; width[k] += (iv[k][1] - iv[k][0]) / nRep; }
  }
  const out = {};
  for (const k of Object.keys(hit)) out[k] = { coverage: hit[k] / nRep, hits: hit[k], wilson: wilson(hit[k], nRep), meanWidth: width[k] };
  return { nRep, seed, design: '4 clusters x 3 effects, mu=0, sigma_b=0.3, sigma_w=0.2, v=0.04', intervals: out };
}
module.exports = { simulate, wilson };
if (require.main === module) console.log(JSON.stringify(simulate(+process.argv[2] || 400), null, 1));
