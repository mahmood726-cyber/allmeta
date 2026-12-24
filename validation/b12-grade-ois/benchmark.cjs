// How well does the GRADE guidance 34 CI-ratio shortcut stand in for the OIS calculation?
// Settings and seed were fixed before the first run. node validation/b12-grade-ois/benchmark.cjs
"use strict";
const fs = require("fs"), path = require("path");
const O = require("../../shared/grade-ois.js");
const DESIGN = { alpha: 0.05, power: 0.8 };

// Part 1 (exact, no simulation): fraction of the OIS a single homogeneous 1:1 trial holds at the
// moment its CI ratio equals the cut-off. Effects are limited to the "over 30%" effects the shortcut is for.
const P0 = [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5], RR = [0.5, 0.6, 0.7, 1.3, 1.5, 2], RRR = [0.2, 0.25, 0.3, 0.5];
const part1 = [];
for (const type of ["RR", "OR"]) for (const rrr of RRR) {
  const f = [];
  for (const p0 of P0) for (const rr of RR) {
    const p1 = p0 * rr; if (p1 > 0.95) continue;
    const ois = O.oisBinary({ p0, rrr, ...DESIGN }).nPerArmExact;
    const seCut = Math.log(O.CUT[type]) / (2 * O.qnorm(0.975));
    const nCut = Math.pow(O.seAt(type, 1, p0, p1) / seCut, 2);
    f.push(nCut / ois);
  }
  f.sort((a, b) => a - b);
  part1.push({ type, rrr, cells: f.length, min: f[0], median: f[Math.floor(f.length / 2)], max: f[f.length - 1], cellsAtOrAboveHalf: f.filter(x => x >= 0.5).length });
}

// Part 2 (simulation): k equal two-arm trials, random-effects RR (DerSimonian-Laird), two interval methods.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const U = rng(20261223), N01 = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
function rbinom(n, p) { let x = 0; if (n * Math.min(p, 1 - p) > 200) return Math.max(0, Math.min(n, Math.round(n * p + Math.sqrt(n * p * (1 - p)) * N01()))); for (let i = 0; i < n; i++) if (U() < p) x++; return x; }
const T975 = { 2: 4.302652729749462, 4: 2.7764451051977987, 9: 2.2621571628540993 }; // qt(.975, k-1)
function pool(y, v) {
  const k = y.length, w = v.map(x => 1 / x), sw = w.reduce((a, b) => a + b), m = y.reduce((s, x, i) => s + w[i] * x, 0) / sw;
  const Q = y.reduce((s, x, i) => s + w[i] * (x - m) ** 2, 0), c = sw - w.reduce((s, x) => s + x * x, 0) / sw;
  const t2 = Math.max(0, (Q - (k - 1)) / c), ws = v.map(x => 1 / (x + t2)), s2 = ws.reduce((a, b) => a + b);
  const mu = y.reduce((s, x, i) => s + ws[i] * x, 0) / s2, q = y.reduce((s, x, i) => s + ws[i] * (x - mu) ** 2, 0) / (k - 1);
  return { wald: 1.959963984540054 * Math.sqrt(1 / s2), hk: T975[k - 1] * Math.sqrt(Math.max(1, q) / s2) };
}
const REPS = 1000, part2 = [];
for (const k of [3, 5, 10]) for (const tau of [0, 0.1, 0.2, 0.3, 0.5]) for (const p0 of [0.05, 0.1, 0.3]) {
  const total = O.oisBinary({ p0, rrr: 0.25, ...DESIGN }).total;
  for (const f of [0.25, 0.5, 1, 1.5, 2]) {
    const n = Math.max(5, Math.round(f * total / (2 * k))); let wald = 0, hk = 0;
    for (let r = 0; r < REPS; r++) {
      const y = [], v = [];
      for (let i = 0; i < k; i++) {
        const pt = Math.min(0.98, p0 * Math.exp(Math.log(0.6) + tau * N01()));
        let a = rbinom(n, pt), c = rbinom(n, p0), m = n; if (a === 0 || c === 0) { a += 0.5; c += 0.5; m = n + 1; }
        y.push(Math.log(a / c)); v.push(1 / a - 1 / m + 1 / c - 1 / m);
      }
      const h = pool(y, v), cut = Math.log(3) / 2; if (h.wald > cut) wald++; if (h.hk > cut) hk++;
    }
    part2.push({ k, tau, p0, f, wald: wald / REPS, hk: hk / REPS });
  }
}
const avg = (rows, key) => rows.reduce((s, r) => s + r[key], 0) / rows.length;
const met = part2.filter(r => r.f >= 1), far = part2.filter(r => r.f < 0.5);
const summary = {
  shortcutFiresAtQuarterOIS: { wald: avg(far, "wald"), hk: avg(far, "hk") },
  shortcutFiresWithOISMet: { wald: avg(met, "wald"), hk: avg(met, "hk"), worstWald: Math.max(...met.map(r => r.wald)), worstHk: Math.max(...met.map(r => r.hk)) },
  shortcutFiresWithOISMetByK: [3, 5, 10].map(k => ({ k, wald: avg(met.filter(r => r.k === k), "wald"), hk: avg(met.filter(r => r.k === k), "hk") })),
  shortcutFiresWithOISMetByTau: [0, 0.1, 0.2, 0.3, 0.5].map(tau => ({ tau, wald: avg(met.filter(r => r.tau === tau), "wald"), hk: avg(met.filter(r => r.tau === tau), "hk") })),
  mcseWorstPerCell: Math.sqrt(0.25 / REPS)
};

// Part 3: exact power actually delivered at the formula OIS.
const part3 = [];
for (const p0 of [0.05, 0.1, 0.2, 0.3, 0.5]) for (const rrr of [0.25, 0.3, 0.5]) {
  const o = O.oisBinary({ p0, rrr, ...DESIGN });
  part3.push({ p0, rrr, nPerArm: o.nPerArm, exactPower: O.exactPower(o.nPerArm, p0, o.p1, 0.05) });
}
fs.writeFileSync(path.join(__dirname, "benchmark.json"), JSON.stringify({ seed: 20261223, reps: REPS, part1, summary, part3, part2 }, null, 1) + "\n");
console.table(part1); console.log(JSON.stringify(summary, null, 1)); console.table(part3);
