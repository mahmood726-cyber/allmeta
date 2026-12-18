// Beats-R claim 3: an outcome reported by fewer than 2 studies is refused with a reason (E3: outcome o3 is reported
// by exactly 1 study). metafor fixes that outcome's tau2 to 0 (a warning) and reports a pooled effect and CI;
// mvmeta reports a between-study SD for it. Neither number is estimable from one study.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/multivariate-outcomes.js");
const { ORACLE } = require("./compare.cjs");

const d = ORACLE.edges.E3;

test("E3 design: outcome o3 is reported by exactly one study", () => {
  assert.equal(d.studies.filter((s) => s.y[2] !== null).length, 1);
});

test("E3: R returns numbers for the outcome reported once", () => {
  const R = d.fits.REML.metafor, MV = d.fits.REML.mvmeta;
  assert.equal(R.ok, true);
  assert.ok(Number.isFinite(R.mu[2]) && Number.isFinite(R.se[2]));
  assert.equal(R.tau2[2], 0);
  assert.match([].concat(R.warnings).join(" "), /k=1 for one or more levels/);
  assert.equal(MV.ok, true);
  assert.ok(Number.isFinite(MV.tau[2]) && MV.tau[2] > 0, "mvmeta reports a between-study SD from one study");
});

test("E3: the app refuses, naming the outcome and the count", () => {
  const f = E.fit(d);
  assert.equal(f.ok, false);
  assert.equal(f.refused, "outcome_k_lt_2");
  assert.equal(f.outcome, "o3");
  assert.match(f.error, /Outcome o3 is reported by 1 study/);
  assert.equal(f.mu, undefined);
});

test("dropping the under-reported outcome gives a fit (the refusal is specific, not a crash)", () => {
  const d2 = { outcomes: d.outcomes.slice(0, 2), studies: d.studies.map((s) => ({ label: s.label, y: s.y.slice(0, 2), S: s.S.slice(0, 2).map((r) => r.slice(0, 2)) })) };
  const f = E.fit(d2);
  assert.equal(f.ok, true);
  assert.equal(f.outcomes.length, 2);
});
