// Full simulation of PROTOCOL.md. Usage: node simulate.cjs [reps per cell] > results.json
// orbbound() is the page's port of metasens 1.5-3; sim.R + analyse.cjs check that port and the REML pools against
// metasens and metagen on data sets generated in R.
const path = require('path'), root = path.join(__dirname, '../..');
globalThis.AlmMaCore = require(path.join(root, 'shared/ma-core.js'));
const CC = globalThis.AlmCopasCore = require(path.join(root, 'shared/copas-core.js'));
const O = require(path.join(root, 'copas/copas-orbbound.js'));
const W = require(path.join(root, 'copas/copas-worstcase.js'));
const reps = Number(process.argv[2] || 1000), S = 25;
const SC = { H1: [1.5, 2.5, 0.8, 0.2], H2: [1, 1, 0.2, 2], H3: [1, 0.5, 0.2, 2], H4: [1, 0.3, 0.2, 1],
             P1: [1.5, 2.5, 4], P2: [1, 1, 2], P3: [1, 0.5, 2], P4: [1, 0.3, 1] };
let st = 20261223;                                                    // mulberry32
function U() { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function Z() { return Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U()); }
const keys = ['orbbound', 'anySelect', 'corrected'], cells = [];
const med = (a) => { a.sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null; };
for (const [name, a] of Object.entries(SC)) for (const p of [0.9, 0.7, 0.5, 0.3]) {
  const c = { scenario: name, p, n: 0, skipped: 0, exceed: { orbbound: 0, anySelect: 0, corrected: 0 },
              cover: { orbbound: 0, anySelect: 0, corrected: 0 }, any: [], cor: [], worse: 0 };
  for (let r = 0; r < reps; r++) {
    const s = [], y = [], mu = a[0], t2 = a[1] * a[1];
    for (let i = 0; i < S; i++) { s.push(Math.exp(0.5 * Z())); y.push(mu + Math.sqrt(t2 + s[i] * s[i]) * Z()); }
    const pr = a.length === 4
      ? (g, i) => W.pnorm((g + a[3] / s[i] + a[2] * s[i] * (y[i] - mu) / (t2 + s[i] * s[i])) / Math.sqrt(1 - a[2] * a[2] * s[i] * s[i] / (t2 + s[i] * s[i])))
      : (g, i) => W.pnorm(g + a[2] * y[i] / s[i]);
    let lo = -400, hi = 400;
    for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; let q = 0; for (let i = 0; i < S; i++) q += pr(m, i) / S; if (q < p) lo = m; else hi = m; }
    const keep = y.map((_, i) => U() < pr(hi, i)), yy = y.filter((_, i) => keep[i]), ss = s.filter((_, i) => keep[i]), N = yy.length;
    if (N < 3) { c.skipped++; continue; }
    const pub = O.pools(yy, ss, 'REML'), full = O.pools(y, s, 'REML');
    if (!pub.converged || !full.converged) { c.skipped++; continue; }
    const cj = N === S ? 0 : Math.abs(O.fit(yy, ss, { method_tau: 'REML', settings: { k_suspect: [S - N], left: false } }).maxbias[1]);
    const w = W.bounds(yy, ss, pub.tau2, S - N), B = { orbbound: cj, anySelect: w.anySelect, corrected: w.corrected };
    const bias = Math.abs(pub.TE_random - full.TE_random);
    c.n++;
    for (const k of keys) {
      if (bias > B[k] + 1e-12) c.exceed[k]++;
      if (Math.abs(pub.TE_random - mu) <= B[k] + 1.959963984540054 * pub.seTE_random) c.cover[k]++;
    }
    if (cj) { c.any.push(w.anySelect / cj); c.cor.push(w.corrected / cj); }
  }
  cells.push(c);
}
function summary(list) {
  const n = list.reduce((t, c) => t + c.n, 0), o = { n, skipped: list.reduce((t, c) => t + c.skipped, 0) };
  for (const m of ['exceed', 'cover']) {
    o[m] = {};
    for (const k of keys) { const r = list.reduce((t, c) => t + c[m][k], 0) / n; o[m][k] = +(100 * r).toFixed(2); o[m][k + '_mcse'] = +(100 * Math.sqrt(r * (1 - r) / n)).toFixed(2); }
  }
  o.medianWidth = { anySelect: +med([].concat(...list.map((c) => c.any))).toFixed(2), corrected: +med([].concat(...list.map((c) => c.cor))).toFixed(2) };
  return o;
}
console.log(JSON.stringify({ reps, all: summary(cells), H: summary(cells.filter((c) => c.scenario[0] === 'H')),
  P: summary(cells.filter((c) => c.scenario[0] === 'P')), cells: cells.map((c) => ({ scenario: c.scenario, p: c.p, ...summary([c]) })) }, null, 1));
