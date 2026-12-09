// Codex review of #792 (62e229c8). Fail-first on that head.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../../shared/vibration-of-effects.js");

test("quoted CSV tags are decoded, so inclusion criteria apply", () => {
  const d = V.parseTable('study,yi,vi,quality\nA,0.1,0.04,"low"\nB,0.2,0.04,"low"\nC,2,0.04,"high"\nD,2.2,0.04,"high"');
  assert.deepEqual(d.rows.map((r) => r.tags.quality), ["low", "low", "high", "high"]);
  const r = V.run(d, { inclusion: V.parseFactors("quality: all | exclude high | only low"), models: ["FE"] });
  assert.equal(r.ok, true);
  const est = r.specs.filter((s) => s.status === "fit").map((s) => +s.estimate.toFixed(6));
  assert.deepEqual(est, [1.125, 0.15, 0.15]);
  // a quoted field may hold the separator, a '#' and a doubled quote
  const q = V.parseTable('study,yi,vi,note\n"Smith, 2001",0.1,0.04,"a # b ""x"""\nB,0.2,0.04,c');
  assert.equal(q.rows[0].study, "Smith, 2001");
  assert.equal(q.rows[0].tags.note, 'a # b "x"');
});

test("RP is 0, not NaN, when the p-value underflows (one specification)", () => {
  const r = V.run(V.parseTable("study,yi,vi\nA,1,0.001\nB,1,0.001"), { models: ["FE"] });
  assert.equal(r.ok, true);
  assert.equal(r.summary.RP, 0);
});

test("RP in log space equals the linear-space definition when p does not underflow", () => {
  const r = V.run(V.parseTable("study,yi,vi\nA,0.1,0.04\nB,0.3,0.05\nC,-0.1,0.03"), { models: ["FE", "RE"], tau2: ["REML", "DL", "PM"], ci: ["wald", "hksj"] });
  const ps = r.specs.filter((s) => s.status === "fit").map((s) => s.p).sort((a, b) => a - b);
  const lin = -Math.log10(V.quantile7(ps, 0.01)) + Math.log10(V.quantile7(ps, 0.99));
  assert.ok(Math.abs(r.summary.RP - lin) < 1e-10, `${r.summary.RP} vs ${lin}`);
});

test("deselecting both models is refused, not replaced by FE and RE", () => {
  const r = (() => { try { return V.run(V.parseTable("study,yi,vi\nA,0.1,0.04\nB,0.3,0.05"), { models: [] }); } catch (e) { return { ok: false, reason: e.message }; } })();
  assert.equal(r.ok, false);
  assert.match(r.reason || r.error, /at least one model/);
});
