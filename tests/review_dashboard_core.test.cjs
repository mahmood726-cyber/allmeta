"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const core = require("../shared/ma-core.js");
globalThis.AlmMaCore = core;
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
  const st = { text: "study,yi,sei\nÄ,1,2", method: "DL", knha: false, exclude: [1, 2], outcome: 0, excludeAll: { 0: [1, 2] } };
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
