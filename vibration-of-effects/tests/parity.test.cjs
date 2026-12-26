// Parity with the R oracle (metafor 5.2.1, tight convergence; authors' summary_vibration()).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const h = require("./harness.cjs");

test("every per-specification value, refusal and VoE metric matches the R oracle", () => {
  const fx = h.loadFixture();
  assert.equal(fx.meta.metafor, "5.2.1");
  assert.equal(fx.meta.voe_commit, "c6430fc21b345e97434051e02e6faaf771973948");
  const r = h.compareAll(h.loadEngine(), fx);
  // Denominator, enumerated: 7 cases, 791 specifications (749 fitted + 42 refused).
  assert.deepEqual(r.counts, { cases: 7, specs: 791, fitted: 749, refused: 42 });
  assert.equal(r.checks, 6025);
  assert.deepEqual(r.failures, []);
});

test("the authors' summary_vibration() was run for every case", () => {
  const fx = h.loadFixture();
  for (const c of Object.values(fx.cases)) assert.ok(c.result.authors, c.id);
});
