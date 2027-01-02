// Pre-registered planted defects (VALIDATION_PROTOCOL.md section 7): each mutation is applied to the engine source
// in memory and the comparison (compare.cjs) must report at least one failing check.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const C = require("./compare.cjs");

const file = path.join(__dirname, "..", "..", "shared", "recurrent-events-ma.js");
const SRC = fs.readFileSync(file, "utf8");

function load(src) {
  const m = new Module(file);
  m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(src, file);
  return m.exports;
}

const DL = "var t = (function () { var w = v.map(function (x) { return 1 / x; }), sw = sum(w), " +
  "m = sum(w.map(function (wi, i) { return wi * y[i]; })) / sw, " +
  "Q = sum(w.map(function (wi, i) { return wi * (y[i] - m) * (y[i] - m); })); " +
  "return { tau2: Math.max(0, (Q - (y.length - 1)) / (sw - sum(w.map(function (wi) { return wi * wi; })) / sw)), converged: true, iterations: 0 }; })();";

const DEFECTS = [
  ["D1 PI with z instead of t(k-1)", "var tq = qt(0.975, k - 1), sp = Math.sqrt(t.tau2 + se * se);", "var tq = Z975, sp = Math.sqrt(t.tau2 + se * se);"],
  ["D2 PI with k-2 df", "var tq = qt(0.975, k - 1), sp = Math.sqrt(t.tau2 + se * se);", "var tq = qt(0.975, k - 2), sp = Math.sqrt(t.tau2 + se * se);"],
  ["D3 NB variance drops control phi/nC", "vNB = 1 / a + r.phi / r.nT + 1 / c + r.phi / r.nC;", "vNB = 1 / a + r.phi / r.nT + 1 / c;"],
  ["D4 single-zero study dropped", "if (r.eT === 0 && r.eC === 0) { dropped.push(r.label); return; }", "if (r.eT === 0 || r.eC === 0) { dropped.push(r.label); return; }"],
  ["D5 sign flip of y", "var y = Math.log(a / r.tT) - Math.log(c / r.tC);", "var y = Math.log(c / r.tC) - Math.log(a / r.tT);"],
  ["D6 DL tau2 in place of REML", "var t = remlTau2(y, v);", DL],
  ["D7 one-stage offset sign flipped", "off: Math.log(r.tT / r.tC)", "off: Math.log(r.tC / r.tT)"],
];

test("unmutated engine passes every check (baseline)", () => {
  const ch = C.runChecks(load(SRC));
  assert.equal(ch.filter((c) => !c.pass).length, 0);
});

let detected = 0;
for (const [name, from, to] of DEFECTS) {
  test(name + " is detected", () => {
    assert.equal(SRC.split(from).length - 1, 1, "mutation anchor must occur exactly once: " + from);
    const ch = C.runChecks(load(SRC.replace(from, to)));
    const failed = ch.filter((c) => !c.pass);
    assert.ok(failed.length > 0, "no check failed");
    detected++;
    console.log(name + ": " + failed.length + " failing checks, e.g. " + failed[0].id + " " + failed[0].dataset + " " + failed[0].what);
  });
}
test("summary", () => { console.log("planted defects detected: " + detected + "/" + DEFECTS.length); });
