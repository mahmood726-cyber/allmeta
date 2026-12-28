"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../refined-tsa.js");
const rows = (s) => T.parseText(s);

test("REML compares positive maxima, not only the first stationary point and zero", () => {
  const r = T.analyse(rows("A,8,17,1,28\nB,254,1354,487,2096\nC,114,2899,242,4190"),
    { profile: "allmeta", outcome: "RR", mc: 0.5, randomAdj: "D2" });
  assert.ok(Math.abs(r.meta.tau2 - 1.599) < 0.001, String(r.meta.tau2));
  assert.equal(r.RIS, 178974);
});

test("MH risk difference uses raw effects and corrected weights, including cumulative looks", () => {
  const r = T.analyse(rows("A,0,20,6,20\nB,3,50,8,50\nC,0,15,4,15"),
    { profile: "allmeta", outcome: "RD", mc: -0.1, pC: 0.2, fixed: true });
  assert.ok(Math.abs(r.meta.fixed.est - (-0.1789272030651341)) < 1e-12);
  assert.equal(r.looks[0].estFixed, -0.3);
  assert.equal(r.looks.at(-1).estFixed, r.meta.fixed.est);
});

test("one-off analysis retains an observed look just below the terminal information", () => {
  const r = T.analyse(rows("A,90,500,100,500\nB,260,1400,280,1400\nC,1,50,25,50"),
    { profile: "allmeta", outcome: "RR", mc: 0.8, pC: 0.2, fixed: true });
  const last = r.looks.at(-1);
  assert.equal(r.RIS, 3878);
  assert.ok(last.timing >= 1 && last.timing < r.root);
  assert.ok(Number.isFinite(last.upper));
  assert.equal(last.decision, "efficacy");
  assert.ok(last.tsaFixed[1] < 0);
  assert.equal(r.bounds.at(-1).u, r.root);
});
