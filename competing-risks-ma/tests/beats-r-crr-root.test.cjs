// A3 finding: the app's log sHR solves cmprsk::crr's own estimating equation (crr's score at the app estimate
// < 1e-12), whereas crr stops when the log-likelihood stops changing: with default settings its estimate is up to
// ~1.6e-5 from the root, and with gtol = 1e-12 up to ~1e-7. Practically negligible; claimed as numerical precision only.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { oracle } = require("./compare.cjs");
const root = require("./fixtures/oracle-root.json");
const app = require("./fixtures/app-shr.json");
const api = require("../../shared/competing-risks-ma.js");

test("crr's score at the app estimate is ~0 for every study; crr's own estimate is further from the root", () => {
  let maxScore = 0, maxDefault = 0, maxTight = 0, n = 0;
  for (const r of root.rows) {
    maxScore = Math.max(maxScore, Math.abs(r.score_at_app));
    const s = oracle.sets.find((x) => x.id === r.set);
    const i = s.per_study.findIndex((p) => p.label === r.label);
    const ps = s.per_study[i];
    const now = api.fineGray(s.studies[i]);
    assert.ok(Math.abs(now.coef - r.b_app) < 1e-12, "fixture app-shr.json is current");
    if (ps.crr.converged) maxDefault = Math.max(maxDefault, Math.abs(ps.crr.coef - r.b_app));
    if (ps.crr.tight) maxTight = Math.max(maxTight, Math.abs(ps.crr.tight.coef - r.b_app));
    n++;
  }
  console.log(`  ${n} studies: max |crr score at app b| ${maxScore.toExponential(2)}; max |b_crr - b_app| default ${maxDefault.toExponential(2)}, gtol 1e-12 ${maxTight.toExponential(2)}`);
  assert.ok(maxScore < 1e-12);
  assert.ok(maxDefault > 1e-6);
  assert.strictEqual(app.length, root.rows.length);
});
