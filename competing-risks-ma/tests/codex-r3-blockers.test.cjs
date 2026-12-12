// Codex review of #790 (7f8afe67): a negative SE was pooled as positive, and a first row of Inf values was
// dropped as a header. Fail-first on that head.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const E = require(path.join(__dirname, "..", "..", "shared", "competing-risks-ma.js"));

test("a negative SE is refused by line, not pooled as its absolute value", () => {
  const r = E.parseAggregate("A,0.2,-0.1\nB,0.5,0.1", "effects");
  assert.equal(r.ok, false);
  assert.match(r.error, /line 1: SE must be > 0/);
});

test("a first row of Inf / -Inf / NaN values is refused by line, not skipped as a header", () => {
  for (const row of ["A,Inf,Inf", "A,-Inf,Inf", "A,NaN,NaN", "A,Infinity,Infinity"]) {
    const r = E.parseAggregate(row + "\nB,0.5,0.1", "effects");
    assert.equal(r.ok, false, row);
    assert.match(r.error, /line 1/, row);
  }
  const ipd = E.parseIPD("S,Inf,Inf,Inf\nS,1,1,0");
  assert.equal(ipd.ok, false);
  assert.match(ipd.error, /line 1/);
});

test("a real header row is still skipped", () => {
  const r = E.parseAggregate("study,yi,sei\nA,0.2,0.1\nB,0.5,0.1", "effects");
  assert.equal(r.ok, true);
  assert.equal(r.rows.length, 2);
});
