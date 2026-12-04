// Pre-registered planted defects (VALIDATION_PROTOCOL.md section 5): each mutation is applied to the engine source in
// memory; the comparison must lower the number of passing checks.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { runComparison, summarise } = require("./compare.cjs");

const SRC = fs.readFileSync(path.join(__dirname, "..", "..", "shared", "refined-tsa.js"), "utf8");
const O = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));

function load(src) {
  const sandbox = { module: { exports: {} }, globalThis: {}, Math, Number, Array, Object, String, JSON, Error, isFinite, isNaN };
  sandbox.window = undefined;
  vm.runInNewContext(src, sandbox);
  return sandbox.module.exports;
}
function mutate(from, to, all) {
  const n = SRC.split(from).length - 1;
  if (n === 0) throw new Error("plant site not found: " + from);
  return all ? SRC.split(from).join(to) : SRC.replace(from, to);
}
const PLANTS = {
  P1_pi_normal_quantile: mutate("var tq = qt(1 - (1 - conf) / 2, df), half", "var tq = qnorm(1 - (1 - conf) / 2), half"),
  P2_ris_one_arm: mutate("var raw = 2 * zs * zs * 2 * varMc", "var raw = zs * zs * 2 * varMc"),
  P3_per_side_spends_total: mutate('return convention === "per-side" ? spendCum(fam, alpha / 2, t, param) : spendCum(fam, alpha, t, param) / 2;', "return spendCum(fam, alpha, t, param) / 2;"),
  P4_d2_uses_i2: mutate("ris.NR_D2_full = Math.ceil(rf.NF / (1 - ris.D2));", "ris.NR_D2_full = Math.ceil(rf.NF / (1 - syn.I2));"),
  P5_futility_drift_one_sided: mutate("var delta = Math.abs(qnorm(alpha / side) + qnorm(beta));", "var delta = Math.abs(qnorm(alpha) + qnorm(beta));", true),
  P6_binding_ignores_futility: mutate("var bNew = efficacyBounds(t, inc, side, lb);", "var bNew = efficacyBounds(t, inc, side, null);"),
};

const piFile = path.join(__dirname, "fixtures", "oracle-pi.json");
if (fs.existsSync(piFile)) O.piStrict = JSON.parse(fs.readFileSync(piFile, "utf8"));
// The full comparison takes tens of minutes per run; the plants are scored on a fixed subset of the pre-registered
// checks that contains at least one check each plant can reach (named here, chosen before running the plants):
// lee2004 under A1 (tau2), A2 (D2) and A6 (non-binding futility), lee2004 prediction intervals, design probes B04
// (two-sided O'Brien-Fleming), B16 (two-sided non-binding futility), B20 (one-sided binding), ris probe R01.
process.env.COMPARE_ONLY = "^(lee2004/(A1|A2|A6)|lee2004/PI.*|B04|B16|B20|R01)$";
const baseline = summarise(runComparison(load(SRC), O)).pass;

for (const [name, src] of Object.entries(PLANTS)) {
  test("planted defect " + name + " lowers the number of passing checks", () => {
    let pass;
    try { pass = summarise(runComparison(load(src), O)).pass; } catch (e) { pass = -1; }
    assert.ok(pass < baseline, name + ": " + pass + " passing vs " + baseline + " unplanted");
  });
}
