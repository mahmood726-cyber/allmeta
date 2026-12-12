// Engine properties that need no R fixture: design equations, conventions, refusals, living updates.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const T = require(path.join(__dirname, "..", "..", "shared", "refined-tsa.js"));

const LEE = [[3, 25, 12, 25], [11, 30, 19, 30], [9, 23, 10, 23], [11, 18, 12, 18], [1, 30, 1, 30], [1, 30, 13, 30],
  [69, 122, 80, 122], [9, 20, 7, 20], [7, 44, 16, 39], [18, 100, 20, 100], [4, 47, 6, 47], [28, 110, 25, 111],
  [5, 50, 18, 50], [32, 135, 31, 139], [24, 40, 71, 80], [16, 50, 53, 88]].map((r, i) => ({ study: "T" + (i + 1), eI: r[0], nI: r[1], eC: r[2], nC: r[3] }));

test("design without futility: type I error = alpha and power = 1 - beta (defining equations)", () => {
  for (const conv of ["per-side", "total"]) {
    const d = T.design({ timing: [0.2, 0.5, 0.75, 1], alpha: 0.05, beta: 0.1, side: 2, convention: conv });
    assert.ok(Math.abs(d.typeI - 0.05) < 1e-9, conv + " type I " + d.typeI);
    assert.ok(Math.abs(d.power - 0.9) < 1e-9, conv + " power " + d.power);
  }
});

test("per-side and total conventions differ before t = 1 and agree for one look and for one-sided designs", () => {
  const a = T.design({ timing: [0.5, 1], alpha: 0.05, beta: 0.1, side: 2, convention: "per-side" });
  const b = T.design({ timing: [0.5, 1], alpha: 0.05, beta: 0.1, side: 2, convention: "total" });
  assert.ok(Math.abs(a.upper[0] - b.upper[0]) > 1e-3);
  const c = T.design({ timing: [1], alpha: 0.05, beta: 0.1, side: 2, convention: "per-side" });
  const d = T.design({ timing: [1], alpha: 0.05, beta: 0.1, side: 2, convention: "total" });
  assert.ok(Math.abs(c.upper[0] - 1.959963984540054) < 1e-10 && Math.abs(d.upper[0] - c.upper[0]) < 1e-12);
  const e = T.design({ timing: [0.5, 1], alpha: 0.025, beta: 0.1, side: 1, convention: "per-side" });
  const f = T.design({ timing: [0.5, 1], alpha: 0.025, beta: 0.1, side: 1, convention: "total" });
  assert.deepEqual(e.upper, f.upper);
});

test("binding futility: type I error equals alpha with the futility region enforced; bounds meet at the end", () => {
  const d1 = T.design({ timing: [1 / 3, 2 / 3, 1], alpha: 0.025, beta: 0.1, side: 1, futility: "binding" });
  assert.ok(Math.abs(d1.typeI - 0.025) < 1e-8, "one-sided type I " + d1.typeI);
  assert.ok(Math.abs(d1.upper[2] - d1.futUpper[2]) < 1e-8);
  const nb = T.design({ timing: [1 / 3, 2 / 3, 1], alpha: 0.025, beta: 0.1, side: 1, futility: "non-binding" });
  assert.ok(d1.upper[2] < nb.upper[2], "binding efficacy bound is lower than non-binding");
  const d2 = T.design({ timing: [1 / 3, 2 / 3, 1], alpha: 0.05, beta: 0.1, side: 2, futility: "binding", convention: "per-side" });
  assert.ok(Math.abs(d2.typeI - 0.05) < 1e-8, "two-sided type I " + d2.typeI);
});

test("refusals with a reason instead of a number", () => {
  assert.throws(() => T.analyse([], { mc: 0.8 }), /no studies/);
  assert.throws(() => T.analyse([{ eI: 0, nI: 10, eC: 0, nC: 10 }], { mc: 0.8 }), /no study has events/);
  assert.throws(() => T.analyse(LEE, { mc: -1 }), /positive/);
  assert.throws(() => T.risFixed({ outcome: "RR", mc: 0.8, pC: 1.2 }), /pC/);
  const mt = T.minTrial({ outcome: "RR", mc: 0.8, pC: 0.1, tau2: 0, profile: "allmeta" });
  assert.match(mt.refused, /tau\^2 = 0/);
});

test("prediction interval: t with k-1 df, undefined for k = 1", () => {
  const p1 = T.metaPrepare(LEE.slice(0, 1), { outcome: "RR" });
  assert.equal(T.synthesize(p1, { re: "REML", profile: "allmeta" }).pi, null);
  const p = T.metaPrepare(LEE, { outcome: "RR" }), s = T.synthesize(p, { re: "REML", profile: "allmeta" });
  const q = T.qt(0.975, 15);
  assert.ok(Math.abs(q - 2.131449545559323) < 1e-12);
  const half = q * Math.sqrt(s.tau2 + s.random.var);
  assert.ok(Math.abs(s.pi.hi - s.pi.lo - 2 * half) < 1e-12);
  assert.ok(s.pi.lo < s.random.lo && s.pi.hi > s.random.hi, "PI wider than CI");
});

test("living update: adding a trial keeps every earlier boundary", () => {
  const o = { outcome: "RR", mc: 0.8, profile: "rtsa", convention: "per-side", randomAdj: "D2" };
  let st = T.livingStart(LEE.slice(0, 10), o);
  const before = st.result.bounds.filter((b) => b.index !== null).map((b) => [b.index, b.upper]);
  st = T.livingAdd(st, LEE[10]);
  st = T.livingAdd(st, LEE[11]);
  const after = st.result.bounds.filter((b) => b.index !== null);
  for (const [i, u] of before) {
    const nb = after.find((b) => b.index === i);
    assert.ok(nb, "look " + i + " kept");
    assert.equal(nb.upper, u, "look " + i + " boundary unchanged");
  }
  assert.equal(st.result.RIS, st.opts.RIS);
  assert.deepEqual(st.frozenOverrides, []);
});

test("the efficacy boundary at a look depends only on earlier looks (Lan-DeMets)", () => {
  const a = T.analysisBounds({ u: [0.2, 0.5, 1.0], R: 1.0, alpha: 0.05, side: 2, convention: "per-side" });
  const b = T.analysisBounds({ u: [0.2, 0.5, 0.7, 1.0], R: 1.0, alpha: 0.05, side: 2, convention: "per-side" });
  assert.equal(a.upper[0], b.upper[0]);
  assert.equal(a.upper[1], b.upper[1]);
});

test("living update: an added trial just short of the terminal point is still a look (Codex #801, 03f4b236)", () => {
  // Locked RIS 3,878, R 1.0118; C brings the information to 3,900 (1.0057). The page dropped C's look in favour of
  // the terminal look, so C had no boundary and no decision. Reference boundary 2.081494691 by independent R integration.
  const o = { outcome: "RR", mc: 0.8, pC: 0.2, profile: "allmeta", fixed: true };
  let st = T.livingStart([{ study: "A", eI: 90, nI: 500, eC: 100, nC: 500 }, { study: "B", eI: 260, nI: 1400, eC: 280, nC: 1400 }], o);
  assert.equal(st.result.RIS, 3878);
  st = T.livingAdd(st, { study: "C", eI: 1, nI: 50, eC: 25, nC: 50 });
  const c = st.result.looks[2];
  assert.ok(c.upper != null && Math.abs(c.upper - 2.081494691) < 1e-6, "boundary at C: " + c.upper);
  assert.ok(Math.abs(c.z + 2.175633343) < 1e-8);
});

test("allmeta tau2 RIS counts the participants, not the continuity-correction pseudo-counts (Codex #801, 03f4b236)", () => {
  // R: tau2 3.284876208454 asks for 70 further trials of 758 = 53,060; plus the 600 participants analysed = 53,660.
  const r = T.analyse([{ study: "A", eI: 0, nI: 100, eC: 20, nC: 100 }, { study: "B", eI: 40, nI: 100, eC: 20, nC: 100 },
    { study: "C", eI: 10, nI: 100, eC: 20, nC: 100 }], { outcome: "RR", mc: 0.5, pC: 0.2, profile: "allmeta" });
  assert.equal(r.RIS, 53660);
});

test("allmeta: the observed control risk uses the counts as entered when a trial is removed (Codex #801, e5d6e960)", () => {
  // A and B have 2 control events in 50 participants: pC 2/50 = 0.04. With the double-zero trial removed the page used
  // the continuity-corrected counts (2.5/51 = 0.0490) and gave RIS 2,478. R, two-arm formula at pC 0.04, RR 0.5: 3,058.
  const A = { study: "A", eI: 0, nI: 25, eC: 1, nC: 25 }, B = { study: "B", eI: 1, nI: 25, eC: 1, nC: 25 };
  const o = { outcome: "RR", mc: 0.5, profile: "allmeta", fixed: true };
  const two = T.analyse([A, B], o);
  const three = T.analyse([A, B, { study: "Zero", eI: 0, nI: 50, eC: 0, nC: 50 }], o);
  assert.equal(two.RIS, 3058);
  assert.equal(three.ris.pC, 0.04);
  assert.equal(three.RIS, 3058);
});
