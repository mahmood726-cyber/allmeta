// Planted defects (protocol Section 7): each pre-registered mutation is applied to the engine source in memory and
// the full comparison of compare.cjs must fail at least one check. Detected / planted is asserted to be 6 / 6.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { runComparison } = require("./compare.cjs");

const SHARED = path.join(__dirname, "..", "..", "shared");
const SRC = fs.readFileSync(path.join(SHARED, "multivariate-outcomes.js"), "utf8");
const Stats = require(path.join(SHARED, "stats-qt.js"));

function load(src) {
  const mod = { exports: {} };
  const req = (p) => { if (/stats-qt/.test(p)) return Stats; throw new Error("unexpected require " + p); };
  new Function("module", "exports", "require", "globalThis", src)(mod, mod.exports, req, {});
  return mod.exports;
}
function mutate(from, to) {
  const n = SRC.split(from).length - 1;
  assert.equal(n, 1, `mutation anchor must occur exactly once: ${from}`);
  return SRC.replace(from, to);
}

const MUTATIONS = [
  ["D1 PI with the normal quantile", "function qt975(df) { return Stats.qt(0.975, df); }", "function qt975(df) { return Z975; }"],
  ["D2 PI with df = k_j", "var df = P.kj[j] - 1,", "var df = P.kj[j],"],
  ["D3 REML adjustment dropped", "if (reml) F += logdetChol(LM);", "if (false) F += logdetChol(LM);"],
  ["D4 within-study covariance sign flipped", "Sobs[a][b] = Sobs[b][a] = 0.5 * (Sobs[a][b] + Sobs[b][a]);", "Sobs[a][b] = Sobs[b][a] = -0.5 * (Sobs[a][b] + Sobs[b][a]);"],
  ["D5 complete-case deletion", "if (!obs.length) continue;", "if (obs.length < p) continue;"],
  ["D6 BoS without the between-study variance", "vuv += 1 / (s.S[x][x] + tau2[j]);", "vuv += 1 / (s.S[x][x]);"],
];

test("unmutated engine loaded the same way passes every scored non-Riley check (control)", () => {
  const ch = runComparison(load(SRC));
  assert.equal(ch.filter((c) => c.pass === false && c.group !== "riley").length, 0);
});

let detected = 0;
for (const [name, from, to] of MUTATIONS) {
  test(`${name} is detected`, () => {
    let ch;
    try { ch = runComparison(load(mutate(from, to))); } catch (e) { ch = [{ pass: false, id: "crash", note: e.message }]; }
    const fails = ch.filter((c) => c.pass === false && !(c.group === "riley" && c.cls === "specification ambiguity"));
    assert.ok(fails.length > 0, "mutation survived");
    detected++;
  });
}

test("detected / planted", () => {
  assert.equal(detected, MUTATIONS.length);
  assert.ok(MUTATIONS.length >= 4);
});
