"use strict";
// Dumps seeded test datasets + the page's digit counts and p-values for comparison with R (BenfordTests, benford.analysis).
// Usage: node r-compare-dump.cjs <out.json>   then   Rscript r-compare.R <out.json>
const fs = require("fs"), path = require("path");
const X = require("../../shared/benford-extra.js");
const rng = X.mulberry32(20261223), U = () => rng();
const norm = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
const gens = {
  genuine: () => Math.round(Math.pow(10, 1 + 4 * U())),                       // log-uniform, 4 decades, integers
  genuine_dec: () => +Math.pow(10, -1 + 5 * U()).toPrecision(4),               // 3-4 significant digits, decimals
  uniform_digits: () => { const d = 1 + Math.floor(U() * 9), e = 1 + Math.floor(U() * 4); let s = 0; for (let i = 0; i < e; i++) s = s * 10 + Math.floor(U() * 10); return d * Math.pow(10, e) + s; },
  rounded5: () => Math.max(5, 5 * Math.round(Math.round(Math.pow(10, 2 + 3 * U())) / 5)),
  narrow_normal: () => Math.round(100 + 15 * norm()) + 0.5 * 0 + 1000        // narrow range, integer
};
const cases = [];
const sizes = [8, 12, 15, 20, 30, 50, 100, 300, 1000];
for (const g of Object.keys(gens)) for (const n of sizes) for (let rep = 0; rep < 2; rep++) {
  const v = []; for (let i = 0; i < n; i++) v.push(gens[g]());
  const allInt = v.every(Number.isInteger);
  const s = X.screen(v, { B: 1, seed: 1 });
  const rec = { id: g + "_n" + n + "_" + rep, gen: g, n, allInt, values: v, tests: {} };
  s.tests.forEach(t => {
    const o = { n: t.n, counts: t.counts, chi2: t.chi2, pAsym: t.pAsymptotic, probs: t.probs };
    const ex = X.exactP(t.counts, t.probs); o.pExact = ex ? ex.p : null;
    o.mc = t.n >= 5 && !ex ? X.mcP(t.counts, t.probs, { B: 200000, seed: 7 }).p : null;
    rec.tests[t.id] = o;
  });
  cases.push(rec);
}
// 20,000-replicate check of the unexplained n=300 genuine cell (first-digit asymptotic type I, nominal 0.05)
const REPS = 20000, n = 300, cm = [];
const chk = { reps: REPS, n, asymFirst: 0, asymSecond: 0, asymLast: 0, holm: 0, mcFirst: 0, mcReps: 0 };
const hist = new Array(9).fill(0);
const ctrl = { asymFirst: 0 }; const cum = []; { let s = 0; X.BENFORD_FIRST.forEach(p => { s += p; cum.push(s); }); }
const r2 = X.mulberry32(99);
for (let r = 0; r < REPS; r++) {
  const v = []; for (let i = 0; i < n; i++) v.push(gens.genuine());
  const s = X.screen(v, { B: 1, seed: 1 });
  if (s.tests[0].pAsymptotic < 0.05) chk.asymFirst++; if (s.tests[1].pAsymptotic < 0.05) chk.asymSecond++; if (s.tests[2].evaluable && s.tests[2].pAsymptotic < 0.05) chk.asymLast++;
  s.tests[0].counts.forEach((c, j) => hist[j] += c);
  // control: direct multinomial draws from exact Benford first-digit probabilities
  const c = new Array(9).fill(0); for (let i = 0; i < n; i++) { const u = r2(); let j = 0; while (j < 8 && u >= cum[j]) j++; c[j]++; }
  if (X.asymptoticP(c, X.BENFORD_FIRST) < 0.05) ctrl.asymFirst++;
}
chk.control = ctrl; chk.pooledFirstDigitShare = hist.map(h => h / (REPS * n));
// MC/exact-critical version on fewer reps (cost)
const MR = 3000; chk.mcReps = MR;
for (let r = 0; r < MR; r++) { const v = []; for (let i = 0; i < n; i++) v.push(gens.genuine()); const t = X.screen(v, { B: 199, seed: 5000 + r }).tests[0]; if (t.p < 0.05) chk.mcFirst++; }
fs.writeFileSync(process.argv[2] || path.join(__dirname, "r-cases.json"), JSON.stringify({ cases, n300: chk }));
console.log("cases", cases.length, JSON.stringify(chk));
