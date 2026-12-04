// Pre-registered comparison (VALIDATION_PROTOCOL.md section 4, amendment A1) against the committed R oracle.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/recurrent-events-ma.js");
const C = require("./compare.cjs");

const checks = C.runChecks(E);
const sum = C.summarise(checks);

test("oracle fixture records R and package versions", () => {
  const m = C.oracle.meta;
  for (const k of ["R", "metafor", "metadat", "survival", "MASS", "frailtypack"]) assert.ok(m[k], k);
});

test("every check class has a non-empty denominator", () => {
  for (const id of ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"]) assert.ok(sum[id] && sum[id].n > 0, id);
  console.log("comparison:", JSON.stringify(sum), "total", checks.filter((c) => c.pass).length + "/" + checks.length);
});

for (const id of ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"]) {
  test(id + " passes every check", () => {
    const bad = checks.filter((c) => c.id === id && !c.pass);
    assert.deepEqual(bad.map((c) => c.dataset + " " + c.what + " app=" + c.app + " ref=" + c.ref), []);
  });
}

test("qt matches R qt(0.975, df)", () => {
  // R 4.6.0: print(qt(.975, c(1, 2, 3, 5, 10, 30, 200)), digits = 17)
  const R = { 1: 12.7062047361746941, 2: 4.3026527297494619, 3: 3.1824463052837078, 5: 2.5705818356363137,
              10: 2.2281388519862739, 30: 2.0422724563012378, 200: 1.9718962236339079 };
  for (const df of Object.keys(R)) assert.ok(Math.abs(E.qt(0.975, Number(df)) - R[df]) < 1e-12, "df " + df);
});
