// Unit behaviour of the engine: parsing, refusals, enumeration limit and seeded sampling, special functions.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../../shared/vibration-of-effects.js");

const BIN = `study,ai,n1i,ci,n2i,rob,design
A,4,123,11,139,low,RCT
B,6,306,29,303,high,RCT
C,3,231,11,220,low,quasi
D,62,13598,248,12867,low,RCT
E,0,40,3,41,high,RCT`;

test("p-values agree with R in the far tails (log-space)", () => {
  const z = [0.5, 1.96, 5, 10, 38, 60];
  const R = [0.20966199360126, 1.30106656222387, 6.24161567672667, 22.8170234098221, 315.238759708299, 783.606399168447];
  z.forEach((x, i) => assert.ok(Math.abs(-V.logPNorm2(x) / Math.LN10 - R[i]) < 1e-9 * Math.max(1, R[i]), `z=${x}`));
  const t = [[0.5, 1], [2.5, 3], [12, 7], [80, 30]], Rt = [0.151913915610063, 1.05696749158798, 5.19665827600554, 35.8056328865554];
  t.forEach(([x, df], i) => assert.ok(Math.abs(-V.logPT2(x, df) / Math.LN10 - Rt[i]) < 1e-9 * Math.max(1, Rt[i]), `t=${x}`));
});

test("percentiles follow R quantile(type = 7)", () => {
  const s = [3.1, -2, 7.5, 0.25, 11, 4].sort((a, b) => a - b);
  assert.ok(Math.abs(V.quantile7(s, 0.01) - -1.8875) < 1e-12);
  assert.ok(Math.abs(V.quantile7(s, 0.5) - 3.55) < 1e-12);
  assert.ok(Math.abs(V.quantile7(s, 0.99) - 10.825) < 1e-12);
});

test("parses data and factor definitions; missing tags; bad input refused", () => {
  const d = V.parseTable(BIN);
  assert.equal(d.type, "binary"); assert.deepEqual(d.tagColumns, ["rob", "design"]);
  const f = V.parseFactors("rob: all | exclude high\ndesign: all | only RCT");
  assert.equal(f.length, 2); assert.equal(f[0].levels[1].type, "exclude"); assert.deepEqual(f[1].levels[1].values, ["RCT"]);
  assert.throws(() => V.parseFactors("rob: all | drop high"), /must start with all, exclude or only/);
  assert.throws(() => V.parseTable("study,ai,n1i,ci,n2i\nA,5,3,1,10"), /must not exceed/);
  const g = V.parseTable("study,yi,sei,x\nA,0.1,0.2,NA\nB,0.3,0.1,y");
  assert.equal(g.rows[0].tags.x, null); assert.ok(Math.abs(g.rows[0].vi - 0.04) < 1e-15);
});

test("continuity correction factor only when a zero cell exists; specs with k<2 refused and counted", () => {
  const d = V.parseTable(BIN);
  const r = V.run(d, { inclusion: V.parseFactors("design: all | only quasi"), measures: ["OR", "RR"], cc: ["0.5", "drop"],
    models: ["FE", "RE"], tau2: ["REML"], ci: ["wald"] });
  assert.equal(r.grid.size, 2 * 2 * 2 * 2);
  assert.equal(r.nSpecs, 16); assert.equal(r.nRefused, 8); assert.equal(r.nFit, 8);
  assert.deepEqual(Object.keys(r.refusalReasons), ["k = 1 < 2 studies"]);
  const noZero = V.parseTable(BIN.split("\n").slice(0, 5).join("\n"));
  const r2 = V.run(noZero, { cc: ["0.5", "0.1"], models: ["FE"] });
  assert.equal(r2.grid.factors.some((f) => f.name === "correction"), false);
  assert.match(r2.notes.join(" "), /continuity-correction factor was removed/);
});

test("grid above the limit is refused unless sampling is chosen; sampling is seeded and reproducible", () => {
  const d = V.parseTable(BIN);
  const cfg = { inclusion: V.parseFactors("rob: all | exclude high\ndesign: all | only RCT"), measures: ["OR", "RR"],
    models: ["FE", "RE"], tau2: ["REML", "PM", "DL"], ci: ["wald", "hksj", "hksj-floor"], limit: 50 };
  const refused = V.run(d, cfg);
  assert.equal(refused.ok, false); assert.match(refused.reason, /above the enumeration limit of 50/);
  const a = V.run(d, Object.assign({}, cfg, { sample: { n: 30, seed: 7 } }));
  const b = V.run(d, Object.assign({}, cfg, { sample: { n: 30, seed: 7 } }));
  const c = V.run(d, Object.assign({}, cfg, { sample: { n: 30, seed: 8 } }));
  assert.equal(a.nSpecs, 30); assert.deepEqual(a.sampled, { n: 30, seed: 7, of: refused.grid.size });
  assert.deepEqual(a.specs.map((s) => s.index), b.specs.map((s) => s.index));
  assert.notDeepEqual(a.specs.map((s) => s.index), c.specs.map((s) => s.index));
  assert.equal(new Set(a.specs.map((s) => s.index)).size, 30);
});

test("FE appears once, not once per tau2 estimator x CI method", () => {
  const d = V.parseTable(BIN);
  const g = V.buildGrid(d, { models: ["FE", "RE"], tau2: ["REML", "PM"], ci: ["wald", "hksj-floor"] });
  assert.deepEqual(g.factors[g.factors.length - 1].levels.map((l) => l.label),
    ["FE", "RE/REML/wald", "RE/REML/hksj-floor", "RE/PM/wald", "RE/PM/hksj-floor"]);
});

test("DL with k < 10 is flagged; no fitted specification means no metrics", () => {
  const d = V.parseTable(BIN);
  const r = V.run(d, { models: ["RE"], tau2: ["DL"] });
  assert.equal(r.nDLsmallK, 1);
  const none = V.run(d, { inclusion: V.parseFactors("design: only quasi"), models: ["FE"] });
  assert.equal(none.ok, false); assert.equal(none.summary, null); assert.match(none.reason, /No specification could be fitted/);
});

test("a row whose number of values differs from the header is refused, not read from shifted columns", () => {
  for (const row of ["Smith, 2001,0.5,0.1", "A,0,5,0,1", "A,0.5"])
    assert.throws(() => V.parseTable("study,yi,vi\n" + row), /Line 2: \d values for 3 columns/);
  assert.equal(V.parseTable('study,yi,vi\n"Smith, 2001",0.5,0.1').rows[0].yi, 0.5);
});
