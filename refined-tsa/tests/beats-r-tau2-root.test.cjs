// Beats R: RTSA 0.2.2's tau^2-adjusted information size takes minTrial = ceiling(root of trials / (z^2/mc^2) = tau^2).
// When the root is an integer (including tau^2 = 0, root 0) the first column needs infinitely many participants per
// trial and RTSA reports Inf / NaN there -- the column RTSA() uses as the RIS of a prospective design. The page
// (allmeta conventions) uses the smallest integer strictly above the root, so every column is finite and meets the
// requirement, and it refuses tau^2 = 0 with a reason (no heterogeneity to adjust for).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const T = require(path.join(__dirname, "..", "..", "shared", "refined-tsa.js"));
const O = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));
const probe = (id) => O.ris.find((r) => r.id === id);

function meets(p, k, n) {   // k trials of n participants give random-effects information >= requirement
  const zs = T.qnorm(1 - 0.05 / 2) + T.qnorm(1 - 0.1), zz = zs * zs / Math.log(p.mc) ** 2;
  const pI = p.pC * p.mc, v = p.outcome === "RR" ? 1 / p.pC + 1 / pI - 2 : NaN;
  return k / (2 * v / n + p.tau2) >= zz * (1 - 1e-12);
}

test("integer root (R08): RTSA's first column is Inf/NaN, the page's first column is finite and sufficient", () => {
  const p = probe("R08");
  assert.ok(Math.abs(p.exact_root - 3) < 1e-9);
  assert.equal(p.minTrial, 3);
  assert.equal(p.nPax[1], null, "RTSA participants per trial at 3 trials is not finite");
  assert.equal(p.nPax[2], null, "RTSA total at 3 trials is not finite");
  const s = p.spec, mt = T.minTrial({ outcome: s.outcome, mc: s.mc, pC: s.pC, tau2: s.tau2, profile: "allmeta" });
  assert.equal(mt.minTrial, 4);
  assert.ok(Number.isFinite(mt.perTrial[0]) && mt.perTrial[0] > 0);
  assert.equal(mt.perTrial[0], p.nPax[4], "same as RTSA's second column (4 trials)");
  assert.ok(meets(s, 4, mt.perTrial[0]) && !meets(s, 4, mt.perTrial[0] - 1));
});

test("tau^2 = 0 (R07): RTSA returns minTrial 0 and NaN; the page refuses with a reason", () => {
  const p = probe("R07");
  assert.equal(p.minTrial, 0);
  assert.equal(p.nPax[2], null);
  const s = p.spec, mt = T.minTrial({ outcome: s.outcome, mc: s.mc, pC: s.pC, tau2: 0, profile: "allmeta" });
  assert.match(mt.refused, /tau\^2 = 0/);
});

test("non-integer roots: the page agrees with RTSA", () => {
  for (const id of ["R01", "R02", "R03", "R09", "R12"]) {
    const p = probe(id), s = p.spec;
    const mt = T.minTrial({ outcome: s.outcome, mc: s.mc, pC: s.pC, tau2: s.tau2, side: s.side ?? 2, alpha: s.alpha ?? 0.05, profile: "allmeta" });
    assert.equal(mt.minTrial, p.minTrial, id);
    for (let c = 0; c < 4; c++) assert.equal(mt.perTrial[c], p.nPax[c * 3 + 1], id + " column " + (c + 1));
  }
});
