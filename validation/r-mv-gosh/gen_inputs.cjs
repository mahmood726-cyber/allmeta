'use strict';
// Synthetic, seeded inputs (no real data). Writes inputs.json.
const fs = require('node:fs'), path = require('node:path');
let s = 20270101; const U = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
const N = () => Math.sqrt(-2 * Math.log(U() + 1e-12)) * Math.cos(2 * Math.PI * U());
const r6 = x => Math.round(x * 1e6) / 1e6;
const out = { threelevel: [], multivariate: [], cr2: [], gosh: [], zcurve: [], betabin: [], conv: [], hrconv: [], orrr: [] };

// three-level: clusters x effects
for (const [nc, per, t3, t2] of [[5, 3, .05, .03], [8, 4, .10, .02], [6, 5, .02, .08], [10, 3, .2, .1], [4, 6, .0, .05]]) {
  const yi = [], vi = [], cluster = []; let mu = .3;
  for (let c = 0; c < nc; c++) { const u3 = Math.sqrt(t3) * N(); for (let j = 0; j < per; j++) { const v = .02 + .08 * U(); yi.push(r6(mu + u3 + Math.sqrt(t2) * N() + Math.sqrt(v) * N())); vi.push(r6(v)); cluster.push('c' + c); } }
  out.threelevel.push({ yi, vi, cluster });
}
// multivariate: 2 or 3 outcomes per study, rho within-study fixed
for (const [k, no, rho] of [[12, 2, .5], [15, 3, .5], [10, 2, .3], [14, 2, .7]]) {
  const yi = [], vi = [], study = [], outcome = [];
  for (let i = 0; i < k; i++) { const u = N() * .15; for (let o = 0; o < no; o++) { const v = .03 + .07 * U(); yi.push(r6(.2 + .15 * o + u + Math.sqrt(.02) * N() + Math.sqrt(v) * N())); vi.push(r6(v)); study.push('s' + i); outcome.push('o' + o); } }
  out.multivariate.push({ yi, vi, study, outcome, rho });
}
// edge cases: an outcome observed in one study only; a study with a very small sampling variance (dominant weight)
for (const mode of ['single', 'dominant']) {
  const yi = [], vi = [], study = [], outcome = [];
  for (let i = 0; i < 10; i++) { const u = N() * .15; for (let o = 0; o < (mode === 'single' ? 3 : 2); o++) { if (mode === 'single' && o === 2 && i !== 0) continue; let v = .03 + .07 * U(); if (mode === 'dominant' && i === 0) v = 1e-6; yi.push(r6(.2 + .15 * o + u + Math.sqrt(.02) * N() + Math.sqrt(v) * N())); vi.push(r6(v)); study.push('s' + i); outcome.push('o' + o); } }
  out.multivariate.push({ yi, vi, study, outcome, rho: .5, edge: mode });
}
// CR2: one-per-cluster weighted (RE) and clustered FE
for (const [k, tau2] of [[6, .05], [9, .1], [15, 0], [25, .2], [12, .02]]) {
  const yi = [], vi = []; for (let i = 0; i < k; i++) { const v = .02 + .1 * U(); yi.push(r6(.25 + Math.sqrt(tau2) * N() + Math.sqrt(v) * N())); vi.push(r6(v)); }
  out.cr2.push({ mode: 'weighted', yi, vi, tau2, cluster: yi.map((_, i) => 'c' + i) });
}
for (const [nc, per] of [[5, 3], [8, 2], [10, 4], [6, 5]]) {
  const yi = [], vi = [], cluster = []; for (let c = 0; c < nc; c++) { const u = .12 * N(); for (let j = 0; j < per; j++) { const v = .02 + .08 * U(); yi.push(r6(.3 + u + Math.sqrt(v) * N())); vi.push(r6(v)); cluster.push('c' + c); } }
  out.cr2.push({ mode: 'cluster', yi, vi, cluster });
}
// GOSH: full enumeration k=6, 9, 12; sampled k=15 (page samples 4096 subsets, seeded)
for (const [k, max] of [[6, 4096], [9, 4096], [12, 4096], [15, 4096]]) {
  const yi = [], vi = []; for (let i = 0; i < k; i++) { const v = .02 + .1 * U(); yi.push(r6(.3 + (i === 2 ? .8 : 0) + .15 * N() + Math.sqrt(v) * N())); vi.push(r6(v)); }
  out.gosh.push({ yi, vi, max });
}
// z-curve: significant and non-significant z, known mean true power scenarios
for (const [k, ncp] of [[60, 2.0], [120, 2.5], [200, 3.0], [80, 1.0]]) {
  const yi = [], sei = []; for (let i = 0; i < k; i++) { const se = .05 + .15 * U(); const delta = Math.abs(ncp + .8 * N()) * se; sei.push(r6(se)); yi.push(r6(delta + se * N())); }
  out.zcurve.push({ yi, sei, ncp });
}
// beta-binomial: k studies 2x2
for (const [k, p1, p2] of [[8, .3, .2], [12, .15, .1], [20, .4, .3]]) {
  const ai = [], bi = [], ci = [], di = [];
  for (let i = 0; i < k; i++) { const n1 = 40 + Math.floor(100 * U()), n2 = 40 + Math.floor(100 * U()); const q1 = Math.min(.95, Math.max(.02, p1 + .08 * N())), q2 = Math.min(.95, Math.max(.02, p2 + .08 * N())); let a = 0, c = 0; for (let j = 0; j < n1; j++) a += U() < q1; for (let j = 0; j < n2; j++) c += U() < q2; ai.push(a); bi.push(n1 - a); ci.push(c); di.push(n2 - c); }
  out.betabin.push({ ai, bi, ci, di });
}
// conversions via escalc
const cells = [[12, 88, 8, 92], [5, 45, 9, 41], [0, 50, 3, 47], [20, 0, 10, 10], [1, 199, 0, 200], [60, 140, 45, 155], [3, 27, 3, 27]];
cells.forEach(c => out.conv.push({ kind: 'binary', cells: c }));
[[5.2, 1.4, 30, 4.6, 1.6, 28], [100, 15, 12, 90, 14, 15], [2.1, .5, 200, 2.0, .6, 180], [10, 3, 8, 9, 2, 7]].forEach(v => out.conv.push({ kind: 'cont', v }));
[[0, 20], [1, 20], [7, 40], [20, 20], [15, 300], [50, 100]].forEach(([x, n]) => out.conv.push({ kind: 'prop', x, n }));
[[.8, .6, 1.07], [1.35, 1.02, 1.79], [.5, .2, 1.25], [2.2, 1.5, 3.2]].forEach(([hr, lo, hi]) => out.hrconv.push({ hr, lo, hi }));
[[.5, .2], [2, .1], [1.3, .35], [.8, .05]].forEach(([or, p0]) => out.orrr.push({ or, p0, rr: or }));
fs.writeFileSync(path.join(__dirname, 'inputs.json'), JSON.stringify(out));
