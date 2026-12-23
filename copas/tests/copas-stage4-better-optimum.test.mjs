/**
 * copas-stage4-better-optimum.test.mjs - OPT-IN better optimum at stage 4 (three-parameter fit on the line).
 * Default (option off) = metasens::copas single start, which stops short of the likelihood optimum at 17 of 171
 * points on 8 of 21 benchmark data sets. Option better_optimum_stage4 = true keeps the best of four starts.
 * Oracle: base-R multi-start L-BFGS-B + Nelder-Mead on metasens's own objective
 * (fixtures/copas-stage4-oracle.json, from benchmark/beyond-r/copas-vs-metasens/).
 *
 *   node --test copas/tests/copas-stage4-better-optimum.test.mjs      (from the repo root)
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const CC = require(path.resolve(here, "../../shared/copas-core.js"));
const FX = JSON.parse(fs.readFileSync(path.resolve(here, "fixtures/copas-stage4-oracle.json"), "utf8"));

function fit(c, extra) {
  const t = CC.metaforREML(c.y, c.se);
  return CC.copas(Object.assign({ TE: c.y, seTE: c.se, TE_random: t.TE_random, seTE_random: t.seTE_random,
    tau: t.tau, ngrid: 20, sign_rsb: 0.1, level_ma: 0.95 }, extra || {}));
}
const TOL = 1e-6;

test("default is metasens: stops short of the oracle at the listed points", () => {
  let short = 0;
  for (const c of FX.cases) {
    const f = fit(c);
    assert.ok(!f.refused, c.data);
    for (const i of c.bad_points) if (f.loglik1[i] > c.oracle_nll1[i] + TOL) short++;
  }
  assert.equal(short, 17, "default must keep reproducing metasens's 17 short stops");
});

test("better_optimum_stage4: reaches the oracle at >= 16 of the 17 points, never worse anywhere", () => {
  let still = 0, better = 0;
  for (const c of FX.cases) {
    const d = fit(c), o = fit(c, { better_optimum_stage4: true });
    assert.ok(!o.refused, c.data);
    for (let i = 0; i < d.loglik1.length; i++)
      assert.ok(o.loglik1[i] <= d.loglik1[i] + 1e-10, c.data + " pt " + i + " got worse");
    for (const i of c.bad_points) {
      if (o.loglik1[i] > c.oracle_nll1[i] + TOL) still++;
      if (o.loglik1[i] < d.loglik1[i] - TOL) better++;
    }
  }
  assert.ok(still <= 1, "still short: " + still);
  assert.ok(better >= 16, "improved: " + better);
});

test("better_optimum_stage4 changes no adjusted estimate or adjusted-point p on the benchmark sets (per-point p values may change)", () => {
  for (const c of FX.cases) {
    const d = fit(c), o = fit(c, { better_optimum_stage4: true });
    for (const k of ["TE_adjust", "pval_rsb_adj"])
      assert.ok((Number.isNaN(d[k]) && Number.isNaN(o[k])) || Math.abs(d[k] - o[k]) < 1e-6, c.data + " " + k);
  }
});
