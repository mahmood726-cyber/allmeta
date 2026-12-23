// Seeded calibration simulation for the B12 RoB prompt.
//   node validation/b12-rob-weighted/sim.cjs         (deterministic; seed 20261223; ~1-2 min)
// Scenario: k studies, 30% High / 30% Some / 40% Low overall; true effect 0.30; se 0.08-0.33;
// between-study tau; bias b added to High-risk studies only (b = 0 is the null: no bias).
// Rates are over ALL replicates (a replicate where the contrast cannot be estimated is "not flagged").
"use strict";
const RW = require("../../shared/rob-weighted.js");
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function norm(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
const THETA = 0.30, PH = 0.30, PS = 0.30, MIN_DIFF = 0.2;
const KS = [6, 10, 20, 30], TAUS = [0, 0.1, 0.2, 0.4], BIASES = [0, 0.2, 0.4];
// rule name -> (strat, summary) => boolean
const R = {};
R["old: High share >= 25%"] = (st, ws) => ws.overall.share.high >= 0.25;
R["old: exclusion changes conclusion"] = (st) => !!(st.diffExclHigh && st.diffExclHigh.changes);
R["old: Q-between p<.05 (separate tau2)"] = (st) => !!(st.qBetween && st.qBetween.p < 0.05);
function contrastRule(label, o, test) {
  R[label] = (st, ws, S) => { const b = RW.biasContrast(S, ["Overall"], o); return !!(b && test(b)); };
}
for (const method of ["DL", "REML"]) for (const floor of [false, true]) for (const contrast of ["low", "rest"]) {
  const o = { method, knhaFloor: floor, contrast }, tag = `${method}${floor ? "+floor" : ""} vs ${contrast}`;
  contrastRule(`KH ${tag}: p<.05`, o, b => b.p < 0.05);
  contrastRule(`KH ${tag}: p<.05 & |d|>=${MIN_DIFF}`, o, b => b.p < 0.05 && Math.abs(b.delta) >= MIN_DIFF);
}
contrastRule(`KH DL+floor vs rest: p<.10 & |d|>=${MIN_DIFF}`, { method: "DL", knhaFloor: true, contrast: "rest" }, b => b.p < 0.10 && Math.abs(b.delta) >= MIN_DIFF);
contrastRule(`KH DL+floor vs low: p<.10 & |d|>=${MIN_DIFF}`, { method: "DL", knhaFloor: true, contrast: "low" }, b => b.p < 0.10 && Math.abs(b.delta) >= MIN_DIFF);
// z-based (no Knapp-Hartung, normal) version of the same contrast, to show what KH fixes
contrastRule("z (no KH) DL vs low: p<.05", { method: "DL", contrast: "low" }, b => Math.abs(b.delta / b.seModel) > 1.96);

const REPS = +process.env.REPS || 2000;
const rows = [];
for (const k of KS) for (const tau of TAUS) for (const b of BIASES) {
  const r = rng(20261223 + k * 1000 + Math.round(tau * 100) * 10 + Math.round(b * 100));
  const reps = b === 0 ? REPS * 2 : REPS;
  const cnt = {}; Object.keys(R).forEach(n => cnt[n] = 0);
  let estLow = 0, estRest = 0, hs = 0;
  for (let it = 0; it < reps; it++) {
    const S = [];
    for (let i = 0; i < k; i++) {
      const u = r(), cat = u < PH ? "high" : u < PH + PS ? "some" : "low", se = 0.08 + 0.25 * r();
      S.push({ label: "s" + i, ratings: [cat], yi: THETA + (cat === "high" ? b : 0) + tau * norm(r) + se * norm(r), vi: se * se });
    }
    const st = RW.stratify(S, ["Overall"], { method: "DL" }), ws = RW.weightedSummary(S, ["Overall"], { method: "DL" });
    if (st.bias.low) estLow++; if (st.bias.rest) estRest++;
    hs += ws.overall.share.high;
    for (const n of Object.keys(R)) if (R[n](st, ws, S)) cnt[n]++;
  }
  const pct = x => +(100 * x / reps).toFixed(1);
  const rates = {}; Object.keys(cnt).forEach(n => rates[n] = pct(cnt[n]));
  rows.push({ k, tau, bias: b, reps, estimableLow: pct(estLow), estimableRest: pct(estRest), meanHighShare: pct(hs), rates });
  process.stderr.write(`k=${k} tau=${tau} b=${b}\n`);
}
// Verdict for the shipped default rule. "Useful power" is defined here as >= 80% at bias 0.4 (larger than the
// true effect 0.3) for every k <= 20 and tau <= 0.2; "acceptable false alarms" as <= 10% in every null scenario.
const DEFAULT_RULE = `KH DL+floor vs rest: p<.05 & |d|>=${MIN_DIFF}`;
const at = (f) => rows.filter(f).map(r => r.rates[DEFAULT_RULE]);
const summary = {
  rule: DEFAULT_RULE,
  maxFalseAlarmPct: Math.max(...at(r => r.bias === 0)),
  maxFalseAlarmPctK20: Math.max(...at(r => r.bias === 0 && r.k <= 20)),
  minPowerBias04K20Tau02Pct: Math.min(...at(r => r.bias === 0.4 && r.k <= 20 && r.tau <= 0.2)),
  powerBias04: { k10tau01: rows.find(r => r.k === 10 && r.tau === 0.1 && r.bias === 0.4).rates[DEFAULT_RULE], k20tau01: rows.find(r => r.k === 20 && r.tau === 0.1 && r.bias === 0.4).rates[DEFAULT_RULE], k20tau02: rows.find(r => r.k === 20 && r.tau === 0.2 && r.bias === 0.4).rates[DEFAULT_RULE] },
  powerBias02K20Tau01Pct: rows.find(r => r.k === 20 && r.tau === 0.1 && r.bias === 0.2).rates[DEFAULT_RULE]
};
summary.falseAlarmOk = summary.maxFalseAlarmPctK20 <= 10;
summary.usefulPower = summary.minPowerBias04K20Tau02Pct >= 80;
summary.lowPower = !(summary.falseAlarmOk && summary.usefulPower);
require("fs").writeFileSync(__dirname + "/sim-results.json", JSON.stringify({ seed: 20261223, reps: REPS, nullRepsMultiplier: 2, theta: THETA, pHigh: PH, pSome: PS, minDiff: MIN_DIFF, summary, rows }, null, 1));
console.log(JSON.stringify(summary, null, 1));
console.log("wrote sim-results.json (" + rows.length + " scenarios)");
