// Found in the audit of R pimeta 1.1.4 (lane B, 24 Dec 2026) while mapping every engine that names the
// Nagashima-Noma-Furukawa prediction interval. No R counterpart: this is a fault of the module itself.
// nma-dose-response-app/src/meta-analysis/prediction-intervals.js exports ComprehensivePIEvaluation (app.js puts it on
// window; no button calls it).
//   1. Every call throws "n is not defined" (computeHigginsThompsonPI reads a variable that it does not have).
//   2. The entry "Nagashima-Furukawa-Collins (NFC)" is not the interval of Nagashima, Noma and Furukawa (2019): it is a
//      t interval with a rescaled DerSimonian-Laird tau2, and its rescaling divides 1 by an array, which is NaN.
// FAILING on main; test only. What the module should do is a decision (see the pull request).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const P = require(path.join(root, "shared/pima.js"));
const mod = await import(pathToFileURL(path.join(root, "nma-dose-response-app/src/meta-analysis/prediction-intervals.js")).href);

const y = [0.21, 0.55, -0.10, 0.40, 0.32], se = [0.11, 0.25, 0.18, 0.32, 0.15], vi = se.map((s) => s * s);

test("ComprehensivePIEvaluation returns a result for five studies", () => {
  const r = mod.ComprehensivePIEvaluation(y, vi, { bootstrapReplicates: 200 });
  assert.ok(r && typeof r === "object");
  assert.ok(Number.isFinite(r.hts.lower) && Number.isFinite(r.hts.upper), "the first interval has two finite limits");
});

test("an interval named after Nagashima is the Nagashima-Noma-Furukawa interval (shared/pima.js), or is not named so", () => {
  let r;
  try { r = mod.ComprehensivePIEvaluation(y, vi, { bootstrapReplicates: 200 }); } catch (e) { assert.fail("the function throws: " + e.message); }
  const named = Object.keys(r).filter((k) => r[k] && typeof r[k] === "object" && /nagashima/i.test(k + " " + (r[k].name || "")));
  if (!named.length) return;                      // entry removed or renamed: nothing claims the method
  const ref = P.pima(y, se, { method: "boot", B: 5000, seed: 1 }), w = ref.upi - ref.lpi;
  for (const k of named) {
    assert.ok(Number.isFinite(r[k].lower) && Number.isFinite(r[k].upper), `${k}: limits ${r[k].lower}, ${r[k].upper}`);
    assert.ok(Math.abs(r[k].lower - ref.lpi) < 0.1 * w && Math.abs(r[k].upper - ref.upi) < 0.1 * w,
      `${k}: ${r[k].lower} to ${r[k].upper}; Nagashima-Noma-Furukawa bootstrap ${ref.lpi} to ${ref.upi}`);
  }
});
