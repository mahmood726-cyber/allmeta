/**
 * Residual-selection-bias p value on the orthogonal-line row of dat.hackshaw1998 (REML, ngrid 20): page 0.05607, metasens::copas 0.06414.
 * Cause: metasens makes ONE L-BFGS-B start (from the random-effects estimate) for the beta-free stage-5 fit and stops at a point whose
 * log-likelihood is lower; the page also starts from the stage-4 maximum and keeps the better fit, so its p value is smaller.
 * opts.rsb_single_start = true runs metasens' single start only and reproduces its p values.
 *   node --test copas/tests/copas-rsb-second-start.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const CC = require(path.resolve(here, "../../shared/copas-core.js"));
const FIX = JSON.parse(readFileSync(path.resolve(here, "fixtures/copas-metasens-fixture.json"), "utf8"));
const c = FIX.configs.REML_20, num = (x) => (Array.isArray(x) ? x[0] : x);
const run = (single) => CC.copas({ TE: FIX.TE, seTE: FIX.seTE, TE_random: num(c["TE.random"]), seTE_random: num(c["seTE.random"]),
  tau: num(c.tau), ngrid: 20, sign_rsb: num(c["sign.rsb"]), level_ma: num(c["level.ma"]), rsb_single_start: single });

test("single start (metasens): residual-bias p equals metasens::copas at every grid row", () => {
  const f = run(true);
  assert.equal(f.rsb_second_start_better, 0);
  c["pval.rsb"].forEach((r, i) => assert.ok(Math.abs(f.pval_rsb[i] - r) < 1e-6, `row ${i}: ${f.pval_rsb[i]} vs ${r}`));
});
test("default (second start kept): row 2 has the higher likelihood and the lower p, 0.0561 against metasens 0.0641", () => {
  const f = run(false);
  assert.ok(f.rsb_second_start_better >= 1);
  assert.ok(Math.abs(f.pval_rsb[1] - 0.05607) < 5e-5, String(f.pval_rsb[1]));
  assert.ok(f.pval_rsb[1] < c["pval.rsb"][1] - 0.005);
  [0, 2, 3, 4, 5, 6].forEach((i) => assert.ok(Math.abs(f.pval_rsb[i] - c["pval.rsb"][i]) < 1e-6, `row ${i}`));
});
