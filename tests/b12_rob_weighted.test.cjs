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

// ---------- High-vs-reference contrast (meta-regression, common tau2, Knapp-Hartung t) ----------
// Independent reference: generic 2-column WLS via normal equations, tau2 by DL-regression / REML-regression
// (REML by bisection on the restricted score), Knapp-Hartung q = RSS/(n-2), t critical values from a printed table.
const T975 = { 1: 12.7062047, 2: 4.3026527, 3: 3.1824463, 4: 2.7764451, 5: 2.5705818, 6: 2.4469119, 7: 2.3646243, 8: 2.3060041, 9: 2.2621572, 10: 2.2281389 };
function refContrast(y, v, isHigh, est, floor) {
  const n = y.length, X = isHigh.map(h => [1, h ? 1 : 0]);
  function fit(t) {
    const w = v.map(x => 1 / (x + t));
    let a = 0, b = 0, c = 0, d0 = 0, e = 0;                 // X'WX = [[a,b],[b,c]], X'Wy = [d0,e]
    for (let i = 0; i < n; i++) { a += w[i]; b += w[i] * X[i][1]; c += w[i] * X[i][1] * X[i][1]; d0 += w[i] * y[i]; e += w[i] * X[i][1] * y[i]; }
    const det = a * c - b * b, inv = [[c / det, -b / det], [-b / det, a / det]];
    const beta = [inv[0][0] * d0 + inv[0][1] * e, inv[1][0] * d0 + inv[1][1] * e];
    let rss = 0, w2r2 = 0; for (let i = 0; i < n; i++) { const r = y[i] - beta[0] - beta[1] * X[i][1]; rss += w[i] * r * r; w2r2 += w[i] * w[i] * r * r; }
    // tr(W X inv X' W) = sum_ij w_i w_j x_i' inv x_j ; computed directly
    let trWXiXW = 0; for (let i = 0; i < n; i++) { const wx = [w[i], w[i] * X[i][1]]; trWXiXW += wx[0] * (inv[0][0] * wx[0] + inv[0][1] * wx[1]) + wx[1] * (inv[1][0] * wx[0] + inv[1][1] * wx[1]); }
    return { w, beta, inv, rss, w2r2, trP: a - trWXiXW, sw: a };
  }
  let t2;
  if (est === "REML") {
    const f = t => { const r = fit(t); return r.w2r2 - r.trP; };
    if (f(0) <= 0) t2 = 0; else { let lo = 0, hi = 1; while (f(hi) > 0) hi *= 2; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; } t2 = (lo + hi) / 2; }
  } else {
    const f0 = fit(0), w = v.map(x => 1 / x);
    // DL: (Q_E - (n-2)) / tr(P) at tau2 = 0
    t2 = Math.max(0, (f0.rss - (n - 2)) / f0.trP);
  }
  const r = fit(t2);
  let q = r.rss / (n - 2); if (floor) q = Math.max(1, q);
  const se = Math.sqrt(q * r.inv[1][1]), df = n - 2, crit = T975[df];
  return { t2, delta: r.beta[1], se, df, crit, lo: r.beta[1] - crit * se, hi: r.beta[1] + crit * se, q };
}

for (const est of ["DL", "REML"]) for (const [contrast, refSet] of [["low", o => o === "low" || o === "high"], ["rest", () => true]]) {
  test(`High-vs-${contrast} contrast matches independent regression (${est}, Knapp-Hartung t)`, () => {
    const idx = ovl.map((o, i) => refSet(o) ? i : -1).filter(i => i >= 0);
    const y = idx.map(i => yi[i]), v = idx.map(i => vi[i]), h = idx.map(i => ovl[i] === "high");
    const r = refContrast(y, v, h, est, false);
    const b = RW.biasContrast(S, domains, { method: est, contrast });
    assert.strictEqual(b.df, r.df);
    near(b.tau2, r.t2, 1e-6, "tau2"); near(b.delta, r.delta, 1e-7, "delta"); near(b.se, r.se, 1e-6, "se");
    near(b.ciLo, r.lo, 1e-5, "lo"); near(b.ciHi, r.hi, 1e-5, "hi");
    assert.strictEqual(b.nHigh, 3); assert.strictEqual(b.nRef, idx.length - 3);
    // p is the two-sided t p-value: the CI excludes 0 exactly when p < 0.05
    assert.strictEqual(b.p < 0.05, r.lo > 0 || r.hi < 0);
    const fl = RW.biasContrast(S, domains, { method: est, contrast, knhaFloor: true });
    near(fl.se, refContrast(y, v, h, est, true).se, 1e-6, "floored se");
    assert.ok(fl.se >= b.se - 1e-12);
  });
}

test("two-sided t p-value vs critical values", () => {
  near(RW._pt2(2.5705818, 5), 0.05, 1e-6); near(RW._pt2(2.3060041, 8), 0.05, 1e-6); near(RW._pt2(12.7062047, 1), 0.05, 1e-6);
  near(RW._pt2(0, 4), 1, 1e-12); near(RW._pt2(-2.5705818, 5), 0.05, 1e-6);
  near(RW._pt2(1, 1), 0.5, 1e-9);                                 // Cauchy: 2*(1-F(1)) = 0.5
});

test("contrast: not estimable without High, without a reference, or with n < 3", () => {
  const d = ["Overall"], mk = (r, y) => ({ label: r + y, ratings: [r], yi: y, vi: 0.04 });
  assert.strictEqual(RW.biasContrast([mk("low", 0.1), mk("low", 0.2), mk("low", 0.3)], d, {}), null);
  assert.strictEqual(RW.biasContrast([mk("high", 0.1), mk("high", 0.2), mk("high", 0.3)], d, {}), null);
  assert.strictEqual(RW.biasContrast([mk("high", 0.1), mk("low", 0.2)], d, {}), null);
  const ok = RW.biasContrast([mk("high", 0.1), mk("low", 0.2), mk("low", 0.4)], d, {});
  assert.ok(ok && ok.df === 1);                                   // 1 High vs 2 Low: df = 1, very wide t interval
  assert.ok(ok.ciHi - ok.ciLo > 1);
});

test("stratify exposes the contrast for both reference sets", () => {
  const st = RW.stratify(S, domains, { method: "DL" });
  assert.ok(st.bias && st.bias.low && st.bias.rest);
  near(st.bias.low.delta, RW.biasContrast(S, domains, { method: "DL", contrast: "low" }).delta, 1e-12);
});

// ---------- the suggestion: evidence of a High-vs-Low difference, not exposure ----------
function twoGroup(deltaTrue, k) {
  // deterministic: k low studies around 0.2, k high around 0.2 + deltaTrue; equal SE; tiny jitter
  const d = ["Overall"], out = [];
  for (let i = 0; i < k; i++) out.push({ label: "l" + i, ratings: ["low"], yi: 0.2 + 0.02 * ((i % 3) - 1), vi: 0.01 });
  for (let i = 0; i < k; i++) out.push({ label: "h" + i, ratings: ["high"], yi: 0.2 + deltaTrue + 0.02 * ((i % 3) - 1), vi: 0.01 });
  return { d, st: out };
}
test("suggestion: flags a large, well-supported High-vs-Low difference; not a small or unsupported one", () => {
  for (const [dl, expectFlag] of [[0.5, true], [0.0, false]]) {
    const { d, st } = twoGroup(dl, 6);
    const g = RW.gradeSuggestion(RW.weightedSummary(st, d, {}), RW.stratify(st, d, {}));
    assert.strictEqual(g.flagged, expectFlag, "delta " + dl);
  }
  // evidence but below the editable minimum difference: not flagged
  const { d, st } = twoGroup(0.15, 6), W = RW.weightedSummary(st, d, {}), T = RW.stratify(st, d, {});
  assert.strictEqual(RW.gradeSuggestion(W, T, { minDiff: 0.1 }).flagged, true);
  assert.strictEqual(RW.gradeSuggestion(W, T, { minDiff: 0.3 }).flagged, false);
  assert.strictEqual(RW.gradeSuggestion(W, T, { alpha: 1e-15 }).flagged, false);   // alpha editable
});

test("suggestion: exposure alone and the exclusion flag do NOT drive it", () => {
  // High studies are 50% of studies / weight, but agree with Low: no flag whatever the share thresholds
  const { d, st } = twoGroup(0.0, 6), W = RW.weightedSummary(st, d, {}), T = RW.stratify(st, d, {});
  assert.ok(W.overall.share.high > 0.4);
  const g = RW.gradeSuggestion(W, T, { shareSerious: 0.1, shareVerySerious: 0.2 });
  assert.strictEqual(g.flagged, false);
  assert.ok(g.reasons.some(r => /exposure|share of random-effects weight/i.test(r)));  // still reported as context
  // the old conclusion-change fixture: significance changes on exclusion, but 2 low vs 1 high gives no usable contrast
  const f = [{ label: "a", ratings: ["low"], yi: 0.50, vi: 0.04 }, { label: "b", ratings: ["low"], yi: 0.45, vi: 0.04 }, { label: "c", ratings: ["high"], yi: -0.60, vi: 0.01 }];
  const g2 = RW.gradeSuggestion(RW.weightedSummary(f, ["Overall"], {}), RW.stratify(f, ["Overall"], {}));
  assert.ok(RW.stratify(f, ["Overall"], {}).diffExclHigh.changes);
  assert.strictEqual(g2.flagged, false); assert.ok(g2.lowPower);
});

test("suggestion is labelled a prompt for judgement, never a rating; thresholds editable and unmutated", () => {
  const { d, st } = twoGroup(0.5, 6), g = RW.gradeSuggestion(RW.weightedSummary(st, d, {}), RW.stratify(st, d, {}));
  assert.strictEqual(g.isRating, false);
  assert.match(g.label, /prompt for judgement/i); assert.match(g.label, /low power/i);
  assert.ok(!("level" in g) || g.level === null);
  assert.match(g.advisory, /Suggestion only/);
  assert.ok(g.reasons.some(r => /not evidence of (no )?bias|does not show/i.test(r)) || g.flagged);
  assert.ok(g.thresholds.minDiff > 0 && g.thresholds.alpha > 0 && g.thresholds.alpha < 1);
  const before = JSON.stringify(RW.DEFAULT_THRESHOLDS);
  RW.gradeSuggestion(RW.weightedSummary(st, d, {}), RW.stratify(st, d, {}), { minDiff: 9 });
  assert.strictEqual(JSON.stringify(RW.DEFAULT_THRESHOLDS), before);
});

test("suggestion: no flag and a plain 'not estimable' reason when High or Low is missing", () => {
  const d = ["Overall"], st = [{ label: "a", ratings: ["low"], yi: 0.2, vi: 0.04 }, { label: "b", ratings: ["low"], yi: 0.3, vi: 0.05 }];
  const g = RW.gradeSuggestion(RW.weightedSummary(st, d, {}), RW.stratify(st, d, {}));
  assert.strictEqual(g.flagged, false); assert.ok(g.reasons.some(r => /cannot be estimated|not estimable/i.test(r)));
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
  assert.strictEqual(g.flagged, false); assert.ok(g.lowPower);
  const one = [{ label: "a", ratings: ["low"], yi: 0.2, vi: 0.04 }, { label: "b", ratings: ["high"], yi: 0.3, vi: 0.05 }];
  const s3 = RW.stratify(one, d, { method: "DL" });
  assert.ok(s3.lowOnly.single); assert.ok(s3.warnings.some(w => /one study/.test(w)));
});

// ---------- calibration: the numbers the page quotes are the numbers the simulation produced ----------
test("embedded CALIBRATION equals validation/b12-rob-weighted/sim-results.json summary", () => {
  const sim = require("../validation/b12-rob-weighted/sim-results.json").summary, c = RW.CALIBRATION;
  assert.strictEqual(c.rule, sim.rule); assert.strictEqual(c.maxFalseAlarmPct, sim.maxFalseAlarmPct);
  assert.deepStrictEqual(c.powerBias04, sim.powerBias04);
  assert.strictEqual(c.powerBias02K20Tau01Pct, sim.powerBias02K20Tau01Pct);
  assert.strictEqual(c.minPowerBias04K20Tau02Pct, sim.minPowerBias04K20Tau02Pct);
  assert.strictEqual(c.lowPower, sim.lowPower);
  assert.strictEqual(sim.lowPower, !(sim.maxFalseAlarmPctK20 <= 10 && sim.minPowerBias04K20Tau02Pct >= 80));
});

test("calibration (small seeded re-run): Knapp-Hartung contrast keeps type I near 5% where separate-tau2 Q-between does not", () => {
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const r = rng(424242), norm = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const REPS = 1500, k = 10, tau = 0.2; let kh = 0, qb = 0, n = 0;
  for (let it = 0; it < REPS; it++) {
    const st = [];
    for (let i = 0; i < k; i++) { const u = r(), cat = u < 0.3 ? "high" : u < 0.6 ? "some" : "low", se = 0.08 + 0.25 * r(); st.push({ label: "s" + i, ratings: [cat], yi: 0.3 + tau * norm() + se * norm(), vi: se * se }); }
    const s = RW.stratify(st, ["Overall"], { method: "DL" });
    n++; if (s.bias.rest && s.bias.rest.p < 0.05) kh++; if (s.qBetween && s.qBetween.p < 0.05) qb++;
  }
  assert.ok(kh / n < 0.075, "KH type I " + kh / n);
  assert.ok(qb / n > 0.10, "Q-between type I " + qb / n);          // the documented anti-conservatism
});

test("a Knapp-Hartung contrast is conservative in the right direction: floor never narrows the interval", () => {
  const a = RW.biasContrast(S, domains, { contrast: "rest" }), b = RW.biasContrast(S, domains, { contrast: "rest", knhaFloor: true });
  assert.ok(b.ciHi - b.ciLo >= a.ciHi - a.ciLo - 1e-12);
  assert.strictEqual(RW.DEFAULT_THRESHOLDS.contrast, "rest");
});
