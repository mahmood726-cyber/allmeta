// B10 beyond-R: target-value sensitivity and extrapolation warning for nmi (shared/nmi-sensitivity.js).
//   node --test tests/b10_nmi_sensitivity.test.cjs
// Fail-first: written before the module existed (require of ../shared/nmi-sensitivity.js failed).
// The authors' R scripts evaluate the network at ONE target value. This module adds, on top of the unchanged nmi.js:
//  (1) a curve of interpolated effects and CIs over the modifier range, each point exactly a direct NMI.fit call;
//  (2) the modifier value at which the best treatment changes (bisection), verified here by a second method;
//  (3) an extrapolation warning (target outside the observed range of study-level modifier values, % of range).
// No R is run here: this is a capability, not a parity claim against any R implementation.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const NMI = require("../shared/nmi.js");
const S = require("../shared/nmi-sensitivity.js");

// The page's demo network, in the page's format (two subgroup points per study, one modifier).
const DEMO = [
  ["TRIAL-1", "A", "B", 0, 0.30, 0.44, 1, 1.30, 0.22], ["TRIAL-2", "A", "B", 0, 0.42, 0.46, 1, 1.24, 0.24],
  ["TRIAL-3", "A", "C", 0, 0.55, 0.22, 1, 2.05, 0.44], ["TRIAL-4", "A", "C", 0, 0.48, 0.24, 1, 2.12, 0.46],
].map(([study, t1, t2, xa, ea, sa, xb, eb, sb]) => ({ study, t1, t2, X: [[xa], [xb]], TE: [ea, eb], se: [sa, sb] }));
const FIT = { ref: "A", model: "fe", cov: "independent", alpha: 0.05, points: "subgroups" };

test("observed range is the min and max of every study's modifier values", () => {
  const r = S.observedRange(DEMO);
  assert.equal(r.lo, 0); assert.equal(r.hi, 1); assert.equal(r.width, 1);
  const r2 = S.observedRange([{ study: "s", t1: "A", t2: "B", X: [[0.2], [0.7]], TE: [0, 1], se: [1, 1] },
    { study: "t", t1: "A", t2: "B", X: [[0.1], [0.5]], TE: [0, 1], se: [1, 1] }]);
  assert.deepEqual([r2.lo, r2.hi], [0.1, 0.7]);
});

test("extrapolation: inside is not flagged; outside gives side, distance and % of the observed range", () => {
  const studies = [{ study: "s", t1: "A", t2: "B", X: [[0.2], [0.6]], TE: [0, 1], se: [1, 1] },
    { study: "t", t1: "A", t2: "C", X: [[0.4], [0.8]], TE: [0, 1], se: [1, 1] }];   // observed [0.2, 0.8], width 0.6
  const inside = S.extrapolation(studies, 0.5);
  assert.equal(inside.outside, false); assert.equal(inside.pctOfRange, 0); assert.equal(inside.message, null);
  assert.equal(S.extrapolation(studies, 0.2).outside, false);        // the boundary itself is observed
  assert.equal(S.extrapolation(studies, 0.8).outside, false);
  const hi = S.extrapolation(studies, 1.1);                          // 0.3 beyond the top = 50% of the width
  assert.equal(hi.outside, true); assert.equal(hi.side, "above");
  assert.ok(Math.abs(hi.distance - 0.3) < 1e-12 && Math.abs(hi.pctOfRange - 50) < 1e-9);
  assert.match(hi.message, /outside/i); assert.match(hi.message, /50%/);
  const lo = S.extrapolation(studies, -0.1);                         // 0.3 below the bottom
  assert.equal(lo.side, "below"); assert.ok(Math.abs(lo.pctOfRange - 50) < 1e-9);
  // studies whose own two levels do not bracket x*: s [0.2,0.6] and t [0.4,0.8] at x = 0.7 -> only s is extrapolated
  const per = S.extrapolation(studies, 0.7);
  assert.equal(per.outside, false); assert.deepEqual(per.studiesOutside, ["s"]);
});

test("extrapolation refuses a range of zero width instead of dividing by it", () => {
  const e = S.extrapolation([{ study: "s", t1: "A", t2: "B", X: [[0.5], [0.5]], TE: [0, 1], se: [1, 1] }], 0.9);
  assert.equal(e.pctOfRange, null); assert.equal(e.outside, true); assert.match(e.message, /no spread|single/i);
});

test("curve points are exactly the direct nmi.fit values at those modifier values", () => {
  const c = S.curve(DEMO, Object.assign({ from: -0.5, to: 1.5, steps: 40 }, FIT));
  assert.equal(c.ok, true); assert.equal(c.points.length, 41);
  let n = 0;
  c.points.forEach((p) => {
    const direct = NMI.fit(DEMO, [p.x], FIT);
    assert.equal(p.ok, true);
    assert.equal(p.contrasts.length, direct.contrasts.length);
    direct.contrasts.forEach((d, i) => {
      for (const k of ["est", "se", "lo", "hi"]) { assert.equal(p.contrasts[i][k], d[k]); n++; }   // exact, ===
      assert.equal(p.contrasts[i].from, d.from); assert.equal(p.contrasts[i].to, d.to);
    });
  });
  assert.ok(n >= 41 * 12);
  // the grid hits its end points exactly
  assert.equal(c.points[0].x, -0.5); assert.equal(c.points[40].x, 1.5);
  // and the extrapolation flag on each point agrees with the standalone function
  c.points.forEach((p) => assert.equal(p.extrapolation.outside, p.x < 0 || p.x > 1));
});

test("the vs-reference effects on the curve are the d of the fit, and the leader follows 'higher is better'", () => {
  const c = S.curve(DEMO, Object.assign({ from: 0, to: 1, steps: 10 }, FIT));
  c.points.forEach((p) => {
    const direct = NMI.fit(DEMO, [p.x], FIT);
    const dB = direct.d[direct.nonref.indexOf("B")], dC = direct.d[direct.nonref.indexOf("C")];
    const vr = Object.fromEntries(p.vsRef.map((r) => [r.treat, r]));
    assert.equal(vr.A.est, 0); assert.equal(vr.B.est, dB); assert.equal(vr.C.est, dC);
    const best = [["A", 0], ["B", dB], ["C", dC]].sort((a, b) => b[1] - a[1])[0][0];
    assert.equal(p.leader, best);
  });
  const low = S.curve(DEMO, Object.assign({ from: 0, to: 1, steps: 10, lowerIsBetter: true }, FIT));
  low.points.forEach((p) => { const m = Math.min.apply(null, p.vsRef.map((r) => r.est)); assert.equal(p.vsRef.find((r) => r.treat === p.leader).est, m); });
});

// Second method for the tipping value: Brent-free secant/regula-falsi (Illinois) on the pair difference d_a - d_b, which
// shares no code with the module's bisection on the leader identity.
function illinois(f, a, b) {
  let fa = f(a), fb = f(b), side = 0, c = a;
  for (let i = 0; i < 500; i++) {
    c = (fa * b - fb * a) / (fa - fb); const fc = f(c);
    if (Math.abs(fc) < 1e-14) break;
    if (fc * fb > 0) { b = c; fb = fc; if (side === -1) fa /= 2; side = -1; }
    else { a = c; fa = fc; if (side === 1) fb /= 2; side = 1; }
  }
  return c;
}
function dOf(fit, t) { return t === fit.refTreat ? 0 : fit.d[fit.nonref.indexOf(t)]; }

test("tipping value: bisection result equals an independent root of d_B - d_C, and the best treatment flips across it", () => {
  const t = S.tipping(DEMO, Object.assign({ from: -0.5, to: 1.5, steps: 200 }, FIT));
  assert.equal(t.ok, true);
  assert.ok(t.tips.length >= 1, "the demo network was built so that B and C swap order inside the range");
  t.tips.forEach((tip) => {
    const f = (x) => { const fit = NMI.fit(DEMO, [x], FIT); return dOf(fit, tip.from) - dOf(fit, tip.to); };
    const root = illinois(f, tip.bracket[0], tip.bracket[1]);
    assert.ok(Math.abs(root - tip.x) < 1e-8, "bisection " + tip.x + " vs Illinois " + root);
    assert.ok(Math.abs(f(tip.x)) < 1e-7, "difference at the tip is ~0: " + f(tip.x));
    const eps = 1e-6, left = NMI.fit(DEMO, [tip.x - eps], FIT), right = NMI.fit(DEMO, [tip.x + eps], FIT);
    const lead = (fit) => ["A", "B", "C"].sort((a, b) => dOf(fit, b) - dOf(fit, a))[0];
    assert.equal(lead(left), tip.from); assert.equal(lead(right), tip.to);
    assert.ok(tip.x > -0.5 && tip.x < 1.5);
  });
  // the curve's own leader sequence changes exactly where the tips are
  const c = S.curve(DEMO, Object.assign({ from: -0.5, to: 1.5, steps: 200 }, FIT));
  let flips = 0; for (let i = 1; i < c.points.length; i++) if (c.points[i].leader !== c.points[i - 1].leader) flips++;
  assert.equal(flips, t.tips.length);
});

test("tipping value: a network whose best treatment never changes reports none", () => {
  const dom = DEMO.map((s) => s.t2 === "C" ? Object.assign({}, s, { TE: [s.TE[0] + 5, s.TE[1] + 5] }) : s);   // C always far ahead
  const t = S.tipping(dom, Object.assign({ from: -0.5, to: 1.5, steps: 100 }, FIT));
  assert.equal(t.ok, true); assert.equal(t.tips.length, 0); assert.equal(t.leaderAtFrom, "C"); assert.equal(t.leaderAtTo, "C");
});

test("tipping value respects the direction: lower-is-better flips which treatment leads", () => {
  const hi = S.tipping(DEMO, Object.assign({ from: -0.5, to: 1.5, steps: 200 }, FIT));
  const lo = S.tipping(DEMO, Object.assign({ from: -0.5, to: 1.5, steps: 200, lowerIsBetter: true }, FIT));
  assert.notEqual(hi.leaderAtTo, lo.leaderAtTo);
});

test("refusals: more than one modifier, a bad range and a failing fit are reported, nothing is invented", () => {
  const multi = [{ study: "a", t1: "A", t2: "B", X: [[0, 0], [1, 1], [1, 0]], TE: [0, 1, 2], se: [1, 1, 1] }];
  assert.equal(S.curve(multi, Object.assign({ from: 0, to: 1, steps: 5 }, FIT)).ok, false);
  assert.equal(S.curve(DEMO, Object.assign({ from: 1, to: 0, steps: 5 }, FIT)).ok, false);
  assert.equal(S.curve(DEMO, Object.assign({ from: 0, to: 1, steps: 0 }, FIT)).ok, false);
  const bad = S.curve(DEMO, Object.assign({ from: 0, to: 1, steps: 5 }, FIT, { ref: "ZZ" }));
  assert.equal(bad.ok, false); assert.ok(bad.error);
});

// ---------------------------------------------------------------------------------------------------------------------
// Seeded simulation: does the interpolated 95% CI cover the truth inside versus outside the observed modifier range?
// Network A-B x3, A-C x3 studies. Each study reports two disjoint subgroups at its own modifier levels (xa in [0.05,0.35],
// xb in [0.65,0.95]), so the observed range is about [0.05, 0.95]. The truth is the pooled effect at x:  t(x) = a + b x +- k x^2 (B plus, C minus).
//   linear (k = 0): the within-study straight line is the right model, extrapolation is only less precise.
//   curved (k = 0.5): the straight line is wrong; its error at x is +-k (x - xa)(x - xb): small between xa and xb, large outside.
// What is reported (and tested): coverage at targets inside the range and 17%, 39% and 61% of the range beyond it.
// ---------------------------------------------------------------------------------------------------------------------
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function normal(r) { let u = 0, v = 0; while (u === 0) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
// B curves up and C curves down by the same amount k, so B vs C bends by 2k (equal curvature would cancel in B vs C).
const TRUTH = { B: { a: 0.3, b: 1.0, s: 1 }, C: { a: 0.5, b: 1.5, s: -1 } };
function simulate(k, targets, reps, seed) {
  const r = mulberry32(seed), cov = {}, flagged = {}, pct = {};
  targets.forEach((x) => { cov[x] = { AB: 0, BC: 0, n: 0 }; flagged[x] = 0; pct[x] = 0; });
  const tr = (t, x) => TRUTH[t].a + TRUTH[t].b * x + TRUTH[t].s * k * x * x;
  for (let rep = 0; rep < reps; rep++) {
    const studies = [];
    for (let s = 0; s < 6; s++) {
      const t2 = s < 3 ? "B" : "C", xa = 0.05 + 0.3 * r(), xb = 0.65 + 0.3 * r(), sa = 0.15 + 0.15 * r(), sb = 0.15 + 0.15 * r();
      studies.push({ study: "s" + s, t1: "A", t2, X: [[xa], [xb]],
        TE: [tr(t2, xa) + sa * normal(r), tr(t2, xb) + sb * normal(r)], se: [sa, sb] });
    }
    targets.forEach((x) => {
      const fit = NMI.fit(studies, [x], FIT);
      if (!fit.ok) return;
      const get = (a, b) => fit.contrasts.find((c) => c.from === a && c.to === b);
      const ab = get("A", "B"), bc = get("B", "C");
      cov[x].n++;
      if (ab.lo <= tr("B", x) && tr("B", x) <= ab.hi) cov[x].AB++;
      if (bc.lo <= tr("C", x) - tr("B", x) && tr("C", x) - tr("B", x) <= bc.hi) cov[x].BC++;
      const ex = S.extrapolation(studies, x); if (ex.outside) flagged[x]++; pct[x] += ex.pctOfRange;
    });
  }
  const out = {};
  targets.forEach((x) => { out[x] = { AB: cov[x].AB / cov[x].n, BC: cov[x].BC / cov[x].n, n: cov[x].n, flagged: flagged[x] / cov[x].n, meanPct: pct[x] / cov[x].n }; });
  return out;
}
const TARGETS = [0.5, 1.0, 1.2, 1.4];     // 0.5 inside; 1.0 is at/just past the top (~0-5%); 1.2 and 1.4 are ~25% and ~45% beyond
const REPS = 3000;
const SIM = { linear: simulate(0, TARGETS, REPS, 20261221), curved: simulate(0.5, TARGETS, REPS, 20261222) };
if (process.env.NMI_SENS_PRINT) console.log(JSON.stringify(SIM, null, 1));

test("simulation, straight-line truth: coverage is near nominal inside and outside (extrapolation costs precision, not validity)", () => {
  TARGETS.forEach((x) => ["AB", "BC"].forEach((k) => {
    const c = SIM.linear[x][k]; assert.ok(c > 0.93 && c < 0.97, "linear " + k + " at x=" + x + ": " + c);
  }));
});

test("simulation, curved truth: coverage drops with distance outside the observed range, and the warning fires where it drops", () => {
  const c = SIM.curved;   // seeded; observed: A-B 0.93 / 0.93 / 0.86 / 0.75 and B-C 0.90 / 0.91 / 0.76 / 0.57 at x = 0.5 / 1.0 / 1.2 / 1.4
  // honest first: with a bent truth the straight line is wrong even inside the range, so inside is below nominal too
  ["AB", "BC"].forEach((k) => {
    assert.ok(c[0.5][k] > 0.85 && c[0.5][k] < 0.96, "inside " + k + ": " + c[0.5][k]);
    assert.ok(c[1.4][k] < c[1.2][k] && c[1.2][k] < c[0.5][k], k + " falls with distance: " + [0.5, 1.2, 1.4].map((x) => c[x][k]));
    assert.ok(c[1.4][k] < c[0.5][k] - 0.15, k + " far outside is well below inside: " + c[1.4][k] + " vs " + c[0.5][k]);
  });
  assert.ok(c[1.4].AB < 0.8 && c[1.4].BC < 0.65, "far outside clearly under-covers: " + c[1.4].AB + ", " + c[1.4].BC);
  assert.ok(c[1.4].meanPct > 50 && c[1.2].meanPct > 30 && c[1.2].meanPct < 45 && c[1.0].meanPct < 20, "% of range extrapolated: " + [1, 1.2, 1.4].map((x) => c[x].meanPct));
  // the warning: never on inside targets, always on the far ones (the range is drawn from the same subgroup levels)
  assert.equal(c[0.5].flagged, 0);
  assert.ok(c[1.2].flagged > 0.99 && c[1.4].flagged === 1, "flagged " + c[1.2].flagged + ", " + c[1.4].flagged);
});

test("warning value as a classifier: coverage among flagged replicates is lower than among unflagged ones", () => {
  // pool all targets of the curved scenario by flag status
  let fl = 0, flN = 0, un = 0, unN = 0;
  TARGETS.forEach((x) => { const e = SIM.curved[x]; fl += e.AB * e.n * e.flagged; flN += e.n * e.flagged; un += e.AB * e.n * (1 - e.flagged); unN += e.n * (1 - e.flagged); });
  assert.ok(flN > 0 && unN > 0);
  assert.ok(fl / flN < un / unN, "flagged " + fl / flN + " vs unflagged " + un / unN);
});
