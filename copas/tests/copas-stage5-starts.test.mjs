/**
 * copas-stage5-starts.test.mjs — stage 5 of shared/copas-core.js (the four-parameter fit with beta) must not
 * depend on rounding. On the HTA unit-test data (8 studies) metasens::copas() finds residual selection bias at every
 * point of the orthogonal line for the unperturbed fixture, but this can change under rounding. A single L-BFGS-B start from the random-effects
 * estimate stopped at a local point that depended on 1e-12 changes in the input: 7 to 8 of 20 tries gave an adjusted
 * estimate (0.7461 or 0.7125), on Windows/Node 24 even the unperturbed data did.
 *
 *   node --test copas/tests/copas-stage5-starts.test.mjs      (from the repo root)
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const CC = require(path.resolve(here, "../../shared/copas-core.js"));

const Y = [0.5, 0.3, 0.8, 0.1, 0.6, 0.45, 0.35, 0.55];
const SE = [0.15, 0.2, 0.1, 0.25, 0.12, 0.18, 0.22, 0.14];

function fitWith(eps) {
  const y = Y.map((v, i) => v + eps * ((i % 3) - 1));
  const start = CC.metaforREML(y, SE);
  return CC.copas({ TE: y, seTE: SE, TE_random: start.TE_random, seTE_random: start.seTE_random,
                    tau: start.tau, ngrid: 20, sign_rsb: 0.1, level_ma: 0.95 });
}

test("hta_unit: no adjusted estimate, whatever the 1e-12 rounding of the input (20 tries)", () => {
  const seen = [];
  for (let t = 0; t < 20; t++) {
    const eps = t === 0 ? 0 : 1e-12 * (((t * 7919) % 13) - 6);
    const f = fitWith(eps);
    assert.ok(!f.refused, "refused: " + f.refused);
    seen.push(Number.isNaN(f.TE_adjust) ? "none" : f.TE_adjust.toFixed(4));
  }
  assert.deepEqual([...new Set(seen)], ["none"], "adjusted estimates seen: " + seen.join(" "));
});

test("hta_unit: the second start never leaves a worse likelihood than the first", () => {
  const f = fitWith(0);
  const bounds = f.left ? [0, f.rho_bound] : [-f.rho_bound, 0];
  let improved = 0;
  f.loglik2.forEach((value, i) => {
    const gamma = [f.gamma0_slope[i], f.gamma1_slope[i]];
    const first = CC.optimLBFGSB(p => CC.loglikWithBeta(p, gamma, Y, SE), null,
      [f.TE_random, f.rho0, f.tau, 0],
      [-Infinity, bounds[0], 0, -Infinity], [Infinity, bounds[1], Infinity, Infinity]);
    assert.ok(value <= first.value + 1e-9, `stage 5 point ${i}: worse than the original four-parameter start`);
    if (value < first.value - 1e-8) improved++;
  });
  assert.ok(improved > 0, "this fixture must exercise the second start");
  assert.equal(improved, f.rsb_second_start_better);
});

// CI-sized version of the stability check for the page's own case (the full 21 sets x 20 perturbations,
// 441 fits, is a manual script): hta_unit with 20 relative changes of about 1e-12 in the effects.
test("hta_unit: no adjusted estimate under 20 relative perturbations of about 1e-12", () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 - 0.5; };
  for (let t = 0; t < 20; t++) {
    const y = Y.map((v) => v * (1 + rnd() * 2e-12));
    const start = CC.metaforREML(y, SE);
    const f = CC.copas({ TE: y, seTE: SE, TE_random: start.TE_random, seTE_random: start.seTE_random,
                         tau: start.tau, ngrid: 20, sign_rsb: 0.1, level_ma: 0.95 });
    assert.ok(Number.isNaN(f.TE_adjust), `try ${t}: adjusted estimate ${f.TE_adjust}`);
  }
});
