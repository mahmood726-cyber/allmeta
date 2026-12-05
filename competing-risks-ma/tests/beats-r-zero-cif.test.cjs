// B3 (protocol section 7): a zero cumulative incidence in one arm on the log-ratio scale. In R the study becomes
// log(0) = -Inf with a NaN variance and rma() drops it with only a generic warning; the app names the study and the reason.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const api = require("../../shared/competing-risks-ma.js");
const { oracle } = require("./compare.cjs");

test("R drops the zero-CIF study with only a generic warning", () => {
  const b = oracle.beats.B3;
  assert.deepStrictEqual(b.yi.slice(-1), ["-Inf"]);
  assert.strictEqual(b.k_input, 4);
  assert.strictEqual(b.k_used, 3);
  const w = [].concat(b.warnings).join(" ");
  assert.match(w, /omitted/);
  assert.ok(!/S4-4/.test(w), "R's warning does not name the study");
});

test("the app excludes it by name with the reason, and agrees with R on the rest", () => {
  const set = oracle.sets.find((s) => s.id === "S4-separation");
  const r = api.run(set.studies, { estimand: "logrr", horizon: 1 });
  assert.deepStrictEqual(r.excluded.map((e) => e.label), ["S4-4"]);
  assert.match(r.excluded[0].reason, /cumulative incidence is 0 in arm 1/);
  assert.ok(Math.abs(r.pooled.reml.mu - oracle.beats.B3.mu) < 5e-5);
});
