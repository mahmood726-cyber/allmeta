// pc2 R comparison, step 1: same simulation as mc.cjs (same RNG, design, truth rules) but the raw replicates are written out
// so that pc2_refit.R can re-fit them with metafor::rma. Usage: node pc2_dump.cjs <reps> <out.json>
"use strict";
const fs = require("fs"), core = require("../../shared/ma-core.js"), LF = require("../../shared/living-forecast.js"), MC = require("./mc.cjs");
const REPS = +process.argv[2] || 1000, cells = [];
const Z975 = core._qnorm(0.975), mu0 = 0.2, vTyp = 0.04;
for (const truth of ["posterior", "fixed"]) for (const k of [3, 5, 10, 20]) for (const tau2 of [0, 0.02, 0.1]) for (const mult of [0.5, 1, 4]) for (const est of ["known", "DL", "REML"]) {
  if (truth === "fixed" && est !== "known") continue;
  const vi = MC.design(k, vTyp), typ = LF.typicalVariance(vi), vNew = typ / mult;
  const rnd = MC.rng(2026 * 1000003 + k * 101 + Math.round(tau2 * 1e4) * 7 + Math.round(mult * 100) * 13);
  const Y = [], YN = [], P = [], I = [];
  for (let r = 0; r < REPS; r++) {
    const yi = vi.map(v => mu0 + Math.sqrt(v + tau2) * rnd());
    const pool = (y, v) => est === "known" ? core.pool(y, v, { method: "DL", tau2 }) : core.pool(y, v, { method: est });
    const f = pool(yi, vi);
    const p = LF.forecast({ mu: f.mu, se: f.se, tau2: f.tau2, k }, { v: vNew }, { type: "significance" }).p_event;
    const mTrue = truth === "posterior" ? f.mu + f.se * rnd() : mu0;
    const yNew = mTrue + Math.sqrt(truth === "posterior" ? f.tau2 : tau2) * rnd() + Math.sqrt(vNew) * rnd();
    const u = pool(yi.concat([yNew]), vi.concat([vNew]));
    Y.push(yi); YN.push(yNew); P.push(p); I.push(Math.abs(u.mu) / u.se >= Z975 ? 1 : 0);
  }
  cells.push({ truth, k, tau2, mult, est, vi, vNew, Y, YN, P, I });
}
fs.writeFileSync(process.argv[3], JSON.stringify({ reps: REPS, cells }));
console.log("cells", cells.length);
