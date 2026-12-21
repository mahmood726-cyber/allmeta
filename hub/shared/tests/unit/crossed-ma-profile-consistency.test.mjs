import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");
const { sets } = require("../../../../crossed-ma/validate/profile-limits-reference.json");
const fit = () => G.fit({ ...sets.g11, struct: "HCS", method: "REML" });

test("a recovered profile above the fitted likelihood invalidates the interval reference", () => {
  const f = fit();
  const recovered = f.profileLogLik(5, -0.7);
  assert.ok(recovered > f.logLik + 1e-6, "g11 must reproduce the better constrained fit");
  assert.equal(f.profileInterval(5).unreliable, true);
});

test("interval search itself detects a likelihood above the fitted maximum", () => {
  const f = fit();
  assert.equal(f.profileInterval(5).unreliable, true);
});

test("a later better profile invalidates earlier and subsequent intervals for the same fit", () => {
  const f = fit();
  const earlier = f.profileInterval(0);
  assert.equal(earlier.unreliable, false, "this search has not yet found the better maximum");
  assert.ok(f.profileLogLik(5, -0.7) > f.logLik + 1e-6);
  assert.equal(earlier.unreliable, true);
  assert.equal(JSON.parse(JSON.stringify(earlier)).unreliable, true);
  assert.equal(f.profileInterval(1).unreliable, true);
  assert.equal(fit().profileInterval(0).unreliable, false, "the flag must not leak to another fit");
});
