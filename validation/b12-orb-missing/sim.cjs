// Head-to-head: naive pooling, metasens::orbbound (same formula, checked against R in the unit tests) and the
// selection likelihood that knows the size of each unreported study. Settings, seed and measures fixed before running.
// node validation/b12-orb-missing/sim.cjs
"use strict";
const fs = require("fs"), path = require("path"), S = require("../../shared/orb-selection.js");
const REPS = 500, SEED = 20261223;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const U = rng(SEED), Z = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
const KEEP = { smooth: p => Math.exp(-4 * Math.pow(p, 1.5)), strict: p => (p <= 0.05 ? 1 : 0), random: () => 0.6 };
const METHODS = ["naive", "bound", "strict", "strictMeanSize", "mild"];
const cells = [];
for (const mech of ["smooth", "strict", "random"]) for (const K of [10, 20]) for (const tau of [0, 0.2]) for (const mu of [0, 0.3]) {
  const acc = {}; METHODS.forEach(m => (acc[m] = { err: 0, abs: 0, cov: 0, falsePos: 0, width: 0 })); let redraws = 0, miss = 0;
  for (let r = 0; r < REPS; r++) {
    let y, s, n, un;
    for (;;) {
      y = []; s = []; n = []; un = [];
      for (let i = 0; i < K; i++) {
        const ni = Math.round(Math.exp(Math.log(40) + U() * Math.log(10))), si = Math.sqrt(4 / ni), yi = mu + tau * Z() + si * Z();
        if (U() < KEEP[mech](Math.exp(S.logPhi(-yi / si)))) { y.push(yi); s.push(si); n.push(ni); } else un.push(ni);
      }
      if (y.length >= 2 && un.length >= 1) break; redraws++;
    }
    miss += un.length / K;
    const su = S.imputeSE(s, n, un), mean = un.reduce((a, b) => a + b, 0) / un.length, sm = S.imputeSE(s, n, un.map(() => mean));
    const res = { naive: S.fit({ y, s, su: [], selection: "strict" }), bound: S.bound({ y, s, kSuspect: un.length }),
      strict: S.fit({ y, s, su, selection: "strict" }), strictMeanSize: S.fit({ y, s, su: sm, selection: "strict" }), mild: S.fit({ y, s, su, selection: "mild" }) };
    for (const m of METHODS) { const f = res[m], a = acc[m]; a.err += f.mu - mu; a.abs += Math.abs(f.mu - mu); a.width += f.hi - f.lo;
      if (f.lo <= mu && mu <= f.hi) a.cov++; if (f.lo > 0) a.falsePos++; }
  }
  const row = { mech, K, tau, mu, missing: +(miss / REPS).toFixed(3), redraws };
  for (const m of METHODS) { const a = acc[m]; row[m] = { bias: a.err / REPS, mae: a.abs / REPS, coverage: a.cov / REPS, positive: a.falsePos / REPS, width: a.width / REPS }; }
  cells.push(row); console.error(mech, K, tau, mu);
}
const summary = {};
for (const mech of ["smooth", "strict", "random"]) { const c = cells.filter(x => x.mech === mech); summary[mech] = {};
  for (const m of METHODS) { const av = k => c.reduce((s, x) => s + x[m][k], 0) / c.length, nul = c.filter(x => x.mu === 0);
    summary[mech][m] = { bias: +av("bias").toFixed(3), mae: +av("mae").toFixed(3), coverage: +av("coverage").toFixed(3), minCoverage: Math.min(...c.map(x => x[m].coverage)),
      falsePositiveAtNull: +(nul.reduce((s, x) => s + x[m].positive, 0) / nul.length).toFixed(3), width: +av("width").toFixed(3) }; } }
fs.writeFileSync(path.join(__dirname, "sim.json"), JSON.stringify({ seed: SEED, reps: REPS, mcseCoveragePerCell: +Math.sqrt(0.95 * 0.05 / REPS).toFixed(4), summary, cells }, null, 1) + "\n");
for (const k in summary) { console.log(k); console.table(summary[k]); }
