// Codex review of #816: profile CIs for SDs must not depend on the outcome's units. An absolute root tolerance
// (1e-10 floor) gave bounds of 0.5397e-10 / 6.913e-10 where the scale-free answer is 0.7098e-10 / 6.747e-10.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const E = require(path.join(__dirname, "..", "..", "shared", "multivariate-outcomes.js"));

function data(s) {
  const ys = [[-2, -2], [-2, 2], [2, -2], [2, 2]];
  return { outcomes: ["a", "b"], studies: ys.map((y, i) => ({ label: "s" + i, y: y.map((v) => v * s), S: [[s * s, 0], [0, s * s]] })) };
}

test("SD profile bounds scale with the data (1e-10, 1, 1e10)", () => {
  const ref = E.profileCI(data(1), { method: "REML" });
  assert.ok(ref.ok);
  for (const s of [1e-10, 1e10]) {
    const r = E.profileCI(data(s), { method: "REML" });
    assert.ok(r.ok);
    r.tau.forEach((t, j) => {
      for (const side of ["lb", "ub"]) {
        const want = ref.tau[j][side].value, got = t[side].value / s;
        assert.ok(Math.abs(got - want) <= 1e-6 * want, `scale ${s} tau${j} ${side}: ${got} vs ${want}`);
      }
    });
  }
  assert.ok(Math.abs(ref.tau[0].lb.value - 0.7098317) < 1e-6 && Math.abs(ref.tau[0].ub.value - 6.746595) < 1e-5);
});
