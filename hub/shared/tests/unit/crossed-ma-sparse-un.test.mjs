// Synthetic c0 fixture plus a disconnected fourth level. References reproduced with
// R 4.6.0 / metafor 5.2.1: rma.mv(y, v, random=~i|o, struct="UN", method="REML").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");
const rows = readFileSync(new URL("../../../../crossed-ma/validate/cs-cases/c0.csv", import.meta.url), "utf8")
  .trim().split(/\r?\n/).slice(1).map(row => row.split(","));
rows.push([-.2, .1, 4, "separate1"], [.2, .1, 4, "separate2"]);
const input = { yi: rows.map(r => +r[0]), vi: rows.map(r => +r[1]),
  inner: rows.map(r => r[2]), outer: rows.map(r => r[3]), struct: "UN", method: "REML", fixed: "intercept" };
const f = G.fit(input);

for (const [name, actual, expected] of [
  ["log-likelihood", f.logLik, 1.3429814497895487],
  ["pooled effect", f.beta[0], -.03608102539562821],
  ["pooled-effect SE", f.se[0], .03582929667468061],
  ["AIC", f.AIC, 13.314037100420903],
]) {
  test(`sparse UN preserves default metafor ${name}`, () => {
    assert.equal(f.converged, true);
    assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} vs ${expected}`);
  });
}

test("sparse UN counts observed covariance parameters and reports missing pairs as zero", () => {
  assert.equal(f.parms, 8);
  for (const i of [0, 1, 2]) {
    assert.equal(f.G[i][3], 0);
    assert.equal(f.R[i][3], 0);
  }
});
