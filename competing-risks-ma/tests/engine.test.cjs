"use strict";
const test = require("node:test");
const assert = require("node:assert");
const api = require("../../shared/competing-risks-ma.js");
const { oracle } = require("./compare.cjs");

test("parseIPD: header, separators, grouping and validation", () => {
  const p = api.parseIPD("study,time,event,arm\nA,1.5,1,0\nA,2,0,1\nB\t3\t2\t1\nB 4 1 0\n");
  assert.ok(p.ok);
  assert.deepStrictEqual(p.studies.map((s) => s.label), ["A", "B"]);
  assert.deepStrictEqual(p.studies[1].status, [2, 1]);
  assert.match(api.parseIPD("A,0,1,0").error, /time must be > 0/);
  assert.match(api.parseIPD("A,1,1,2").error, /arm must be 0 or 1/);
  assert.match(api.parseIPD("A,1,1.5,0").error, /event must be/);
  assert.match(api.parseIPD("").error, /no data/);
  assert.strictEqual(api.parseIPD("A,1,3,0").studies[0].status[0], 2, "any other positive code is competing");
});

test("refusals: horizon beyond follow-up, estimand needs horizon, no events, single arm", () => {
  const st = { label: "x", time: [1, 2, 3, 4], status: [1, 0, 2, 1], arm: [0, 0, 1, 1] };
  const a = api.analyseStudy(st, 3.5);
  assert.strictEqual(a.rd.ok, false);
  assert.match(a.rd.reason, /beyond last follow-up/);
  assert.strictEqual(api.run([st], { estimand: "rd" }).ok, false);
  const none = { label: "y", time: [1, 2, 3, 4], status: [2, 0, 2, 0], arm: [0, 1, 0, 1] };
  assert.match(api.analyseStudy(none, null).sd.reason, /no events of interest/);
  const one = { label: "z", time: [1, 2], status: [1, 0], arm: [0, 0] };
  assert.match(api.analyseStudy(one, 1).rd.reason, /both arms/);
  assert.match(api.run([none], { estimand: "sd" }).error, /no study/);
  assert.strictEqual(api.run([st], { estimand: "rd", horizon: -1 }).ok, false);
});

test("aggregate input reproduces IPD pooling (per-arm CIF with SE, and per-study log sHR with SE)", () => {
  const set = oracle.sets.find((s) => s.id === "C1-mgus2");
  const ipd = api.run(set.studies, { estimand: "rd", horizon: 60 });
  const rows = ipd.studies.filter((s) => s.rd.ok).map((s) => ({ label: s.label, F1: s.cif.arm1.est, se1: Math.sqrt(s.cif.arm1.var), F0: s.cif.arm0.est, se0: Math.sqrt(s.cif.arm0.var) }));
  const ag = api.runAggregate(rows, { kind: "arms", estimand: "rd" });
  assert.ok(Math.abs(ag.pooled.reml.mu - ipd.pooled.reml.mu) < 1e-12);
  const lr = api.runAggregate(rows, { kind: "arms", estimand: "logrr" });
  assert.deepStrictEqual(lr.excluded.map((e) => e.label), ["dx<=1974"]);
  const sd = api.run(set.studies, { estimand: "sd" });
  const txt = sd.studies.map((s) => `${s.label},${s.sd.yi},${s.sd.se}`).join("\n");
  const pa = api.parseAggregate(txt, "effects");
  assert.ok(pa.ok);
  const ag2 = api.runAggregate(pa.rows, {});
  assert.ok(Math.abs(ag2.pooled.reml.mu - sd.pooled.reml.mu) < 1e-12);
  assert.match(api.parseAggregate("a,0.1,0", "effects").error, /SE must be > 0/);
  assert.match(api.parseAggregate("a,1.2,0.1,0.1,0.1", "arms").error, /CIF must be in/);
});

test("R script export names the packages and carries every input row", () => {
  const set = oracle.sets.find((s) => s.id === "S3-ties");
  const r = api.rScript(set.studies, { horizon: 1, estimand: "logrr", keep: ["S3-1"] });
  assert.match(r, /library\(cmprsk\)/);
  assert.match(r, /crr\(/);
  assert.match(r, /qt\(\.975, k - 1\)/);
  assert.strictEqual(r.split("\n").filter((l) => /^"S3-/.test(l)).length, set.studies.reduce((n, s) => n + s.time.length, 0));
  assert.ok(!r.includes("</" + "script>"));
});
