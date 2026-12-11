// beta-binomial-ma: pre-registered comparison with the committed R oracle (VALIDATION_PROTOCOL.md s4-5).
//   node --test beta-binomial-ma/tests/
// Every IND check and every refusal must pass. Parity checks against aod / glmmTMB may fail only as
// "R limitation" (R differs from IND beyond the parity tolerance while the app agrees with IND).
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const E = require("../../shared/beta-binomial-ma.js");
const L = require("./compare-lib.cjs");

const R = L.runComparison(E);

test("oracle fixture records the reference versions", () => {
  const m = L.ORACLE.meta;
  assert.match(m.R, /^R version 4\.6\.0/);
  assert.strictEqual(m.aod, "1.3.3");
  assert.strictEqual(m.glmmTMB, "1.1.15.2");
  assert.strictEqual(m.metadat, "1.6.0");
});

test("corpus denominators: 15 fits, 6 refusal inputs", () => {
  assert.strictEqual(Object.keys(L.ORACLE.fits).length, 15);
  assert.strictEqual(Object.keys(L.ORACLE.refusals).length, 6);
});

test("every check against the independent reference (IND) passes", () => {
  const ind = R.checks.filter((c) => c.ref === "IND");
  assert.strictEqual(ind.length, 15 * 7);
  const bad = ind.filter((c) => !c.pass);
  assert.deepStrictEqual(bad, [], JSON.stringify(bad, null, 1));
});

test("every refusal input is refused with a reason", () => {
  const ref = R.checks.filter((c) => c.qty === "refusal");
  assert.strictEqual(ref.length, 6);
  assert.ok(ref.every((c) => c.pass), JSON.stringify(ref.filter((c) => !c.pass)));
});

test("parity with aod / glmmTMB: no failure is an app defect", () => {
  const par = R.checks.filter((c) => c.ref === "aod" || c.ref === "glmmTMB");
  const defects = par.filter((c) => !c.pass && c.cls !== "R limitation");
  assert.deepStrictEqual(defects, [], JSON.stringify(defects, null, 1));
  const s = { n_pass: R.summary.n_pass, n_checks: R.summary.n_checks,
              parity_pass: par.filter((c) => c.pass).length, parity_checks: par.length,
              r_limitation: par.filter((c) => !c.pass).map((c) => c.case + "|" + c.ref + "|" + c.qty) };
  console.log("COMPARISON " + JSON.stringify(s));
});
