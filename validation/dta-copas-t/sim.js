// Simulation of PREREG.md. node sim.js [replicates] > sim-raw.json ; prints one summary object.
'use strict';
const C = require('../../dta-glmm/copas-t.js'), T = C._test, REPS = +process.argv[2] || 150;
let s = 20261226 >>> 0;
const U = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const N = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
const int = (a, b) => a + Math.floor(U() * (b - a + 1)), binom = (n, p) => { let k = 0; for (let i = 0; i < n; i++) if (U() < p) k++; return k; };
const expit = x => 1 / (1 + Math.exp(-x)), logit = p => Math.log(p / (1 - p));
const BETA = 0.15, eb = Math.exp(BETA / 2), LN = { c0: 1, c1: 1 };
const scen = [
  { id: 'A', sens: 0.9, spec: 0.5, st: 0.6, sa: 1.2, sel: LN }, { id: 'B', sens: 0.8, spec: 0.8, st: 0.6, sa: 1.2, sel: LN },
  { id: 'C', sens: 0.9, spec: 0.5, st: 0.6, sa: 1.2, sel: { c0: 0, c1: 1 } }, { id: 'D', sens: 0.9, spec: 0.5, st: 0.6, sa: 1.2, sel: null }];
const mean = a => a.reduce((x, y) => x + y, 0) / a.length, sd = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const out = [];
for (const S of scen) {
  // equation (1): logit sens = (theta + alpha/2) / eb, logit fpr = (theta - alpha/2) eb
  const u = logit(S.sens) * eb, v = logit(1 - S.spec) / eb, theta = (u + v) / 2, alpha = u - v;
  const slope = Math.exp(-BETA), truth = { sens: S.sens, spec: S.spec, sauc: C.sauc(alpha / eb, slope) };
  const draw = () => { const th = theta + S.st * N(), al = alpha + S.sa * N(), n1 = int(10, 30), n0 = int(200, 300), tp = binom(n1, expit((th + al / 2) / eb)), fp = binom(n0, expit((th - al / 2) * eb)); return { tp, fn: n1 - tp, fp, tn: n0 - fp }; };
  let g0 = null;
  if (S.sel) {                       // gamma0 for a marginal selection probability of 0.7, by 40000 simulated studies
    const c = T.weights(S.sel), ts = Array.from({ length: 40000 }, () => { const d = draw(); return T.tStat(d.tp, d.fn, d.fp, d.tn, c); });
    let lo = -30, hi = 30; while (hi - lo > 1e-6) { const m = (lo + hi) / 2; if (mean(ts.map(t => T.fastPhi(m + 1.5 * t))) < 0.7) lo = m; else hi = m; } g0 = lo;
    S.c = c;
  }
  const rec = [], t0 = Date.now(); let fails = 0, k = [], zero = [], noSel = 0;
  for (let r = 0; r < REPS; r++) {
    let D = []; for (let i = 0; i < 25; i++) { const d = draw(); if (!S.sel || U() < T.fastPhi(g0 + 1.5 * T.tStat(d.tp, d.fn, d.fp, d.tn, S.c))) D.push(d); }
    try {
      const f = C.fit(D, { ...LN, ps: [1, 0.7], se: false }), n = C.fitNormal(D, { ...LN, ps: [0.7], se: false });
      const o = { glmm: f.rows[0].summary, normal: n.rows[0].summary, proposal: f.rows[1].summary };
      if (Object.values(o).some(x => x.sauc == null) || !f.rows[1].converged) { fails++; continue; }
      if (f.rows[1].g1 === 0) noSel++;
      rec.push(o); k.push(D.length); zero.push(D.filter(d => !d.tp || !d.fn || !d.fp || !d.tn).length / D.length);
    } catch (e) { fails++; }
  }
  const res = { scenario: S.id, truth, gamma0: g0, used: rec.length, failed: fails, bestFitWithoutSelection: noSel, meanStudies: mean(k), zeroCellShare: mean(zero), seconds: (Date.now() - t0) / 1000, methods: {} };
  for (const m of ['glmm', 'normal', 'proposal']) { res.methods[m] = {}; for (const q of ['sauc', 'sens', 'spec']) { const e = rec.map(o => o[m][q] - truth[q]); res.methods[m][q] = { bias: mean(e), mcse: sd(e) / Math.sqrt(e.length), rmse: Math.sqrt(mean(e.map(x => x * x))) }; } }
  res.paired = {}; for (const m of ['glmm', 'normal']) { const d = rec.map(o => (o.proposal.sauc - truth.sauc) ** 2 - (o[m].sauc - truth.sauc) ** 2); res.paired['proposal minus ' + m] = { diffSquaredError: mean(d), mcse: sd(d) / Math.sqrt(d.length) }; }
  out.push(res); console.error(JSON.stringify(res));
}
console.log(JSON.stringify({ seed: 20261226, replicates: REPS, scenarios: out }, null, 1));
