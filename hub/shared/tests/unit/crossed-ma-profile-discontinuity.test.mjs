import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");
const { sets } = require("../../../../crossed-ma/validate/profile-limits-reference.json");
const cut = 3.841458820694124 / 2;

test("g43 with vi scaled by 0.7: a finite profile jump cannot yield a reliable interval", () => {
  const d = sets.g43;
  const f = G.fit({ ...d, vi: d.vi.map(v => v * 0.7), struct: "HCS", method: "REML" });
  const ci = f.profileInterval(4);
  const residuals = [ci.lower, ci.upper].map(x => f.logLik - f.profileLogLik(4, x) - cut);
  assert.ok(residuals.every(Number.isFinite), "the failure involves finite likelihoods");
  assert.ok(Math.abs(residuals[0]) > 0.1, "reproduce the branch jump at the lower endpoint");
  assert.ok(Math.abs(residuals[1]) < 1e-6, "the upper endpoint is a genuine crossing");
  assert.equal(ci.referenceInvalid, false, "no candidate exceeded the fitted maximum");
  assert.equal(ci.unreliable, true, "a narrow parameter bracket does not establish a likelihood crossing");
  assert.equal(ci.endpointMismatch, true);
  assert.equal(JSON.parse(JSON.stringify(ci)).unreliable, true);
});
