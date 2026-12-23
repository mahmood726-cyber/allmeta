// Page engine (shared/ma-conditional-power.js) vs the R reference r-reference.json written by r-reference.R:
//  (1) the engine must reproduce R's closed form to 1e-9 on real datasets (same yi, vi, tau2, theta, newVi);
//  (2) how far is the closed form (tau2 held fixed) from a Monte Carlo that re-fits metafor::rma() after the new trials arrive;
//  (3) how much does a fixed-effect conditional power overstate the random-effects one.
// usage: node run.cjs   -> results.json + Markdown table
const fs = require("fs"), path = require("path");
const cp = require(path.resolve(__dirname, "../../../shared/ma-conditional-power.js"));
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, "r-reference.json"), "utf8"));
const rows = [];
for (const r of ref.rows) {
  const newVi = Array(r.m).fill(r.nv), base = { yi: r.yi, vi: r.vi, theta: r.theta, newVi };
  const re = cp.conditionalPowerMA(Object.assign({ tau2: r.tau2 }, base)).power, fe = cp.conditionalPowerMA(Object.assign({ tau2: 0 }, base)).power;
  rows.push({ data: r.data, k: r.k, I2: r.I2, m: r.m, theta: r.theta, tau2: r.tau2, js_RE: re, R_RE: r.cp_RE_closed, abs_diff_js_vs_R: Math.abs(re - r.cp_RE_closed),
    js_FE: fe, mc_refit_wald: r.mc_refit_wald, mc_refit_hksj: r.mc_refit_hksj, mc_se: r.mc_se, FE_minus_RE: fe - re, RE_minus_mcWald: re - r.mc_refit_wald });
}
const maxd = Math.max(...rows.map(x => x.abs_diff_js_vs_R));
fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify({ nsim: ref.nsim, metafor: ref.metafor, maxAbsDiffEngineVsRClosedForm: maxd, rows }, null, 1));
const f = x => x.toFixed(3);
console.log("| data | k | I2 | new trials | FE closed | RE closed (engine) | MC refit REML Wald | MC refit REML+HKSJ | FE - RE | RE - MC Wald |\n|---|---|---|---|---|---|---|---|---|---|");
for (const x of rows) console.log(`| ${x.data} | ${x.k} | ${x.I2.toFixed(0)}% | ${x.m} | ${f(x.js_FE)} | ${f(x.js_RE)} | ${f(x.mc_refit_wald)} | ${f(x.mc_refit_hksj)} | ${f(x.FE_minus_RE)} | ${f(x.RE_minus_mcWald)} |`);
console.log("\nmax |engine - R closed form| =", maxd, " (MC SE", rows[0] && rows[0].mc_se.toFixed(4) + ")");
