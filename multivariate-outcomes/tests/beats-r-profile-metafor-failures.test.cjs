// Beats-R candidate 2 of Amendment A7: bounds where metafor's confint() search fails (warning, no bound) while the
// app returns a bound that the independent R profile (tests/oracle-profile.R) confirms. Every case is read from the
// committed fixture, so the claim holds only while the fixture shows the failure.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const E = require(path.join(__dirname, "..", "..", "shared", "multivariate-outcomes.js"));
const { ORACLE, PROF } = require("./compare-profile.cjs");

const cache = {};
function appProfile(id, m) {
  const key = id + "/" + m;
  if (!cache[key]) { const d = ORACLE.datasets[id]; cache[key] = E.profileCI(d, { method: m, fit: E.fit(d, { method: m }) }); }
  return cache[key];
}
// Every scored-by-design case where metafor returned no bound with a convergence warning.
function metaforFailures() {
  const out = [];
  for (const [id, byM] of Object.entries(PROF.datasets)) for (const [m, R] of Object.entries(byM)) {
    if (!R.metafor || !R.metafor.ok) continue;
    R.metafor.rho.forEach((r) => {
      for (const side of ["lb", "ub"]) {
        if ((r[side] === null || r[side] === undefined) && [].concat(r.warnings ?? []).some((w) => /Cannot obtain (lower|upper) bound/.test(w))) out.push({ id, m, a: r.a, b: r.b, side });
      }
    });
  }
  return out;
}

test("metafor confint() fails to return some correlation bounds (convergence warning) on the corpus", () => {
  const f = metaforFailures();
  assert.ok(f.length >= 1, "no metafor failure in the fixture: claim not made");
  assert.ok(f.some((x) => x.id === "C1" && x.m === "REML" && x.a === 1 && x.b === 2 && x.side === "lb"));
});

test("for each of those bounds the app returns a bound equal to the independent R profile", () => {
  const f = metaforFailures();
  for (const x of f) {
    const ind = PROF.datasets[x.id][x.m].independent.rho.find((r) => r.a === x.a && r.b === x.b);
    const app = appProfile(x.id, x.m).rho.find((r) => r.a === x.a && r.b === x.b);
    assert.ok(ind && ind[x.side], `${x.id}/${x.m} independent missing`);
    assert.ok(app && app[x.side], `${x.id}/${x.m} app missing`);
    assert.equal(!!app[x.side].boundary, !!ind[x.side].boundary, `${x.id}/${x.m} rho[${x.a},${x.b}].${x.side} boundary`);
    assert.ok(Math.abs(app[x.side].value - ind[x.side].value) <= 1e-3, `${x.id}/${x.m} rho[${x.a},${x.b}].${x.side}`);
  }
});

// A7 arbiter: at each bound where the app and metafor disagree beyond tolerance, the independent R profile deviance
// (tests/oracle-profile.R, MVO_ARBITER mode; fixture tests/fixtures/profile-arbiter.json) is evaluated at both values.
test("every app-vs-metafor bound disagreement is an R limitation: deviance 3.841 at the app's bound, not at metafor's", () => {
  const { runProfileComparison } = require("./compare-profile.cjs");
  const ARB = require("./fixtures/profile-arbiter.json").arbiter;
  const fails = runProfileComparison(E).filter((c) => c.ref === "metafor" && c.pass === false);
  assert.ok(fails.length >= 1, "no disagreement: claim not made");
  for (const c of fails) {
    const atR = ARB.find((x) => x.label === c.id + " @metafor"), atApp = ARB.find((x) => x.label === c.id + " @app");
    assert.ok(atR && atApp, "arbiter value missing for " + c.id);
    assert.ok(Math.abs(atR.x - c.r) < 1e-12 && Math.abs(atApp.x - c.app) < 1e-6, "arbiter evaluated at stale values for " + c.id);
    assert.ok(Math.abs(atApp.D - 3.841458820694124) <= 0.01, `${c.id}: app bound deviance ${atApp.D}`);
    assert.ok(Math.abs(atR.D - 3.841458820694124) > 0.01, `${c.id}: metafor bound deviance ${atR.D}`);
  }
});
