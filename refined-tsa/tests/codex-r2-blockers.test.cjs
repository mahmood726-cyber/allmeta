// Codex review of #801 (c9c4b397), six blockers. Fail-first on that head.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const T = require(path.join(__dirname, "..", "..", "shared", "refined-tsa.js"));
const R = (s) => s.trim().split("\n").map((l) => { const [a, b, c, d, e] = l.split(","); return { study: a, eI: +b, nI: +c, eC: +d, nC: +e }; });

test("risk-difference analysis runs: p1 = pC + mc is supplied to the RIS", () => {
  const r = T.analyse([{ study: "A", eI: 10, nI: 100, eC: 20, nC: 100 }], { outcome: "RD", mc: -0.1, profile: "allmeta", fixed: true });
  assert.ok(r.RIS > 0 && Number.isFinite(r.RIS));
});

test("MH RD variance is the Greenland-Robins variance (0.0025 for 10/100 vs 20/100), as metafor rma.mh", () => {
  const v = T.metaPrepare([{ study: "A", eI: 10, nI: 100, eC: 20, nC: 100 }], { outcome: "RD" }).mhVar;
  assert.ok(Math.abs(v - 0.0025) < 1e-15, String(v));
  // two studies: sum (a b n0^3 + c d n1^3)/(n1 n0 N^2) / (sum n1 n0/N)^2, written out
  const rows = [{ eI: 3, nI: 40, eC: 7, nC: 50 }, { eI: 12, nI: 120, eC: 9, nC: 80 }];
  const num = rows.reduce((s, r) => { const a = r.eI, b = r.nI - r.eI, c = r.eC, d = r.nC - r.eC, N = r.nI + r.nC; return s + (a * b * r.nC ** 3 + c * d * r.nI ** 3) / (r.nI * r.nC * N * N); }, 0);
  const den = rows.reduce((s, r) => s + r.nI * r.nC / (r.nI + r.nC), 0) ** 2;
  assert.ok(Math.abs(T.metaPrepare(rows.map((r, i) => Object.assign({ study: "s" + i }, r)), { outcome: "RD" }).mhVar - num / den) < 1e-15);
});

test("a removed all-event study does not shift labels or participants", () => {
  const rows = R("All,10,10,10,10\nA,10,100,20,100");
  const r1 = T.analyse(rows, { mc: 0.8, profile: "allmeta", fixed: true });
  assert.deepEqual(r1.looks.map((l) => [l.study, l.n]), [["A", 200]]);
  const r2 = T.analyse(rows, { mc: 0.8, profile: "allmeta", fixed: true, RIS: 1000, R: 0.1 });
  assert.deepEqual(r2.looks.map((l) => [l.study, l.n]), [["A", 200]]);
});

test("one-sided efficacy is oriented to the alternative (reduction tested with -z)", () => {
  const ben = T.analyse(R("S1,5,100,40,100\nS2,5,100,40,100"), { mc: 0.8, side: 1, profile: "allmeta", fixed: true });
  assert.equal(ben.looks[1].decision, "efficacy");
  const harm = T.analyse(R("S1,80,100,40,100\nS2,80,100,40,100"), { mc: 0.8, side: 1, profile: "allmeta", fixed: true });
  assert.ok(harm.looks.every((l) => l.decision !== "efficacy"));
});

test("living update keeps the first analysis's effective model: historical z unchanged", () => {
  let st = T.livingStart(R("A,10,100,20,100\nB,18,100,20,100\nC,13,100,20,100"), { mc: 0.8, profile: "allmeta", randomAdj: "D2" });
  const before = st.result.looks.map((l) => [l.z, l.est]);
  st = T.livingAdd(st, { study: "D", eI: 14, nI: 100, eC: 20, nC: 100 });
  before.forEach(([z, est], j) => { assert.equal(st.result.looks[j].z, z); assert.equal(st.result.looks[j].est, est); });
});

test("a blank count is refused, not read as 0 events", () => {
  assert.throws(() => T.parseText("A, , 100, 20, 100"), /row 1: the four counts must be numbers/);
  assert.deepEqual(T.parseText("Smith, 2001, 3, 100, 5, 100"), [{ study: "Smith,2001", eI: 3, nI: 100, eC: 5, nC: 100 }]);
});
