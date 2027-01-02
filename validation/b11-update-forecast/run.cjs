// Regenerates validation/b11-update-forecast/results.json and tables.md:  node validation/b11-update-forecast/run.cjs
"use strict";
const fs = require("fs"), path = require("path");
const MC = require("./mc.cjs"), LF = require("../../shared/living-forecast.js"), core = require("../../shared/ma-core.js");
const DS = require("../../shared/canonical-datasets.js");
const REPS = 10000, out = { reps: REPS, grid: [], mu0_sweep: [], example: null };
const f = (x, d) => x.toFixed(d == null ? 3 : d);
// ---- grid
for (const truth of ["posterior", "flat", "fixed"]) for (const k of [3, 5, 10, 20]) for (const tau2 of [0, 0.02, 0.1]) for (const mult of [0.5, 1, 4])
  for (const estimator of ["known", "DL", "REML"]) {
    const r = MC.runCell({ k, tau2, mult, estimator, truth, reps: REPS, seed: 2026 }); delete r.calibration; out.grid.push(r);
  }
for (const mu0 of [0, 0.1, 0.2, 0.3, 0.5]) for (const k of [5, 10]) {
  const r = MC.runCell({ k, tau2: 0.02, mult: 1, estimator: "REML", truth: "fixed", mu0, reps: REPS, seed: 2026 }); delete r.calibration; r.mu0 = mu0; out.mu0_sweep.push(r);
}
// ---- worked example: BCG, studies ordered by year, last one held out
const bcg = DS.get(Object.keys(DS.DATASETS).find(k => /bcg/i.test(k))), rows = bcg.effect_se.map((r, i) => Object.assign({ i }, r)).sort((a, b) => a.year - b.year || a.i - b.i);
const held = rows[rows.length - 1], prior = rows.slice(0, -1);
const yi = prior.map(r => r.yi), vi = prior.map(r => r.vi);
const fit = LF.fromStudies(yi, vi, { method: "REML" });
const fr = LF.fromStudies(yi, vi, { method: "REML" });
const sig = LF.forecast(fit, { v: held.vi }, { type: "significance" });
const thrT = Math.log(0.6);
const thr = LF.forecast(fit, { v: held.vi }, { type: "threshold", threshold: thrT, side: "above" });
const after = core.pool(rows.map(r => r.yi), rows.map(r => r.vi), { method: "REML" });
const z = (held.yi - fit.mu) / Math.sqrt(fit.se ** 2 + fit.tau2 + held.vi);
const cdf = (x) => require("../../shared/sequential-ma.js")._pnorm(x);
out.example = { dataset: bcg.name, held_out: held.label, year: held.year, held_yi: held.yi, held_vi: held.vi, k_before: prior.length,
  before: fit, predictive_sd: sig.predictive.sd, predicted_p_sig: sig.p_event, y_above: sig.y_above, y_below: sig.y_below, currently_significant: sig.currently_significant,
  p_flip: sig.p_flip, p_above_log0_6: thr.p_event, threshold: thrT,
  after: { mu: after.mu, se: after.se, tau2: after.tau2, z: after.mu / after.se, significant: Math.abs(after.mu) / after.se >= 1.959964 },
  held_pit: cdf(z), held_z: z,
  trials_to_flip_null: LF.trialsToFlip(fit, { v: held.vi }, { type: "significance" }, {}).m };
out.example.thresholds = [0.4, 0.45, 0.5, 0.55, 0.6, 0.7].map(rr => {
  const T = Math.log(rr), fc = LF.forecast(fit, { v: held.vi }, { type: "threshold", threshold: T });
  const sideAfter = after.mu < T ? "below" : "above";
  return { rr, threshold: T, current_side: fc.current_side, p_flip: fc.p_flip, flipped: sideAfter !== fc.current_side };
});
fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify(out, null, 1));
// ---- summary tables
const L = [];
for (const truth of ["posterior", "flat", "fixed"]) {
  L.push("### truth = " + truth, "", "| estimator | cells | max |diff| | mean diff | cells with |diff| > 3 MCSE | max |z| |", "|---|---|---|---|---|---|");
  for (const e of ["known", "DL", "REML"]) {
    const g = out.grid.filter(r => r.truth === truth && r.estimator === e);
    const zs = g.map(r => r.diff / r.mcse);
    L.push("| " + e + " | " + g.length + " | " + f(Math.max(...g.map(r => Math.abs(r.diff))), 4) + " | " + f(g.reduce((a, r) => a + r.diff, 0) / g.length, 4) + " | " + zs.filter(x => Math.abs(x) > 3).length + " | " + f(Math.max(...zs.map(Math.abs)), 1) + " |");
  }
  L.push("");
}
L.push("### fixed truth, by k (REML, all tau2 and sizes): mean and max |diff|", "", "| k | mean diff | max |diff| |", "|---|---|---|");
for (const k of [3, 5, 10, 20]) { const g = out.grid.filter(r => r.truth === "fixed" && r.estimator === "REML" && r.k === k); L.push("| " + k + " | " + f(g.reduce((a, r) => a + r.diff, 0) / g.length, 4) + " | " + f(Math.max(...g.map(r => Math.abs(r.diff))), 4) + " |"); }
L.push("", "### fixed truth, REML, tau2 = 0.02, size x1: effect of the true mu0", "", "| k | mu0 | predicted | empirical | diff | MCSE |", "|---|---|---|---|---|---|");
out.mu0_sweep.forEach(r => L.push("| " + r.k + " | " + r.mu0 + " | " + f(r.predicted) + " | " + f(r.empirical) + " | " + f(r.diff, 4) + " | " + f(r.mcse, 4) + " |"));
L.push("", "### full grid, truth = fixed (mu0 = 0.2), REML", "", "| k | tau2 | size x | predicted | empirical | diff | MCSE | P(tau2_hat = 0) |", "|---|---|---|---|---|---|---|---|");
out.grid.filter(r => r.truth === "fixed" && r.estimator === "REML").forEach(r => L.push("| " + r.k + " | " + r.tau2 + " | " + r.mult + " | " + f(r.predicted) + " | " + f(r.empirical) + " | " + f(r.diff, 4) + " | " + f(r.mcse, 4) + " | " + f(r.frac_tau2_zero, 2) + " |"));
fs.writeFileSync(path.join(__dirname, "tables.md"), L.join("\n") + "\n");
console.log(L.join("\n")); console.log(JSON.stringify(out.example.thresholds, null, 1));
