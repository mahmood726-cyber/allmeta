// Parity against the R oracle (protocol sections 4-5, amendments A1-A3).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const api = require("../../shared/competing-risks-ma.js");
const { compare, summarise } = require("./compare.cjs");

test("every check passes except those classed R default convergence (A1/A3)", () => {
  const s = summarise(compare(api));
  const defects = s.failures.filter((c) => c.kind !== "r-default-convergence");
  console.log(`parity: ${s.pass}/${s.n} checks pass; by kind ${JSON.stringify(s.by)}`);
  assert.deepStrictEqual(defects.map((c) => c.id + " :: " + c.detail), []);
  // denominators are enumerated, not assumed (protocol section 5)
  assert.strictEqual(s.by["per-arm"].n, 1000);
  assert.ok(s.by["per-study-root"].n >= 300);
  assert.ok(s.by.refusal.n >= 20);
});

test("exact agreement where the estimator is closed form: CIF, cuminc variance, 1-KM, Cox", () => {
  const s = summarise(compare(api));
  assert.strictEqual(s.by["per-arm"].pass, s.by["per-arm"].n);
  assert.strictEqual(s.by["per-study"].pass, s.by["per-study"].n);
});
