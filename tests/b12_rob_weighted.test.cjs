// B12 — risk of bias linked to the meta-analysis weights (shared/rob-weighted.js).
//   node --test tests/b12_rob_weighted.test.cjs
// Weights, pooled values and Q-between are checked against a SECOND, independent implementation written in
// this file (DL closed form; REML by bisection on the restricted score equation), not against ma-core.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const RW = require("../shared/rob-weighted.js");

// ---------- independent reference ----------
function refDL(y, v) {
  const w = v.map(x => 1 / x), S = w.reduce((a, b) => a + b, 0);
  const m = y.reduce((a, yi, i) => a + w[i] * yi, 0) / S;
  const Q = y.reduce((a, yi, i) => a + w[i] * (yi - m) ** 2, 0);
  const C = S - w.reduce((a, b) => a + b * b, 0) / S;
  return Math.max(0, (Q - (y.length - 1)) / C);
}
function refREML(y, v) {
  // restricted score: f(t) = sum w^2 (y-mu)^2 - sum w + sum w^2 / sum w ; decreasing in t; root by bisection
  const f = t => {
    const w = v.map(x => 1 / (x + t)), S = w.reduce((a, b) => a + b, 0);
    const m = y.reduce((a, yi, i) => a + w[i] * yi, 0) / S;
    return y.reduce((a, yi, i) => a + w[i] * w[i] * (yi - m) ** 2, 0) - S + w.reduce((a, b) => a + b * b, 0) / S;
  };
  if (f(0) <= 0) return 0;
  let lo = 0, hi = 1; while (f(hi) > 0) hi *= 2;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
function refPool(y, v, est) {
  const t2 = est === "REML" ? refREML(y, v) : refDL(y, v);
  const w = v.map(x => 1 / (x + t2)), S = w.reduce((a, b) => a + b, 0);
  const mu = y.reduce((a, yi, i) => a + w[i] * yi, 0) / S;
  return { t2, mu, se: Math.sqrt(1 / S), w, S };
}

// ---------- fixture: 10 studies, 5 domains + Overall ----------
const domains = ["D1", "D2", "D3", "D4", "D5", "Overall"];
const rows = [
  ["A", "low", "low", "low", "low", "low", "low", 0.10, 0.20],
  ["B", "low", "high", "low", "low", "low", "high", 0.55, 0.15],
  ["C", "some", "some", "low", "low", "low", "some", 0.30, 0.25],
  ["D", "low", "low", "high", "low", "some", "high", 0.80, 0.22],
  ["E", "low", "low", "low", "low", "low", "low", 0.05, 0.12],
  ["F", "some", "low", "unclear", "low", "low", "some", 0.40, 0.30],
  ["G", "high", "high", "low", "low", "low", "high", 0.95, 0.28],
  ["H", "low", "low", "low", "low", "low", "low", 0.25, 0.18],
  ["I", "low", "some", "low", "some", "low", "some", 0.20, 0.35],
  ["J", "low", "low", "low", "low", "low", "low", 0.15, 0.10],
];
const rob = rows.map(r => ({ label: r[0], ratings: r.slice(1, 7), line: "x" }));
const effText = rows.map(r => `${r[0].toLowerCase()}, ${r[7]}, ${r[8]}`).join("\n");
const eff = RW.parseEffects(effText);
const J = RW.join(rob, eff.rows);
const S = J.studies;
const yi = S.map(s => s.yi), vi = S.map(s => s.vi);
const ovl = rows.map(r => r[6]);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""} ${a} vs ${b}`);

test("parse + join: case-insensitive label match, all 10 matched, no warnings", () => {
  assert.strictEqual(eff.warnings.length, 0);
  assert.strictEqual(S.length, 10);
  assert.strictEqual(J.warnings.length, 0);
});

test("parse: bad SE rejected, unmatched rows reported both ways", () => {
  const p = RW.parseEffects("a, 0.1, 0\nb, x, 0.2\nc, 0.3, 0.1");
  assert.strictEqual(p.rows.length, 1); assert.strictEqual(p.warnings.length, 2);
  const j = RW.join([{ label: "z", ratings: [] }, { label: "c", ratings: [] }], [{ label: "c", yi: 0.3, vi: 0.01 }, { label: "q", yi: 0, vi: 1 }]);
  assert.strictEqual(j.studies.length, 1); assert.strictEqual(j.warnings.length, 2);
});

for (const est of ["DL", "REML"]) {
  test(`weights and shares match an independent ${est} implementation`, () => {
    const ref = refPool(yi, vi, est);
    const ws = RW.weightedSummary(S, domains, { method: est });
    near(ws.tau2, ref.t2, 1e-7, "tau2");
    ref.w.forEach((w, i) => near(ws.weights[i], w, 1e-6 * w, "w" + i));
    // overall-high share vs hand sum
    const hi = ref.w.reduce((a, w, i) => a + (ovl[i] === "high" ? w : 0), 0) / ref.S;
    near(ws.overall.share.high, hi, 1e-9, "overall high share");
    const lo = ref.w.reduce((a, w, i) => a + (ovl[i] === "low" ? w : 0), 0) / ref.S;
    near(ws.overall.share.low, lo, 1e-9, "overall low share");
    // every domain sums to 1
    ws.perDomain.forEach(d => near(CATS_SUM(d.share), 1, 1e-12, d.name));
    // D5 domain: unclear? D3 has 'unclear' for F
    const d3 = ws.perDomain[2];
    near(d3.share.unclear, ref.w[5] / ref.S, 1e-9, "D3 unclear share");
    assert.strictEqual(d3.n.high, 1);
  });

  test(`stratified pooled values match independent ${est}`, () => {
    const st = RW.stratify(S, domains, { method: est });
    const pick = f => { const y = [], v = []; ovl.forEach((o, i) => { if (f(o)) { y.push(yi[i]); v.push(vi[i]); } }); return refPool(y, v, est); };
    for (const [name, f, got] of [
      ["all", () => true, st.all], ["exclHigh", o => o !== "high", st.exclHigh], ["lowOnly", o => o === "low", st.lowOnly]]) {
      const r = pick(f);
      near(got.mu, r.mu, 1e-7, name + " mu"); near(got.se, r.se, 1e-7, name + " se"); near(got.tau2, r.t2, 1e-7, name + " tau2");
    }
    near(st.diffExclHigh.delta, pick(o => o !== "high").mu - pick(() => true).mu, 1e-7, "delta");
    // Q-between vs formula with the independent subgroup fits
    const g = ["low", "some", "high"].map(c => pick(o => o === c));
    const sw = g.reduce((a, x) => a + 1 / (x.se * x.se), 0);
    const mb = g.reduce((a, x) => a + x.mu / (x.se * x.se), 0) / sw;
    const Q = g.reduce((a, x) => a + (x.mu - mb) ** 2 / (x.se * x.se), 0);
    near(st.qBetween.Q, Q, 1e-6, "Qbetween"); assert.strictEqual(st.qBetween.df, 2);
    near(st.qBetween.p, Math.exp(-Q / 2), 1e-9, "p (chi2, df 2 closed form)");
  });
}
function CATS_SUM(s) { return s.low + s.some + s.high + s.unclear + s.na; }

test("chi-square upper tail vs known values and closed forms", () => {
  near(RW._chi2sf(3.841458820694124, 1), 0.05, 1e-9);
  near(RW._chi2sf(5.991464547107979, 2), 0.05, 1e-9);
  near(RW._chi2sf(7.814727903251179, 3), 0.05, 1e-9);
  near(RW._chi2sf(0.5, 1), 0.47950012218695346, 1e-9);        // 2*(1-Phi(sqrt(.5)))
  near(RW._chi2sf(20, 2), Math.exp(-10), 1e-14);
  assert.strictEqual(RW._chi2sf(0, 3), 1);
});

test("Q-between needs two non-empty strata; identical strata give Q = 0", () => {
  assert.strictEqual(RW.qBetween([{ mu: 0.1, se: 0.1 }]), null);
  const q = RW.qBetween([{ mu: 0.3, se: 0.1 }, { mu: 0.3, se: 0.2 }]);
  near(q.Q, 0, 1e-12); near(q.p, 1, 1e-12);
});

test("overall derived from worst domain when no Overall column; flagged", () => {
  const d = ["D1", "D2"], st = [{ label: "a", ratings: ["low", "high"], yi: 0, vi: 1 }, { label: "b", ratings: ["low", "unclear"], yi: 0, vi: 1 }, { label: "c", ratings: ["low", "low"], yi: 0, vi: 1 }];
  const o = RW.overallRatings(st, d);
  assert.deepStrictEqual(o.map(x => x.overall), ["high", "some", "low"]);
  assert.ok(o.every(x => x.derived));
});

test("GRADE suggestion: thresholds are honoured and editable; advisory only", () => {
  const ws = RW.weightedSummary(S, domains, { method: "DL" });
  const st = RW.stratify(S, domains, { method: "DL" });
  const sh = ws.overall.share.high;
  const lax = RW.gradeSuggestion(ws, st, { shareSerious: sh + 0.01, shareVerySerious: sh + 0.02, escalateMinShare: 2 });
  assert.strictEqual(lax.level, 0);
  const tight = RW.gradeSuggestion(ws, st, { shareSerious: sh - 0.01, shareVerySerious: sh + 0.5, escalateMinShare: 2 });
  assert.strictEqual(tight.level, 1);
  const vs = RW.gradeSuggestion(ws, st, { shareSerious: 0.01, shareVerySerious: sh - 0.01, escalateMinShare: 2 });
  assert.strictEqual(vs.level, 2); assert.match(vs.label, /very serious/);
  assert.match(vs.advisory, /Suggestion only/);
  // includeSome adds Some-concerns weight
  const inc = RW.gradeSuggestion(ws, st, { includeSome: true, shareSerious: 0.99, shareVerySerious: 1.5, escalateMinShare: 2 });
  near(inc.share, sh + ws.overall.share.some, 1e-12);
  assert.strictEqual(RW.DEFAULT_THRESHOLDS.shareSerious, 0.25); // defaults not mutated by overrides
});

test("GRADE suggestion: conclusion change escalates one level only above the minimum share", () => {
  // two clearly positive low-risk studies + one huge-weight high-risk null study: significance changes on exclusion
  const d = ["Overall"];
  const st = [
    { label: "a", ratings: ["low"], yi: 0.50, vi: 0.04 }, { label: "b", ratings: ["low"], yi: 0.45, vi: 0.04 },
    { label: "c", ratings: ["high"], yi: -0.60, vi: 0.01 }
  ];
  const ws = RW.weightedSummary(st, d, { method: "DL" }), s2 = RW.stratify(st, d, { method: "DL" });
  assert.ok(s2.diffExclHigh.changes);
  const a = RW.gradeSuggestion(ws, s2, { shareSerious: 0.99, shareVerySerious: 1.5, escalateMinShare: 0.1 });
  assert.strictEqual(a.level, 1);                 // 0 -> 1 by escalation
  const b = RW.gradeSuggestion(ws, s2, { shareSerious: 0.99, shareVerySerious: 1.5, escalateMinShare: 0.999 });
  assert.strictEqual(b.level, 0);
});

test("edge cases: no high-risk, single low study, no low study", () => {
  const d = ["Overall"];
  const none = [{ label: "a", ratings: ["low"], yi: 0.2, vi: 0.04 }, { label: "b", ratings: ["low"], yi: 0.3, vi: 0.05 }];
  const s = RW.stratify(none, d, { method: "REML" });
  assert.ok(s.exclHigh && !s.diffExclHigh.changes && s.strata.high === null && s.qBetween === null);
  const allHigh = [{ label: "a", ratings: ["high"], yi: 0.2, vi: 0.04 }, { label: "b", ratings: ["high"], yi: 0.3, vi: 0.05 }];
  const s2 = RW.stratify(allHigh, d, { method: "DL" });
  assert.strictEqual(s2.exclHigh, null); assert.strictEqual(s2.lowOnly, null);
  const g = RW.gradeSuggestion(RW.weightedSummary(allHigh, d, {}), s2);
  assert.strictEqual(g.level, 2);
  const one = [{ label: "a", ratings: ["low"], yi: 0.2, vi: 0.04 }, { label: "b", ratings: ["high"], yi: 0.3, vi: 0.05 }];
  const s3 = RW.stratify(one, d, { method: "DL" });
  assert.ok(s3.lowOnly.single); assert.ok(s3.warnings.some(w => /one study/.test(w)));
});
