'use strict';
// Builds rbug-pb-d-pcurve-reference.json: exact p-uniform* fits (rbug-pb-d-pcurve-ref.cjs) of data in raw units,
// and exact p-uniform roots for sets of p-values.   node rbug-pb-d-pcurve-reference-build.cjs   (about 1 minute)
const fs = require('node:fs');
const path = require('node:path');
const R = require('./rbug-pb-d-pcurve-ref.cjs');
function lcg(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
function sim(mu, tau, se, k, seed) {
  const u = lcg(seed), rn = () => Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u()), yi = [], vi = [];
  for (let i = 0; i < k; i++) { const s = se * (0.6 + 0.8 * u()); yi.push(mu + tau * rn() + s * rn()); vi.push(s * s); }
  return { yi, vi };
}
const star = {
  base: { yi: [0.12, 0.45, 0.61, 0.05, 0.33, 0.80, -0.10, 0.52, 0.27, 0.95], vi: [0.04, 0.03, 0.05, 0.02, 0.06, 0.09, 0.03, 0.04, 0.02, 0.10] },
  mean5: sim(5, 1, 2.2, 14, 11), mean50: sim(50, 10, 22, 14, 11), mean500: sim(500, 100, 220, 14, 11),
  smd2_5: sim(2.5, 0.3, 0.9, 12, 5), tiny: sim(1e-3, 2e-4, 4e-4, 12, 7), tiny_all_significant: sim(1e-3, 0, 1e-4, 12, 9), mean5_all_significant: sim(5, 0.5, 0.5, 12, 3),
  ties: { yi: [0.5, 0.5, 0.5, 0.2, 0.2, 0.9, 0.9, 0.1], vi: [0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04] },
  z10: { yi: [2, 0.45, 0.61, 0.05, 0.33, 0.10], vi: [0.04, 0.03, 0.05, 0.02, 0.06, 0.09] },
  z40: { yi: [8, 0.45, 0.61, 0.05, 0.33, 0.10], vi: [0.04, 0.03, 0.05, 0.02, 0.06, 0.09] },
  z200: { yi: [40, 0.45, 0.61, 0.05, 0.33, 0.10], vi: [0.04, 0.03, 0.05, 0.02, 0.06, 0.09] },
};
const out = { made: 'rbug-pb-d-pcurve-reference-build.cjs with rbug-pb-d-pcurve-ref.cjs (node ' + process.version + ')', star: [], puniform: [] };
const fin = (x) => (x === Infinity ? 'Inf' : x === -Infinity ? '-Inf' : x);
for (const [name, d] of Object.entries(star)) {
  for (const o of name === 'base' ? [{}, { alpha: 0.10 }, { level: 0.90 }, { side: 'left' }] : [{}]) {
    const f = R.starFit(d.yi, d.vi, o), row = { set: name, yi: d.yi, vi: d.vi, opts: o };
    for (const q of ['est', 'lower', 'upper', 'tau2', 'tau2Lower', 'tau2Upper', 'L0', 'Lhet', 'p0', 'pHet', 'll']) row[q] = fin(f[q]);
    out.star.push(row); console.log(name, JSON.stringify(o), f.est, f.tau2);
  }
}
const zc = R.qnormUpper(0.025), CV = [0.025, 0.2236068, 0.5313293, 0.8801117, 1.2461056, 1.624144, 2.0123298, 2.4083589];
const pus = { typical: [0.001, 0.01, 0.02, 0.03, 0.04, 0.004, 0.012], near05: [0.049, 0.048, 0.0495, 0.047, 0.0499], tiny: [1e-10, 1e-20, 1e-8, 0.001], p1e300: [1e-300, 1e-200, 1e-250],
  hackshaw7: [0.04095, 0.01122, 0.02579, 0.00543, 0.02863, 0.02101, 0.01115], no_root_in_R_bracket: [1e-5, 0.0499, 0.0499, 0.0499], no_lower_limit_in_R_bracket: [0.001, 0.0499, 0.0499, 0.0499] };
for (const [name, p] of Object.entries(pus)) {
  const z = p.map((v) => R.qnormUpper(v / 2)), one = z.map(() => 1), k = z.length;
  out.puniform.push({ set: name, p, est: R.rootStable(z, one, zc, k / 2), ci_lb: R.rootStable(z, one, zc, CV[k - 1]), ci_ub: R.rootStable(z, one, zc, k - CV[k - 1]) });
}
fs.writeFileSync(path.join(__dirname, 'rbug-pb-d-pcurve-reference.json'), JSON.stringify(out, null, 1) + '\n');
console.log('written', out.star.length, out.puniform.length);
