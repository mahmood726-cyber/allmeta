// Synthetic HCS fixture from the adversarial review of PR #1186 (case 29).
// The main fit converges, but a profile fallback at the former lower limit does not.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");
const input = {
  yi: [.2849, -.2216, -.0977, -.0264, -.5127, -.3449, -.0961, -.3232,
    -.3254, -.0807, .0143, -.0487, .767, .0032, -.3255, -.1824,
    .1224, .9593, -.3874, -.5082, .0137, -.3867, -.2304, .7333,
    -.8822, .1611, -.1554, .3819, .4623, -.1148, .0841, -.1438],
  vi: [.0137, .0539, .0734, .0774, .0529, .0407, .0626, .0437,
    .0877, .0619, .0712, .0125, .0246, .0847, .0272, .0118,
    .0814, .0704, .0822, .0675, .0309, .0449, .087, .0719,
    .0282, .0659, .0252, .0114, .018, .0747, .0517, .0706],
  inner: Array.from({ length: 32 }, (_, i) => String(i % 4)),
  outer: Array.from({ length: 32 }, (_, i) => String(Math.floor(i / 4))),
  struct: "HCS", method: "REML",
};
const f = G.fit(input);
const idx = f.params.findIndex(p => p.kind === "rho");
const ci = f.profileInterval(idx);
const cut = 1.920729410347062; // qchisq(.95, 1) / 2

test("HCS profile flags failed nuisance convergence even when the main fit converged", () => {
  assert.equal(f.converged, true);
  assert.equal(ci.unreliable, true);
});

test("HCS profile does not report an optimizer discontinuity as a lower limit", () => {
  assert.ok(Number.isNaN(ci.lower), `unconverged lower limit must be unavailable, got ${ci.lower}`);
  assert.equal(ci.lowerAtBound, false);
});

test("HCS profile retains the independently converged upper limit", () => {
  assert.ok(Number.isFinite(ci.upper));
  assert.ok(Math.abs(f.logLik - f.profileLogLik(idx, ci.upper) - cut) < 1e-6);
});

test("HCS profileLogLik does not expose an unconverged fallback as a profile likelihood", () => {
  // Before the fix this returned a finite likelihood with drop 3.0275964595,
  // despite a scaled gradient near 22.98 and a required drop of only 1.9207294103.
  assert.ok(Number.isNaN(f.profileLogLik(idx, -0.9659213786274776)));
});
