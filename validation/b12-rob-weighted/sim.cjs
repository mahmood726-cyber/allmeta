// Seeded simulation: how often does the RoB-stratified sensitivity change the conclusion, and how often does
// the (default-threshold) GRADE suggestion fire, with and without a true bias in High-risk studies?
//   node validation/b12-rob-weighted/sim.cjs   (deterministic; seed 20261223)
"use strict";
const RW = require("../../shared/rob-weighted.js");
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function norm(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
const REPS = 2000, THETA = 0.30, PH = 0.30, PS = 0.30;
const out = [];
for (const k of [6, 10, 20]) for (const tau of [0.0, 0.2]) for (const b of [0, 0.2, 0.4]) {
  const r = rng(20261223 + k * 1000 + Math.round(tau * 100) * 10 + Math.round(b * 100));
  let valid = 0, change = 0, sigFlip = 0, sugg = 0, vsugg = 0, qsig = 0, shareSum = 0;
  for (let it = 0; it < REPS; it++) {
    const S = [];
    for (let i = 0; i < k; i++) {
      const u = r(), cat = u < PH ? "high" : u < PH + PS ? "some" : "low";
      const se = 0.08 + 0.25 * r();
      const y = THETA + (cat === "high" ? b : 0) + tau * norm(r) + se * norm(r);
      S.push({ label: "s" + i, ratings: [cat], yi: y, vi: se * se });
    }
    const st = RW.stratify(S, ["Overall"], { method: "DL" });
    if (!st.exclHigh || st.exclHigh.single) continue; // need >=2 left after excluding
    valid++;
    const ws = RW.weightedSummary(S, ["Overall"], { method: "DL" });
    const g = RW.gradeSuggestion(ws, st);
    shareSum += ws.overall.share.high;
    if (st.diffExclHigh.changes) change++;
    if (st.diffExclHigh.sigChange) sigFlip++;
    if (g.level >= 1) sugg++;
    if (g.level >= 2) vsugg++;
    if (st.qBetween && st.qBetween.p < 0.05) qsig++;
  }
  const f = x => +(100 * x / valid).toFixed(1);
  out.push({ k, tau, bias: b, valid, meanHighShare: +(100 * shareSum / valid).toFixed(1), pConclusionChange: f(change), pSigChange: f(sigFlip), pSuggestSeriousPlus: f(sugg), pSuggestVerySerious: f(vsugg), pQbetweenSig: f(qsig) });
}
console.log(JSON.stringify(out, null, 1));
require("fs").writeFileSync(__dirname + "/sim-results.json", JSON.stringify({ seed: 20261223, reps: REPS, theta: THETA, pHigh: PH, pSome: PS, rows: out }, null, 1));
