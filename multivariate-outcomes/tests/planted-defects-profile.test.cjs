// Planted defects for the profile-likelihood CIs (protocol Amendment A7). Each pre-registered mutation is applied to
// the engine source in memory and the A7 comparison must fail at least one scored check. To keep the run short the
// mutants are compared on the fast datasets C1, C3, C5, C6 and E1, E2, E4 (the unmutated control uses the same set).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { runProfileComparison } = require("./compare-profile.cjs");

const SHARED = path.join(__dirname, "..", "..", "shared");
const SRC = fs.readFileSync(path.join(SHARED, "multivariate-outcomes.js"), "utf8");
const Stats = require(path.join(SHARED, "stats-qt.js"));
const ONLY = ["C1", "C3", "C5", "C6", "E1", "E2", "E4"];
// Detection counts failures against the independent R profile and the design checks only: the six app-vs-metafor
// disagreements on these fits are classed "R limitation" (profile-ci.test.cjs) and would make every mutant look detected.
const counted = (c) => c.ref === "independent" || c.design === true || c.id === "crash";

function load(src) {
  const mod = { exports: {} };
  const req = (p) => { if (/stats-qt/.test(p)) return Stats; throw new Error("unexpected require " + p); };
  new Function("module", "exports", "require", "globalThis", src)(mod, mod.exports, req, {});
  return mod.exports;
}
function mutate(from, to) {
  const n = SRC.split(from).length - 1;
  assert.equal(n, 1, `mutation anchor must occur exactly once: ${from}`);
  return SRC.replace(from, to);
}

const MUTATIONS = [
  ["P1 cut-off 1.96 instead of 3.841", "var PROFILE_CUT = 3.841458820694124;", "var PROFILE_CUT = 1.959963984540054;"],
  ["P2 nuisance parameters not re-optimised", "var reopt = opts._reoptimise !== false;", "var reopt = false;"],
  ["P3 ML profile under a REML label", "var remlP = fitRes.method === \"REML\";", "var remlP = false;"],
  ["P4 3.841 applied to the log-likelihood (7.68 on the deviance)", "var PROFILE_CUT = 3.841458820694124;", "var PROFILE_CUT = 2 * 3.841458820694124;"],
];

test("unmutated engine loaded the same way passes every scored profile check on the subset (control)", () => {
  const ch = runProfileComparison(load(SRC), { only: ONLY });
  assert.deepEqual(ch.filter((c) => c.pass === false && counted(c)).map((c) => c.id), []);
  assert.ok(ch.filter((c) => c.pass === true).length > 50);
});

let detected = 0;
for (const [name, from, to] of MUTATIONS) {
  test(`${name} is detected`, () => {
    let ch;
    try { ch = runProfileComparison(load(mutate(from, to)), { only: ONLY }); } catch (e) { ch = [{ pass: false, id: "crash", note: e.message }]; }
    const fails = ch.filter((c) => c.pass === false && counted(c));
    assert.ok(fails.length > 0, "mutation survived");
    detected++;
  });
}

test("detected / planted", () => {
  assert.equal(detected, MUTATIONS.length);
  assert.ok(MUTATIONS.length >= 4);
});
