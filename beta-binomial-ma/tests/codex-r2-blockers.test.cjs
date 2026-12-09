// Codex review of #789 (c6977ffa). Fail-first on that head.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const E = require(path.join(__dirname, "..", "..", "shared", "beta-binomial-ma.js"));

test("profile CI does not crash when the first outward step already crosses the cut-off", () => {
  for (const rows of [
    [["A", 5000, 10000, 5000, 10000], ["B", 5000, 10000, 5000, 10000]],
    [["A", 100, 20000, 100, 20000], ["B", 100, 20000, 100, 20000]],
  ]) {
    const f = E.fit(rows.map(([label, a, b, c, d]) => ({ label, events_T: a, n_T: b, events_C: c, n_C: d })));
    assert.ok(f.ok, f.error);
    assert.ok(Math.abs(f.OR - 1) < 1e-6);
    // the profile bound is where the profile log-likelihood is 1.92 below the maximum
    for (const b of [Math.log(f.profile.OR_lo), Math.log(f.profile.OR_hi)]) {
      assert.ok(Number.isFinite(b));
      const pr = E.profileAt(E.prepare(rows.map(([label, a, b2, c, d]) => ({ label, events_T: a, n_T: b2, events_C: c, n_C: d }))).arms, b, f.gamma > 0 ? [f.b0, b, f.gamma] : [f.b0, b, 0]);
      assert.ok(Math.abs(f.loglik - pr.e.ll - E.CHI1_95 / 2) < 1e-6, `deviance at bound ${2 * (f.loglik - pr.e.ll)}`);
    }
    // Wald and profile agree closely for these large, symmetric studies
    assert.ok(Math.abs(Math.log(f.profile.OR_hi) - f.wald.hi) < 0.01 * Math.abs(f.wald.hi));
  }
});

test("a first study of NA counts is refused by line, not skipped as a header", () => {
  const r = E.parseText("A, NA, NA, NA, NA\nB, 1, 20, 2, 20\nC, 2, 30, 3, 30");
  assert.equal(r.rows.length, 0 + 2);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /line 1: the four counts must be numbers/);
  assert.equal(r.header, null);
});

test("a word header is still recognised and reported", () => {
  const r = E.parseText("study, events_T, n_T, events_C, n_C\nB, 1, 20, 2, 20\nC, 2, 30, 3, 30");
  assert.deepEqual(r.errors, []);
  assert.equal(r.rows.length, 2);
  assert.equal(r.header[1], "events_T");
});
