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
