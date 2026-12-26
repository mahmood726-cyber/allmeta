// beta-binomial-ma: refusals where aod::betabin and glmmTMB return a number.
//   node --test beta-binomial-ma/tests/beats-r-refusals.test.cjs
//
// On these inputs the log odds ratio has no finite MLE (separation), carries no information (no events at all),
// or the likelihood is undefined (a non-integer count). aod 1.3.3 and glmmTMB 1.1.15.2 (default calls, see
// tests/oracle.R) return a numeric log OR on every one; on ref_sep_all aod does so with convergence code 0 and no
// warning at all (b1 = 25.7). The app refuses each with a stated reason. Values from tests/fixtures/oracle.json.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const E = require("../../shared/beta-binomial-ma.js");
const L = require("./compare-lib.cjs");

const CASES = {
  ref_no_events: /No events in any arm/,
  ref_sep_T: /Zero events in every treatment arm/,
  ref_sep_all: /Every treatment participant had the event/,
  ref_nonint: /not a whole number/,
};
for (const [name, re] of Object.entries(CASES)) {
  test("R returns a log OR, the app refuses with a reason: " + name, () => {
    const r = L.ORACLE.refusals[name];
    assert.ok(typeof r.aod.b1 === "number" && isFinite(r.aod.b1), "aod returned a number");
    assert.ok(typeof r.tmb.b1 === "number" && isFinite(r.tmb.b1), "glmmTMB returned a number");
    const f = E.fit(L.rows(L.ORACLE.cases[name]));
    assert.strictEqual(f.ok, false);
    assert.match(f.error, re);
    assert.strictEqual(f.theta, undefined);
  });
}

test("aod is silent on ref_sep_all: code 0, no warning, b1 > 20", () => {
  const a = L.ORACLE.refusals.ref_sep_all.aod;
  assert.strictEqual(a.code, 0);
  assert.deepStrictEqual(a.warnings, []);
  assert.ok(a.b1 > 20);
});
