// The pre-registered comparison (VALIDATION_PROTOCOL.md). The committed summary (fixtures/comparison-summary.json,
// written by run-comparison.cjs) must show no app defect. By default a subset is re-run here and must agree with the
// summary check by check; REFINED_TSA_FULL=1 re-runs everything (tens of minutes) and compares the totals.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const T = require(path.join(__dirname, "..", "..", "shared", "refined-tsa.js"));
const { runComparison, summarise } = require("./compare.cjs");

const O = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));
O.piStrict = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle-pi.json"), "utf8"));
const S = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "comparison-summary.json"), "utf8"));

test("reference versions are the pre-registered ones", () => {
  assert.equal(O.versions.RTSA, "0.2.2");
  assert.equal(O.versions.metafor, "5.2.1");
  assert.match(O.versions.R, /^R version 4\.6\.0/);
});

test("committed comparison summary: no app defect, every failure classed", () => {
  assert.equal(S.byClass["app-defect"], 0);
  assert.ok(S.n_checks > 15000, "denominator " + S.n_checks);
  assert.equal(S.failures.length, S.n_checks - S.n_pass + (S.byKind.selfcheck ? S.byKind.selfcheck.n - S.byKind.selfcheck.pass : 0));
  for (const f of S.failures) assert.ok(["R-limitation", "spec-ambiguity"].includes(f.cls), f.id + " " + f.what);
});

test("re-running the comparison reproduces the summary", () => {
  const full = process.env.REFINED_TSA_FULL === "1";
  if (!full) process.env.COMPARE_ONLY = "^(lee2004/A[0-9]+|hine1989/A[0-9]+|lau1992/A(1|2|8)|B0[1-9]|B1[0-9]|C0[1-4]|R[0-9]+)$";
  const nc = [];
  const checks = runComparison(T, O, nc);
  delete process.env.COMPARE_ONLY;
  const s = summarise(checks);
  assert.equal(s.byClass["app-defect"], 0, JSON.stringify(checks.filter((c) => c.cls === "app-defect").slice(0, 5)));
  if (full) { assert.equal(s.n, S.n_checks); assert.equal(s.pass, S.n_pass); }
  else {
    const failedIds = new Set(S.failures.map((f) => f.id + "|" + f.what));
    for (const c of checks) if (c.kind !== "selfcheck") assert.equal(!c.pass, failedIds.has(c.id + "|" + c.what), c.id + " " + c.what);
  }
});
