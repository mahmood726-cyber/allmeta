// Codex review of #790 (744b4887), five blockers. Fail-first on that head.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const E = require(path.join(__dirname, "..", "..", "shared", "competing-risks-ma.js"));

test("monotone likelihood (no finite MLE) is refused for Fine-Gray and Cox, not pooled", () => {
  const st = E.parseIPD("S,1,1,0\nS,2,1,0\nS,3,1,1\nS,4,1,1").studies[0];
  const fg = E.fineGray(st), cx = E.coxCS(st);
  assert.equal(fg.ok, false); assert.match(fg.reason, /monotone|infinite/);
  assert.equal(cx.ok, false); assert.match(cx.reason, /monotone|infinite/);
  const r = E.run([st, st], { estimand: "sd" });
  assert.equal(r.ok, false);
});

test("finite, identifiable root 2.13588938645 found by Cox and Fine-Gray", () => {
  const rows = ["S,1,1,1", "S,2,1,0", "S,3,1,0", "S,4,0,1"].concat(Array(20).fill("S,5,0,0")).join("\n");
  const st = E.parseIPD(rows).studies[0];
  const fg = E.fineGray(st), cx = E.coxCS(st);
  assert.ok(fg.ok, fg.reason); assert.ok(cx.ok, cx.reason);
  assert.ok(Math.abs(fg.coef - 2.13588938645) < 1e-9, String(fg.coef));
  assert.ok(Math.abs(cx.coef - 2.13588938645) < 1e-9, String(cx.coef));
});

test("REML pooling converges to the score root (0.1287883 / 0.636202 / 0.280802), not a cycle end", () => {
  const p = E.pool([.38, .32, -.15, 1.13, .39, .45], [.599, .599, .483, .054, .453, .772], ["A", "B", "C", "D", "E", "F"]);
  assert.ok(p.ok, p.reason);
  assert.ok(Math.abs(p.reml.tau2 - 0.1287883) < 1e-6, String(p.reml.tau2));
  assert.ok(Math.abs(p.reml.mu - 0.636202) < 1e-6);
  assert.ok(Math.abs(p.reml.se - 0.280802) < 1e-6);
});

test("malformed input is refused by line, never dropped or shifted", () => {
  const a = E.parseAggregate("study,estimate,SE\nA,NA,0.1\nB,0.5,0.1");
  assert.equal(a.ok, false); assert.match(a.error, /line 2/);
  const b = E.parseAggregate("A,NA,0.1\nB,0.5,0.1");          // NA first row is data, not a header
  assert.equal(b.ok, false); assert.match(b.error, /line 1/);
  const c = E.parseAggregate("A,,0.5,0.1");                    // empty field kept: 4 columns, not 3
  assert.equal(c.ok, false); assert.match(c.error, /exactly 3 columns/);
  const d = E.parseIPD("study,time,event,arm\nA,,1,0\nA,2,1,1");
  assert.equal(d.ok, false); assert.match(d.error, /line 2/);
  const h = E.parseAggregate("study,estimate,SE\nB,0.5,0.1\nC,0.2,0.1");
  assert.equal(h.ok, true); assert.equal(h.rows.length, 2);
  assert.equal(E.parseIPD("constructor,1,1,0\nconstructor,2,0,1\ntoString,1,1,1").studies.length, 2);
});

test("study labels cannot break out of the R string in the exported script", () => {
  const studies = [{ label: "x')+stop('INJECTED')+('", time: [1], status: [1], arm: [0] }, { label: "O'Brien \"Jr\"", time: [1], status: [1], arm: [1] }];
  const src = E.rScript(studies, {});
  const block = src.slice(src.indexOf("read.csv(text = '") + "read.csv(text = '".length, src.indexOf("', stringsAsFactors"));
  // no unescaped single quote inside the R string literal
  assert.ok(!/(^|[^\\])'/.test(block), block);
  // decode the R string, then the CSV, and get the labels back exactly
  const decoded = block.replace(/\\(.)/g, "$1").trim().split("\n").slice(1).map((l) => l.match(/^"((?:[^"]|"")*)"/)[1].replace(/""/g, '"'));
  assert.deepEqual(decoded, studies.map((s) => s.label));
  assert.match(E.rScript(studies, { method: "fe" }), /method = 'FE'/);
});

// Second Codex and agy reviews of #790
test("REML takes the global maximum of the restricted likelihood", () => {
  const p = E.pool([0, 0, 0.4], [1e-4, 1e-4, 1e-2], ["A", "B", "C"]);
  assert.ok(Math.abs(p.reml.tau2 - 0.042826) < 1e-5, String(p.reml.tau2));
  assert.ok(Math.abs(p.reml.mu - 0.115565) < 1e-5 && Math.abs(p.reml.se - 0.123540) < 1e-5);
  assert.equal(E.pool([0, 0, 0.01], [1e-4, 1e-4, 1e-2]).reml.tau2, 0);
});

test("a study with zero variance is excluded by name, never pooled as NaN", () => {
  const one = E.run(E.parseIPD("S1,1,1,0\nS1,1,1,1").studies, { estimand: "sd" });
  assert.equal(one.ok, false);
  const two = E.run(E.parseIPD("S1,1,1,0\nS1,1,1,1\nS2,1,1,0\nS2,2,1,1\nS2,3,1,0\nS2,4,0,1").studies, { estimand: "sd" });
  assert.deepEqual(two.excluded.map((e) => e.label), ["S1"]);
  assert.ok(two.ok && Number.isFinite(two.pooled.reml.mu));
});

test("values too large or too small to pool are refused", () => {
  for (const t of ["A,0.2,0.1\nB,0.5,1e309", "A,1e309,0.1", "S1,0,1e-200\nS2,0.5,0.2", "A,0.2,0.1\nB,0.5,1e200"])
    assert.equal(E.parseAggregate(t, "effects").ok, false, t);
  const p = E.pool([0, 1], [0, 1], ["A", "B"]);
  assert.equal(p.ok, false); assert.match(p.reason, /study A/);
});

test("any event code above 1 is a competing event in Fine-Gray too", () => {
  const st = (c) => ({ label: "S", time: [1, 2, 3, 4, 5, 6], status: [c, 1, 0, 1, c, 1], arm: [0, 0, 0, 1, 1, 1] });
  assert.deepEqual(E.fineGray(st(3)), E.fineGray(st(2)));
});
