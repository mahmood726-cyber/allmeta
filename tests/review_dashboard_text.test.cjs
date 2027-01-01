"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const core = require("../shared/ma-core.js");
globalThis.AlmMaCore = core; globalThis.AlmEgger = require("../shared/egger.js"); globalThis.AlmTrimFill = require("../shared/trimfill.js");
const D = require("../shared/review-dashboard-core.js"); globalThis.AlmReviewDash = D;
const T = require("../shared/review-dashboard-text.js");
const yi = [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.012, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173];
const vi = [0.3256, 0.1956, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0730, 0.0124, 0.5325, 0.0714];
const S = yi.map((y, i) => ({ label: "S" + (i + 1), yi: y, vi: vi[i], year: 1940 + i }));
const all = o => ["methods", "results", "limitations", "plain"].map(k => o[k].map(x => x.t).join(" ")).join(" ");
const base = { name: "All studies", measure: "RR", scale: "log", studies: S, method: "REML", knha: true, exclude: [], plan: null };

test("every sentence carries its source and the numbers equal the engine", () => {
  const o = T.write(base), c = core.pool(yi, vi, { method: "REML", knha: true });
  ["methods", "results", "limitations", "plain"].forEach(k => o[k].forEach(x => { assert.ok(x.t.length > 5); assert.ok(x.src && x.src.length > 1, k + ": " + x.t); }));
  const t = o.results[0].t; assert.ok(t.includes(Math.exp(c.mu).toFixed(2)) && t.includes(Math.exp(c.ciLo).toFixed(2)) && t.includes(Math.exp(c.ciHi).toFixed(2)), t);
  assert.ok(o.results.some(x => x.t.includes(c.tau2.toFixed(3))));
});
test("no plan is said plainly; a plan recorded before results is said, one after is not called pre-specified", () => {
  assert.ok(/No analysis plan was recorded/.test(all(T.write(base))));
  const pre = T.write(Object.assign({}, base, { plan: { ids: ["primary", "loo"], added: [], at: "2026-12-28T20:00:00.000Z", fp: "0123abcd", seen: false } }));
  assert.ok(/before any results were shown/.test(all(pre)));
  const post = T.write(Object.assign({}, base, { plan: { ids: ["primary"], added: ["egger"], at: "2026-12-28T20:00:00.000Z", fp: "0123abcd", seen: true } }));
  assert.ok(/not a pre-specified plan/.test(all(post)) && /not specified before the results/.test(all(post)));
});
test("a planted one-study result is reported as fragile in results, limitations and plain summary", () => {
  const a = [{ label: "Big", yi: -1.0, vi: 0.01 }, { label: "B", yi: -0.1, vi: 0.2 }, { label: "C", yi: -0.05, vi: 0.2 }, { label: "D", yi: 0.05, vi: 0.2 }];
  const o = T.write(Object.assign({}, base, { studies: a, method: "FE", knha: false }));
  assert.ok(o.results.some(x => /changed when Big/.test(x.t))); assert.ok(o.limitations.some(x => /depends on one study/.test(x.t))); assert.ok(o.plain.some(x => /answer changes/.test(x.t)));
  assert.ok(o.limitations.some(x => /Only 4 studies/.test(x.t)));
});
test("proportions get no sentence about an effect or no effect", () => {
  const p = [-2.2, -1.4, -1.4, -1.2].map((y, i) => ({ label: "P" + i, yi: y, vi: 0.1 }));
  const o = T.write({ name: "Prevalence", measure: "PLO", scale: "logit", studies: p, method: "REML", knha: true, exclude: [], plan: null });
  assert.ok(!/no effect|compatible with benefit/.test(all(o).replace("No analysis plan", "")), all(o));
});
test("the plain summary is plain: reading grade at most 10 on the example, and it never recommends or rates", () => {
  const o = T.write(base); assert.ok(o.grade <= 10, "grade " + o.grade);
  assert.ok(!/should be used|should be given|recommend|high certainty|low certainty|moderate certainty/i.test(o.plain.map(x => x.t).join(" ")));
  assert.ok(o.todo.length >= 4 && o.refs.length >= 2);
});
test("small studies and left-out studies are handled in words", () => {
  const o = T.write(Object.assign({}, base, { exclude: [0, 1] })), t = all(o);
  assert.ok(/2 studies were left out/.test(t) && /S1, S2/.test(t) && /11 studies/.test(t));
  assert.ok(/Risk of bias was not supplied/.test(t));
});
test("edits from a report are cleaned", () => {
  const c = T.cleanEdits({ 0: { methods: "ok", plain: 5, evil: "x" }, x: { methods: "no" }, 1: [] });
  assert.deepStrictEqual(c, { 0: { methods: "ok" } });
});

test("proportions: no sentence speaks of a conclusion, of a study or a method that changes it", () => {
  const p = [0.4, 0.1, -0.2, 1.5].map((y, i) => ({ label: "P" + i, yi: y, vi: 0.05 }));
  const t = all(T.write({ name: "All studies", measure: "PLO", scale: "logit", studies: p, method: "FE", knha: false, exclude: [], plan: null }));
  assert.ok(!/conclusion|answer changes|answer did not|no effect/.test(t), t); assert.ok(!/\u03c4\u00b2/.test(t), "a fixed-effect model has no between-study variance to report");
});
test("a plan locked first still names what was added or changed afterwards", () => {
  const plan = { ids: ["primary"], added: ["egger"], at: "2026-12-28T20:00:00.000Z", fp: "0123abcd", seen: false };
  const t = all(T.write(Object.assign({}, base, { plan, planNotes: ["Locked before.", "The method or the studies left out were changed after the plan was locked."] })));
  assert.ok(/other than those added later/.test(t) && /Added after the plan was locked: Egger/.test(t) && /were changed after the plan was locked/.test(t) && /decided after the plan was locked/.test(t), t);
});
test("narrow intervals keep enough decimals to show the side they are on; tiny p-values are not printed as 0.000", () => {
  const s = [-0.0042, -0.0038, -0.0045, -0.0040].map((y, i) => ({ label: "R" + i, yi: y, vi: 1e-6 }));
  const t = T.write({ name: "All studies", measure: "RD", scale: "identity", studies: s, method: "FE", knha: false, exclude: [], plan: null }).results[0].t;
  assert.ok(/-0\.0041\d* \(95% CI -0\.005\d* to -0\.003\d*\)/.test(t), t);
  const e = T.write(Object.assign({}, base, { egger: { p: 0.00001 } })); assert.ok(/p < 0\.001/.test(all(e)) && !/0\.000\b/.test(all(e)));
});
test("an unclear result is given as a number, not called small", () => {
  const s = [30, -20, 25].map((y, i) => ({ label: "M" + i, yi: y, vi: 100 }));
  const t = T.write({ name: "All studies", measure: "MD", scale: "identity", studies: s, method: "REML", knha: true, exclude: [], plan: null }).plain.map(x => x.t).join(" ");
  assert.ok(!/small/.test(t) && /The average result was \d+\.\d\d, but/.test(t), t);
});
test("edited text is flagged once the computed text behind it changes", () => {
  const a = T.write(base), b = T.write(Object.assign({}, base, { method: "DL" })), ed = { results: "mine", results_of: T.textKey(T.computed(a, "results")) };
  assert.equal(T.stale(ed, a, "results"), false); assert.equal(T.stale(ed, b, "results"), true); assert.equal(T.stale({}, b, "results"), false);
  assert.deepStrictEqual(T.cleanEdits({ 0: ed }), { 0: ed });
});

test("write-up carries the absolute-terms sentence for 2x2 odds ratios, follows a chosen baseline, and says nothing for other data", () => {
  const T = require("../shared/review-dashboard-text.js");
  const mk = (a, n1, c, n0, i) => ({ label: "s" + i, yi: Math.log(a * (n0 - c) / ((n1 - a) * c)), vi: 1 / a + 1 / (n1 - a) + 1 / c + 1 / (n0 - c), c0: c / n0 });
  const S = [mk(10, 100, 20, 100, 0), mk(8, 120, 18, 118, 1), mk(15, 200, 30, 190, 2)];
  const a = T.write({ studies: S, scale: "log", measure: "OR", method: "REML", knha: true, exclude: [] });
  const txt = a.results.map(x => x.t).join(" ");
  assert.match(txt, /In absolute terms, taking \d+(\.\d)? events per 1,000 without treatment \(the middle control-group risk/);
  assert.match(txt, /fewer events per 1,000 with treatment \(95% CI/);
  assert.ok(a.limitations.some(x => /assumed baseline risk/.test(x.t)));
  const b = T.write({ studies: S, scale: "log", measure: "OR", method: "REML", knha: true, exclude: [], baseline: 200 });
  assert.match(b.results.map(x => x.t).join(" "), /taking 200 events per 1,000 without treatment \(the baseline risk chosen by the authors\)/);
  assert.match(txt, /negative is fewer\)\. The number needed to treat for one fewer event is about \d+/); assert.doesNotMatch(txt, /to harm|to avoid/);
  const c = T.write({ studies: S.map(x => ({ label: x.label, yi: x.yi, vi: x.vi })), scale: "log", measure: "OR", method: "REML", knha: true, exclude: [] });
  assert.ok(!/absolute terms/.test(c.results.map(x => x.t).join(" ")));
});
