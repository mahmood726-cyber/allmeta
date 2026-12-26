// Profile-likelihood CIs for between-study SDs and correlations against the R oracle (protocol Amendment A7).
// Fixture: tests/fixtures/oracle-profile.json, written by tests/oracle-profile.R (metafor confint + an independent
// R profile). Every scored check must pass; unscored ones (metafor search range exhausted, R errors) are reported.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const E = require(path.join(__dirname, "..", "..", "shared", "multivariate-outcomes.js"));
const { PROF, runProfileComparison, summarise } = require("./compare-profile.cjs");

test("oracle-profile fixture records R and metafor versions and the chi-square(1) cut-off", () => {
  assert.match(PROF.meta.R, /^R version 4\.6/);
  assert.equal(PROF.meta.metafor, "5.2.1");
  assert.ok(Math.abs(PROF.meta.cut - 3.841458820694124) < 1e-12);
});

test("engine exposes profileCI()", () => {
  assert.equal(typeof E.profileCI, "function");
});

// A7 failure classes: an app-vs-metafor disagreement is an "R limitation" when the independent R profile deviance is
// within 0.01 of 3.841 at the app's bound and not at metafor's (fixture tests/fixtures/profile-arbiter.json).
const ARB = require("./fixtures/profile-arbiter.json").arbiter;
function classify(c) {
  if (c.pass !== false) return null;
  if (c.ref !== "metafor") return "app defect";
  const atR = ARB.find((x) => x.label === c.id + " @metafor"), atApp = ARB.find((x) => x.label === c.id + " @app");
  if (!atR || !atApp || Math.abs(atR.x - c.r) > 1e-12 || Math.abs(atApp.x - c.app) > 1e-6) return "unclassified";
  const okApp = Math.abs(atApp.D - 3.841458820694124) <= 0.01, okR = Math.abs(atR.D - 3.841458820694124) <= 0.01;
  return okApp && !okR ? "R limitation" : !okApp && okR ? "app defect" : "specification ambiguity";
}
let checks = null;
const getChecks = () => (checks = checks || runProfileComparison(E));

test("profile CI bounds agree with metafor confint() (corpus), every disagreement classed R limitation by the arbiter", () => {
  const f = getChecks().filter((c) => c.group === "corpus" && c.ref === "metafor" && c.pass === false && classify(c) !== "R limitation");
  assert.deepEqual(f.map((c) => `${c.id} app=${c.app} R=${c.r} ${c.note || ""}`), []);
});

test("profile CI bounds agree with the independent R profile (corpus)", () => {
  const f = getChecks().filter((c) => c.group === "corpus" && c.ref === "independent" && c.pass === false);
  assert.deepEqual(f.map((c) => `${c.id} app=${c.app} R=${c.r} ${c.note || ""}`), []);
});

test("edge cases E1, E2, E4: identified bounds agree, not-identified correlations get no CI", () => {
  const f = getChecks().filter((c) => c.group === "edge" && c.pass === false && classify(c) !== "R limitation");
  assert.deepEqual(f.map((c) => `${c.id} app=${c.app} R=${c.r} ${c.note || ""}`), []);
  const ni = getChecks().filter((c) => c.qty === "rho-not-identified" && c.id.startsWith("E4/"));
  assert.ok(ni.some((c) => c.id.includes("rho[0,2]") && c.pass === true));
});

test("denominator is non-trivial and enumerated", () => {
  const s = summarise(getChecks());
  const scored = Object.values(s).reduce((t, v) => t + v.pass + v.fail, 0);
  assert.ok(scored >= 100, JSON.stringify(s));
});
