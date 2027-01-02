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
  // removed for the odds ratio (no MH weight) and in the RTSA profile; the allmeta RR keeps it (Codex review of 001b8026)
  const rows = R("All,10,10,10,10\nA,10,100,20,100");
  const r1 = T.analyse(rows, { outcome: "OR", mc: 0.8, profile: "allmeta", fixed: true });
  assert.deepEqual(r1.looks.map((l) => [l.study, l.n]), [["A", 200]]);
  const r2 = T.analyse(rows, { outcome: "OR", mc: 0.8, profile: "allmeta", fixed: true, RIS: 1000, R: 0.1 });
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

// Codex and agy reviews of #801 (342d2701)
test("risk-difference information size is the two-arm formula; RTSA's doubled one only in the RTSA profile", () => {
  const o = { outcome: "RD", mc: -0.1, pC: 0.2, p1: 0.1 };
  assert.equal(T.risFixed(o).NF, 526);
  assert.equal(T.risFixed({ ...o, profile: "rtsa" }).NF, 1051);      // RTSA::ris() 0.2.2
  const a = T.analyse(R("A,10,100,20,100"), { outcome: "RD", mc: -0.1, pC: 0.2, profile: "allmeta", fixed: true });
  assert.equal(a.RIS, 526);
});
test("a control risk outside 0 to 1 is refused for the risk difference", () => {
  for (const pC of [1.01, -0.01]) assert.throws(() => T.analyse(R("A,10,100,20,100"), { profile: "allmeta", fixed: true, outcome: "RD", pC, mc: pC > 1 ? -0.11 : 0.11 }), /between 0 and 1/);
});
test("the terminal look survives the 1% filter", () => {
  const r = T.analyse(R("A,10,100,20,100\nB,40,400,80,400\nC,5,45,10,50\nD,1,10,2,10"), { profile: "allmeta", fixed: true, mc: 0.8, RIS: 1000, R: 1.1 });
  assert.equal(r.bounds.at(-1).u, 1.1); assert.equal(r.bounds.at(-1).final, true);
  const L = r.looks.at(-1);
  assert.equal(L.n, 1115); assert.ok(Number.isFinite(L.upper)); assert.notEqual(L.decision, null); assert.ok(L.tsaFixed);
});
test("living update: looks, intervals and decisions use the boundaries that were kept", () => {
  const o = { profile: "allmeta", fixed: true, mc: 0.8, RIS: 1000, R: 1.1 };
  let st = T.livingStart(R("A,10,100,20,100\nB,40,400,80,400"), o);
  // make the kept boundary differ from a recomputation, and decisive
  st.history[0] = st.history[0].map((b) => b.index === 1 ? { ...b, upper: 99, lower: -99 } : b);
  const add = { study: "C", eI: 5, nI: 45, eC: 10, nC: 50 };
  st = T.livingAdd(st, add);
  assert.deepEqual(st.frozenOverrides, [1]);
  const L = st.result.looks[1], B = st.result.bounds.find((b) => b.index === 1);
  assert.equal(B.upper, 99); assert.equal(L.upper, 99); assert.equal(L.lower, -99);
  assert.equal(L.decision, "continue");
  assert.ok(Math.abs(L.tsaFixed[1] - (L.estFixed + 99 * L.seFixed)) < 1e-9);
});
test("living update keeps the trial order the design was locked with", () => {
  const rows = R("B,40,400,80,400\nA,10,100,20,100").map((r, i) => ({ ...r, order: 2 - i }));
  let st = T.livingStart(rows, { profile: "allmeta", fixed: true, mc: 0.8 });
  st = T.livingAdd(st, { study: "C", eI: 5, nI: 45, eC: 10, nC: 50 });
  assert.deepEqual(st.result.looks.map((l) => l.study), ["A", "B", "C"]);
});
test("the page's Add-trial handler calls only functions that exist", () => {
  const html = require("node:fs").readFileSync(require("node:path").join(__dirname, "../index.html"), "utf8");
  assert.doesNotMatch(html, /parseLine\(/);
});
test("a two-sided crossing opposite to the minimal relevant effect is flagged, not just called efficacy", () => {
  const o = { mc: 0.8, side: 2, profile: "allmeta", fixed: true };
  const harm = T.analyse(R("S1,80,100,40,100\nS2,180,300,100,300"), o);
  assert.deepEqual(harm.decision, { look: 1, decision: "efficacy", against: true });
  assert.equal(harm.looks[1].against, true);
  const ben = T.analyse(R("S1,40,100,80,100\nS2,100,300,180,300"), o);
  assert.equal(ben.decision.decision, "efficacy"); assert.equal(ben.decision.against, false);
});
test("when the tau^2 size cannot be computed, the note says the looks become fixed-effect", () => {
  // random-effects z = -2.012 is inside the boundary (2.048); the fixed-effect z = -2.118 used instead is outside
  const r = T.analyse(R("s1,171,389,88,185\ns2,88,227,133,274"), { mc: 0.75, profile: "allmeta" });
  assert.equal(r.risUsed, "fixed"); assert.ok(r.meta.tau2 > 0);
  assert.ok(r.notes.some((n) => /every look are fixed-effect/.test(n)));
});

// Codex review of 658fa4f5.
test("REML tau2 converges: 0 where metafor's REML optimum is 0 (it stopped at 0.1134 after 500 fixed-point steps)", () => {
  // R 4.6.0, metafor 5.2.1: rma(escalc("RR", ...), method = "REML", control = list(threshold = 1e-12)) gives tau2 4.5e-14
  const r = T.analyse(R("A,1,22,6,25\nB,2,21,4,110\nC,190,1227,56,320"), { outcome: "RR", mc: 0.8, profile: "allmeta", randomAdj: "D2" });
  const last = r.looks[r.looks.length - 1];
  assert.ok(last.tau2 < 1e-8, String(last.tau2));
  assert.ok(Math.abs(r.RIS - 5669) <= 1, String(r.RIS));
});

test("risk difference keeps a double-zero trial (metafor rma.mh RD -0.05; meta::metabin with 0.5 correction -0.0497512)", () => {
  const r = T.analyse(R("A,0,100,0,100\nB,10,100,20,100"), { outcome: "RD", mc: -0.1, pC: 0.2, profile: "allmeta", fixed: true });
  const last = r.looks[r.looks.length - 1];
  assert.equal(last.n, 400);
  // the page applies its 0.5 correction to a trial with a zero arm, as metabin(..., sm = "RD", method = "MH") does
  assert.ok(Math.abs(last.estFixed - -0.04975124378) < 1e-9, String(last.estFixed));
  assert.equal(r.removed.length, 0);
});

// Codex review of 001b8026.
test("REML tau2 is not an inferior local maximum: 0 where the restricted likelihood is higher there", () => {
  // R 4.6.0, metafor 5.2.1: rma(escalc("RR", ...), method = "REML") gives tau2 0 ("stuck at a local maximum ... Setting tau^2 = 0");
  // REML log-likelihood -4.754767 at 0 versus -4.851527 at 0.653686, the fixed point the page returned (RIS 85,451).
  const r = T.analyse(R("A,18,29,1,21\nB,16,22,31,44\nC,36,304,70,511\nD,1,44,1,66"), { outcome: "RR", mc: 0.8, profile: "allmeta", randomAdj: "D2" });
  const last = r.looks[r.looks.length - 1];
  assert.equal(last.tau2, 0);
  assert.ok(Math.abs(r.RIS - 5044) <= 1, String(r.RIS));
});

test("fixed-effect RR keeps a trial with every participant an event in both arms (meta::metabin MH RR 0.9475066)", () => {
  // R 4.6.0, meta 8.5: metabin(c(100, 80), c(100, 100), c(100, 90), c(100, 100), sm = "RR", method = "MH") keeps both trials
  // (0.5 added to the all-event trial's cells) and gives RR 0.9475066; metafor rma.mh, uncorrected, 0.9473684.
  // The page removed the trial: RR 0.8888889 from 200 participants.
  const r = T.analyse(R("A,100,100,100,100\nB,80,100,90,100"), { outcome: "RR", mc: 0.8, profile: "allmeta", fixed: true, RIS: 10000 });
  const last = r.looks[r.looks.length - 1];
  assert.equal(r.removed.length, 0);
  assert.equal(last.n, 400);
  assert.ok(Math.abs(Math.exp(last.estFixed) - 0.9475065617) < 1e-9, String(Math.exp(last.estFixed)));
  // the RTSA profile keeps RTSA 0.2.2's removal
  assert.equal(T.analyse(R("A,100,100,100,100\nB,80,100,90,100"), { outcome: "RR", mc: 0.8, profile: "rtsa", fixed: true, RIS: 10000 }).removed.length, 1);
});

// Codex review of c03490f5, two blockers. Fail-first on that head.
test("allmeta tau^2-adjusted RIS counts only the analysed trials (a removed double-zero RR trial adds nothing)", () => {
  const r = T.analyse(R("A,10,100,20,100\nB,40,100,20,100\nC,10,100,20,100\nZero,0,500,0,500"), { outcome: "RR", mc: 0.5, pC: 0.2, profile: "allmeta" });
  assert.equal(r.removed.length, 1); assert.equal(r.risUsed, "tau2");
  // 600 analysed + 11 further trials of 583 (independent REML + RIS formula in R)
  assert.equal(r.RIS, 7013);
  assert.ok(Math.abs(r.looks[2].upper - 6.700765669) < 1e-6, String(r.looks[2].upper));
});

test("living update: an added trial is a look even when it adds <= 1% of the RIS, and its crossing is reported", () => {
  let s = T.livingStart(R("A,77,500,100,500\nB,77,500,100,500"), { outcome: "RR", mc: 0.8, pC: 0.2, profile: "allmeta", fixed: true });
  assert.equal(s.result.RIS, 3878);
  const before = s.result.looks.map((l) => l.upper);
  s = T.livingAdd(s, R("C,1,18,10,18")[0]);
  const L = s.result.looks[2];
  assert.ok(Math.abs(L.upper - 2.805619636) < 1e-6, String(L.upper));
  assert.equal(L.decision, "efficacy"); assert.equal(s.result.decision.look, 2);
  assert.ok(Math.abs(Math.exp(L.tsaFixed[0]) - 0.5632363) < 1e-6 && Math.abs(Math.exp(L.tsaFixed[1]) - 0.9672399) < 1e-6, String(L.tsaFixed.map(Math.exp)));
  assert.deepEqual(s.result.looks.slice(0, 2).map((l) => l.upper), before);   // earlier looks keep their boundaries
});
