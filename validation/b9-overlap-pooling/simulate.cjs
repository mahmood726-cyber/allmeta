'use strict';
// B9 coverage simulation. Run: node validation/b9-overlap-pooling/simulate.cjs [reps] > results.json
// Seeded (mulberry32); reviews draw studies from a common pool; each review is the inverse-variance pool of its studies.
const OP = require('../../shared/overlap-pooling.js');
const reps = Number(process.argv[2] || 5000), SEED = 20261221, THETA = 0.3;
function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function mkNorm(u) { return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()); }

// design(u) -> {reviews: [[poolIdx...]], P}
const designs = {
  'core-shared f=0 (disjoint)': u => coreDesign(4, 8, 0),
  'core-shared f=0.25': u => coreDesign(4, 8, 0.25),
  'core-shared f=0.5': u => coreDesign(4, 8, 0.5),
  'core-shared f=0.75': u => coreDesign(4, 8, 0.75),
  'core-shared f=1 (identical)': u => coreDesign(4, 8, 1),
  'random pool P=32 (4x8)': u => poolDesign(u, [8, 8, 8, 8], 32),
  'random pool P=16': u => poolDesign(u, [8, 8, 8, 8], 16),
  'random pool P=10': u => poolDesign(u, [8, 8, 8, 8], 10),
  'unequal sizes 4,6,10,16 from pool 20': u => poolDesign(u, [4, 6, 10, 16], 20),
  'many reviews 10x6 from pool 15': u => poolDesign(u, Array(10).fill(6), 15)
};
function coreDesign(R, m, f) { const core = Math.round(f * m); let next = core; const rv = []; for (let r = 0; r < R; r++) { const a = []; for (let k = 0; k < core; k++) a.push(k); for (let k = core; k < m; k++) a.push(next++); rv.push(a); } return { reviews: rv, P: next }; }
function poolDesign(u, sizes, P) { return { reviews: sizes.map(m => { const idx = Array.from({ length: P }, (_, i) => i); for (let i = P - 1; i > 0; i--) { const j = Math.floor(u() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; } return idx.slice(0, m); }), P }; }

const variances = {
  'v~U(0.02,0.2)': u => 0.02 + 0.18 * u(),
  'v log-uniform(0.005,1)': u => Math.exp(Math.log(0.005) + u() * (Math.log(1) - Math.log(0.005)))
};
const rows = [];
for (const tau2 of [0, 0.03]) for (const vname of Object.keys(variances)) {
  if (tau2 > 0 && vname !== 'v~U(0.02,0.2)') continue;
  for (const dname of Object.keys(designs)) {
    if (vname !== 'v~U(0.02,0.2)' && !/core-shared f=(0\.5|1)|random pool P=16|unequal/.test(dname)) continue;
    const u = rng(SEED + dname.length * 7 + Math.round(tau2 * 100)), nz = mkNorm(u);
    const acc = { naive: 0, unique: 0, glsExact: 0, glsApprox: 0 }, wr = { unique: 0, glsExact: 0, glsApprox: 0 }, cov = { c: 0 };
    let ccaSum = 0, naiveSE = 0, valid = 0, errs = 0; const hat = { naive: [], glsApprox: [] };
    for (let it = 0; it < reps; it++) {
      const d = designs[dname](u), effects = {};
      const used = new Set(); d.reviews.forEach(r => r.forEach(i => used.add(i)));
      for (const i of used) { const v = variances[vname](u); effects['s' + i] = { y: THETA + Math.sqrt(tau2) * nz() + Math.sqrt(v) * nz(), se: Math.sqrt(v) }; }
      const reviews = d.reviews.map((r, k) => ({ label: 'R' + k, study_ids: r.map(i => 's' + i) }));
      const a = OP.analyse({ reviews, effects });
      if (!a.ok) { errs++; continue; }
      valid++; ccaSum += a.overlap.cca;
      // review-level analysis uses only (est, se) of the reviews + set overlap
      const b = OP.analyse({ reviews, estimates: a.reviewEst.map(r => ({ est: r.mu, se: r.se })) });
      const hit = r => (r.lo <= THETA && THETA <= r.hi) ? 1 : 0;
      acc.naive += hit(a.naive); acc.unique += hit(a.unique); acc.glsExact += hit(a.glsExact); acc.glsApprox += hit(b.glsApprox);
      wr.unique += a.fpf.unique; wr.glsExact += a.fpf.glsExact; wr.glsApprox += b.fpf.glsApprox;
      naiveSE += a.naive.se;
    }
    const f = x => Math.round(1000 * x / valid) / 10;
    rows.push({ tau2, variance: vname, design: dname, reps: valid, errors: errs, meanCCA_pct: Math.round(1000 * ccaSum / valid) / 10,
      cover_naive: f(acc.naive), cover_unique: f(acc.unique), cover_glsExact: f(acc.glsExact), cover_glsApprox: f(acc.glsApprox),
      meanWidthRatio_unique: Math.round(1000 * wr.unique / valid) / 1000, meanWidthRatio_glsExact: Math.round(1000 * wr.glsExact / valid) / 1000, meanWidthRatio_glsApprox: Math.round(1000 * wr.glsApprox / valid) / 1000 });
  }
}
console.log(JSON.stringify({ seed: SEED, reps, theta: THETA, nominal: 95, mcse_pct: Math.round(1000 * Math.sqrt(.95 * .05 / reps)) / 10, rows }, null, 1));
