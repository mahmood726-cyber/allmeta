// Beats R: boundaries at looks that spend a tiny amount of alpha. RTSA 0.2.2 sets the boundary to 20 when the
// incremental spend is below 1e-9 and stops its boundary search at 1e-9 in absolute probability, so it is inaccurate
// at and after such looks. The page solves each boundary to 1e-13 in z and is checked against the independent exact
// reference (R recursive integration, itself checked against mvtnorm).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const T = require(path.join(__dirname, "..", "..", "shared", "refined-tsa.js"));
const O = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));
const arr = (x) => (Array.isArray(x) ? x : [x]);

test("page matches the exact reference where RTSA does not (tiny alpha spends)", () => {
  let tinyLooks = 0, rtsaWrong = 0;
  for (const pr of O.probes) {
    const p = pr.spec;
    if (p.futility !== "none" || pr.rtsa.error || !pr.exact || pr.exact.error) continue;
    const d = T.design({ timing: arr(p.timing), alpha: p.alpha, beta: p.beta, side: p.side, esAlpha: p.es_alpha, convention: "per-side", profile: "rtsa" });
    d.upper.forEach((b, k) => {
      if (!(d.alphaCumSide[k] <= 1e-8)) return;
      tinyLooks++;
      const ex = arr(pr.exact.upper)[k], rt = arr(pr.rtsa.upper)[k];
      assert.ok(Math.abs(b - ex) <= 1e-6, pr.id + " look " + (k + 1) + ": page " + b + " exact " + ex);
      if (!(Math.abs(rt - ex) <= 2e-5)) rtsaWrong++;
    });
  }
  assert.ok(tinyLooks >= 5, "probes contain tiny-spend looks: " + tinyLooks);
  assert.ok(rtsaWrong >= 1, "RTSA is outside 2e-5 of the exact reference at some of them: " + rtsaWrong);
});

test("the exact reference agrees with mvtnorm on the first looks (reference self-check)", () => {
  let n = 0;
  for (const pr of O.probes) {
    if (!pr.mvtnorm) continue;
    arr(pr.mvtnorm.cross).forEach((c, k) => { n++; assert.ok(Math.abs(c - arr(pr.mvtnorm.target)[k]) <= 1e-8, pr.id + " look " + (k + 1)); });
  }
  assert.ok(n > 50);
});
