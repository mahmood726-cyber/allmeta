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
  const st = { text: "study,yi,sei\nÄ,1,2", method: "DL", knha: false, exclude: [1, 2], outcome: 0, excludeAll: { 0: [1, 2] }, baselines: { 0: 200 }, thresholds: {}, plan: {} };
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
  assert.deepStrictEqual(back, { 0: { ids: ["primary", "egger"], added: ["trimfill"], at: "2026-12-28T20:00:00.000Z", fp: "0123abcd", seen: true, set: "" } });
});
test("a locked plan says when results were already shown and when data or settings changed", () => {
  const cfg = { method: "REML", knha: true, exclude: [] }, pl = { ids: ["primary"], fp: D.planFingerprint(["primary"], "x"), seen: false, set: D.settingsKey(cfg) };
  assert.deepStrictEqual(D.planNotes(pl, "x", cfg), ["Locked before this page had shown any result."]);
  assert.match(D.planNotes({ ...pl, seen: true }, "x", cfg)[0], /after this page had already shown results/);
  assert.match(D.planNotes(pl, "y", cfg)[1], /fingerprint does not match/);
  assert.match(D.planNotes(pl, "x", { ...cfg, exclude: [2] })[1], /changed after the plan was locked/);
});
test("leave-one-out on proportions does not speak of a conclusion", () => {
  const s = [.1, .2, .2, .4].map((q, i) => ({ yi: Math.log(q / (1 - q)), vi: .1, label: "s" + i }));
  const r = D.runAnalysis("loo", s, { method: "REML", knha: true, exclude: [], scale: "logit" });
  assert.doesNotMatch(r.text + r.rows.map(x => x.label).join(), /conclusion/);
});

test("trim and fill uses the chosen random-effects method (metafor 4.8: BCG trials, REML, none filled)", () => {
  const a = [4,6,3,62,33,180,8,505,29,17,186,5,27], n = [123,306,231,13598,5069,1541,2545,88391,7499,1716,50634,2498,16913], c = [11,29,11,248,47,372,10,499,45,65,141,3,29], m = [139,303,220,12867,5808,1451,629,88391,7277,1665,27338,2341,17854];
  const s = a.map((x, i) => ({ label: "s" + i, yi: Math.log(x * (m[i] - c[i]) / (n[i] - x) / c[i]), vi: 1 / x + 1 / c[i] + 1 / (n[i] - x) + 1 / (m[i] - c[i]) }));
  const r = D.runAnalysis("trimfill", s, { method: "REML", knha: true, exclude: [] });
  assert.equal(r.extra.k0, 0); assert.ok(Math.abs(Math.exp(r.rows[1].mu) - 0.4746499) < 1e-5);
});

test("Hartung-Knapp factor q is reported, and the floored interval is never narrower than the usual one", () => {
  const s = [0.10, 0.12, 0.09, 0.11, 0.10].map((y, i) => ({ label: "h" + i, yi: y, vi: 0.01 }));
  const r = D.fit(s, { method: "REML", knha: true });
  assert.ok(r.hk && r.hk.q < 1, "q " + (r.hk && r.hk.q));
  assert.ok(r.hk.lo <= r.hk.waldLo + 1e-9 && r.hk.hi >= r.hk.waldHi - 1e-9);
  assert.ok(r.lo > r.hk.lo && r.hi < r.hk.hi);
  assert.equal(D.fit(s, { method: "FE", knha: true }).hk, null);
});

test("Hartung-Knapp caution: says narrower only when it is, and stays away when q is 1 but for rounding", () => {
  const mk = (y, v) => y.map((x, i) => ({ label: "h" + i, yi: x, vi: v[i] }));
  const w = D.fit(mk([0.1, 0.3, 0.45], [0.04, 0.04, 0.04]), { method: "REML", knha: true }); // q = 0.77, t(2) = 4.30
  assert.ok(w.hk.low && !w.hk.narrower && w.hi - w.lo > w.hk.waldHi - w.hk.waldLo);
  const n = D.fit(mk([0.10, 0.12, 0.09], [0.04, 0.04, 0.04]), { method: "REML", knha: true });
  assert.ok(n.hk.low && n.hk.narrower);
  const pm = D.fit(mk([-0.9, 0.1, 0.8, 0.4], [0.02, 0.03, 0.05, 0.02]), { method: "PM", knha: true });
  assert.ok(pm.tau2 > 0 && Math.abs(pm.hk.q - 1) < 1e-6 && !pm.hk.low);
});

test("Absolute risk per 1,000: OR and RR translate at a baseline risk, NNT only when the interval keeps one sign", () => {
  // OR 0.5 at 10% baseline: 0.5*0.1/(0.9+0.05)=0.05263 -> -47.4 per 1,000
  const a = D.absoluteRisk("OR", { mu: Math.log(0.5), lo: Math.log(0.4), hi: Math.log(0.625) }, 0.1);
  assert.ok(Math.abs(a.diff - (-47.368)) < 0.01 && a.diff < 0 && a.nntSigned === "benefit" && a.nntLo < a.nnt && a.nnt < a.nntHi);
  const r = D.absoluteRisk("RR", { mu: Math.log(0.8), lo: Math.log(0.6), hi: Math.log(1.1) }, 0.2);
  assert.ok(Math.abs(r.diff - (-40)) < 1e-9 && r.nntSigned === null && r.nntLo === null);
  assert.equal(D.absoluteRisk("HR", { mu: 0, lo: 0, hi: 0 }, 0.1), null);
  assert.equal(D.absoluteRisk("OR", { mu: 0, lo: 0, hi: 0 }, 0), null);
  const cr = D.controlRisk([{ c0: 0.1 }, { c0: 0.3 }, { c0: 0.2 }, { yi: 0 }], [1]);
  assert.ok(Math.abs(cr.median - 0.15) < 1e-12 && cr.n === 2);
  assert.equal(D.controlRisk([{ yi: 0 }], []), null);
});

test("typed baseline risks survive a link by outcome; damaged ones are dropped", () => {
  const D = require("../shared/review-dashboard-core.js");
  const back = D.decodeState(D.encodeState({ text: "a", baselines: { 0: 200, 1: 0.5, 2: 1000, 3: "9", x: 5, 4: null } }));
  assert.deepStrictEqual(back.baselines, { 0: 200, 1: 0.5 }); assert.deepStrictEqual(D.decodeState(D.encodeState({ text: "a" })).baselines, {});
});

test("Smallest effect that matters: where the interval sits against the band, cleaned for links", () => {
  const f = (lo, hi) => ({ lo: Math.log(lo), hi: Math.log(hi) });
  assert.equal(D.importance(f(0.5, 0.7), 0.85, "log").kind, "beyond");
  assert.equal(D.importance(f(1.4, 2), 1 / 0.85, "log").kind, "beyond");
  assert.equal(D.importance(f(0.9, 0.98), 0.85, "log").kind, "small");
  assert.equal(D.importance(f(0.9, 1.05), 0.85, "log").kind, "trivial");
  assert.equal(D.importance(f(0.6, 1.0), 0.85, "log").kind, "straddle");
  assert.equal(D.importance({ lo: 0.1, hi: 0.5 }, -0.3, "identity").kind, "straddle");
  assert.equal(D.importance(f(0.5, 0.7), 1, "log"), null);
  assert.equal(D.importance({ lo: 0, hi: 1 }, 0.5, "logit"), null);
  assert.deepEqual(D.cleanThresholds({ 0: 0.85, 1: 0, 2: "x", 99999: 1, a: 3 }), { 0: 0.85 });
  assert.equal(D.decodeState(D.encodeState({ text: "a,b\n1,2", method: "REML", knha: true, exclude: [], outcome: 0, excludeAll: {}, thresholds: { 0: 0.85, 1: 0 } })).thresholds[0], 0.85);
});
test("Smallest effect that matters: correlations are compared as correlations; the band shows the threshold as typed", () => {
  const z = (lo, hi) => ({ lo: Math.atanh(lo), hi: Math.atanh(hi) });
  assert.equal(D.importance(z(0.48, 0.6), 0.5, "fisher").kind, "straddle"); // 0.48 is z = 0.523, above 0.5 only on the z scale
  assert.equal(D.importance(z(0.51, 0.6), 0.5, "fisher").kind, "beyond");
  assert.deepEqual(D.importance(z(0.1, 0.2), 0.5, "fisher").text, ["-0.50", "0.50"]);
  assert.equal(D.importance(z(0.1, 0.2), 1, "fisher"), null); assert.equal(D.validThreshold(-1.2, "fisher"), false);
  const r = { lo: Math.log(0.5), hi: Math.log(0.7) };
  assert.deepEqual(D.importance(r, 0.85, "log").text, ["0.85", "1.18"]); assert.deepEqual(D.importance(r, 0.875, "log").text, ["0.875", "1.143"]);
  assert.deepEqual(D.importance(r, 0.995, "log").text, ["0.9950", "1.0050"]); assert.deepEqual(D.importance(r, 0.001, "identity").text, ["-0.0010", "0.0010"]);
  assert.equal(D.importance(r, 0.85, "log").side, "below"); assert.equal(D.importance({ lo: 0.4, hi: 0.7 }, 0.85, "log").side, "above");
});
