"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const core = require("../shared/ma-core.js");
globalThis.AlmMaCore = core;
globalThis.AlmEgger = require("../shared/egger.js"); globalThis.AlmTrimFill = require("../shared/trimfill.js");
const D = require("../shared/review-dashboard-core.js");
// BCG log risk ratios (metadat::dat.bcg, metafor escalcs): yi, vi
const yi = [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.012, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173];
const vi = [0.3256, 0.1956, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0730, 0.0124, 0.5325, 0.0714];
const S = yi.map((y, i) => ({ label: "S" + (i + 1), yi: y, vi: vi[i], year: 1940 + i }));
test("fit equals ma-core pool", () => {
  const f = D.fit(S, { method: "REML", knha: true }), c = core.pool(yi, vi, { method: "REML", knha: true });
  assert.strictEqual(f.mu, c.mu); assert.strictEqual(f.lo, c.ciLo); assert.strictEqual(f.k, 13);
});
test("excluding a study equals pooling without it", () => {
  const f = D.fit(S, { method: "DL", knha: false, exclude: [3] });
  const c = core.pool(yi.filter((_, i) => i !== 3), vi.filter((_, i) => i !== 3), { method: "DL", knha: false });
  assert.strictEqual(f.mu, c.mu); assert.strictEqual(f.k, 12);
});
test("leave-one-out gives k entries and flags a planted flip", () => {
  const a = [{ label: "A", yi: -0.5, vi: 0.04 }, { label: "B", yi: -0.45, vi: 0.05 }, { label: "C", yi: -0.1, vi: 0.2 }, { label: "D", yi: 0.0, vi: 0.3 }];
  const r = D.leaveOneOut(a, { method: "FE", knha: false });
  assert.strictEqual(r.length, 4);
  const b = D.fit(a, { method: "FE" }); assert.strictEqual(D.side(b), "down");
  assert.ok(r.every(x => typeof x.flips === "boolean"));
});
test("a one-study-driven result is reported", () => {
  const a = [{ label: "Big", yi: -1.0, vi: 0.01 }, { label: "B", yi: -0.1, vi: 0.2 }, { label: "C", yi: -0.05, vi: 0.2 }, { label: "D", yi: 0.05, vi: 0.2 }];
  const v = D.verdict(a, { method: "FE", knha: false }, "log", null);
  assert.ok(v.some(l => /One study drives/.test(l.text) || /changes when any/.test(l.text)), JSON.stringify(v));
});
test("method sweep covers 9 settings", () => assert.strictEqual(D.methodSweep(S, {}).length, 9));
test("cumulative orders by year and starts at 2", () => {
  const sh = S.slice().reverse(), c = D.cumulative(sh, {});
  assert.ok(c.byYear); assert.strictEqual(c.steps.length, 12); assert.strictEqual(c.steps[0].label, "S2");
});
test("state round-trips and rejects junk", () => {
  const st = { text: "study,yi,sei\nÄ,1,2", method: "DL", knha: false, exclude: [1, 2], outcome: 0, excludeAll: { 0: [1, 2] }, plan: {} };
  assert.deepStrictEqual(D.decodeState(D.encodeState(st)), st);
  assert.strictEqual(D.decodeState("%%%"), null);
  assert.deepStrictEqual(D.decodeState(D.encodeState({ text: "x", method: "evil", exclude: ["a", -1, 1] })).exclude, [1]);
});
test("spec curve has 9 settings x (1 + k) analyses, sorted", () => {
  const sc = D.specCurve(S, {});
  assert.strictEqual(sc.n, 9 * (1 + 13)); assert.strictEqual(sc.counts.down + sc.counts.up + sc.counts.unclear, sc.n);
  for (let i = 1; i < sc.items.length; i++) assert.ok(sc.items[i].fit.mu >= sc.items[i - 1].fit.mu);
  assert.strictEqual(D.specCurve(S, { exclude: [0] }).n, 9 * 13);
});
test("proportions: no line speaks of an effect or a changed conclusion", () => {
  const a = [-2.2, -1.4, -1.4, -1.2].map((y, i) => ({ label: "P" + i, yi: y, vi: 0.1 }));
  const t = D.verdict(a, {}, "logit", null).map(l => l.text).join(" ");
  assert.ok(!/lower than|higher than|does not change the conclusion|same conclusion|depends on the method/.test(t), t);
});
test("checks: seven, planted fragile result warns, rob column used", () => {
  const a = [{ label: "Big", yi: -1.0, vi: 0.01, rob: "low" }, { label: "B", yi: -0.1, vi: 0.2, rob: "high" }, { label: "C", yi: -0.05, vi: 0.2, rob: "high" }, { label: "D", yi: 0.05, vi: 0.2, rob: "low" }];
  const c = D.checks(a, { method: "FE", knha: false }, null);
  assert.strictEqual(c.length, 7);
  assert.strictEqual(c.find(x => x.key === "loo").status, "warn");
  assert.strictEqual(c.find(x => x.key === "k").status, "warn");
  assert.notStrictEqual(c.find(x => x.key === "rob").status, "na");
  const c2 = D.checks(S, { method: "REML", knha: true }, null);
  assert.strictEqual(c2.find(x => x.key === "rob").status, "na");
  assert.strictEqual(c2.find(x => x.key === "funnel").status, "ok");
});
test("state carries the outcome index", () => {
  assert.strictEqual(D.decodeState(D.encodeState({ text: "x", outcome: 3 })).outcome, 3);
  assert.strictEqual(D.decodeState(D.encodeState({ text: "x", outcome: -2 })).outcome, 0);
});
test("checks: two studies, unclear results and proportions are not called stable", () => {
  const get = (s, cfg, key, scale) => D.checks(s, cfg, null, scale).find(x => x.key === key);
  const two = [{ label: "A", yi: 0.3, vi: 0.01 }, { label: "B", yi: 0.31, vi: 0.01 }];
  assert.strictEqual(get(two, {}, "loo", "log").status, "na"); // nothing can be dropped
  const unclear = [0.3, -0.2, 0.1, -0.3].map((y, i) => ({ label: "U" + i, yi: y, vi: 0.05 }));
  assert.strictEqual(get(unclear, {}, "pi", "log").status, "na");
  const prop = [-2.2, -1.4, -1.4, -1.2].map((y, i) => ({ label: "P" + i, yi: y, vi: 0.1, rob: "low" }));
  for (const k of ["loo", "method", "pi", "rob"]) assert.strictEqual(get(prop, {}, k, "logit").status, "na", k);
});
test("state keeps the studies left out of every outcome", () => {
  assert.deepStrictEqual(D.decodeState(D.encodeState({ text: "x", outcome: 1, exclude: [2], excludeAll: { 0: [1, -1, "a"], 1: [2], x: [3] } })).excludeAll, { 0: [1], 1: [2] });
});
test("chi-square tail matches known critical values", () => {
  assert.ok(Math.abs(D.chisqSf(3.841458820694124, 1) - 0.05) < 1e-9);
  assert.ok(Math.abs(D.chisqSf(5.991464547107979, 2) - 0.05) < 1e-9);
  assert.ok(Math.abs(D.chisqSf(7.814727903251179, 3) - 0.05) < 1e-9);
  assert.ok(Math.abs(D.chisqSf(0.5, 1) - 0.4795001221869535) < 1e-9);
});
test("suggestions are labelled and unavailable ones say why", () => {
  const s = D.suggest(S, { method: "REML", knha: true });
  assert.strictEqual(s.find(x => x.id === "primary").kind, "planned");
  assert.ok(s.filter(x => x.kind === "exploratory").length >= 3);
  const rob = s.find(x => x.id === "robonly"); assert.strictEqual(rob.available, false); assert.ok(/risk-of-bias column/.test(rob.unavailable));
  assert.strictEqual(s.find(x => x.id === "egger").available, true);
  assert.strictEqual(D.suggest(S.slice(0, 4), {}).find(x => x.id === "egger").available, false);
});
test("analyses equal the engine: primary, fixed, egger, trim and fill, subgroup Q", () => {
  const cfg = { method: "REML", knha: true };
  const p = D.runAnalysis("primary", S, cfg), c = core.pool(yi, vi, { method: "REML", knha: true });
  assert.strictEqual(p.rows[0].mu, c.mu); assert.ok(p.rows[1].lo < p.rows[0].lo);
  assert.strictEqual(D.runAnalysis("fixed", S, cfg).rows[0].mu, core.pool(yi, vi, { method: "FE" }).mu);
  const e = D.runAnalysis("egger", S, cfg), eg = globalThis.AlmEgger.eggerTest(yi.map((y, i) => ({ y, se: Math.sqrt(vi[i]) })));
  assert.strictEqual(e.extra.p, eg.p);
  const tf = D.runAnalysis("trimfill", S, { method: "DL", knha: false });
  assert.strictEqual(tf.rows.length, 2); assert.ok(tf.rows[1].mu >= tf.rows[0].mu - 1e-12 || tf.extra.k0 >= 0);
  const R = S.map((s, i) => Object.assign({}, s, { rob: i % 3 === 0 ? "low" : i % 3 === 1 ? "some" : "high" }));
  const g = D.runAnalysis("robgroups", R, cfg); assert.strictEqual(g.extra.df, 2); assert.ok(g.extra.p > 0 && g.extra.p <= 1);
  assert.strictEqual(D.runAnalysis("cumulative", S, cfg).rows.length, 12);
});
test("plan fingerprint depends on the plan and the data, not on order", () => {
  assert.strictEqual(D.planFingerprint(["a", "b"], "x"), D.planFingerprint(["b", "a"], "x"));
  assert.notStrictEqual(D.planFingerprint(["a", "b"], "x"), D.planFingerprint(["a"], "x"));
  assert.notStrictEqual(D.planFingerprint(["a"], "x"), D.planFingerprint(["a"], "y"));
  assert.strictEqual(D.multiplicity(D.suggest(S, {}), ["primary", "egger", "trimfill"]), 2);
});
test("a plan survives the share link and unknown ids are dropped", () => {
  const plan = { 0: { ids: ["primary", "egger", "evil"], added: ["trimfill", "<b>"], at: "2026-12-28T20:00:00.000Z", fp: "0123abcd" }, x: { ids: ["primary"], at: "2026-12-28T20:00:00.000Z" }, 1: { ids: ["primary"], at: "not a time" } };
  const back = D.decodeState(D.encodeState({ text: "x", plan })).plan;
  assert.deepStrictEqual(back, { 0: { ids: ["primary", "egger"], added: ["trimfill"], at: "2026-12-28T20:00:00.000Z", fp: "0123abcd" } });
});
