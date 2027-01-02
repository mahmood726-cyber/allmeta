// B1 (protocol section 7): all cause-1 events in one arm. cmprsk::crr returns a finite, non-converged log sHR with a
// small SE; pooled as-is it drags the meta-analysis. The app refuses that study with the reason.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const api = require("../../shared/competing-risks-ma.js");
const { oracle } = require("./compare.cjs");

const set = oracle.sets.find((s) => s.id === "S4-separation");
const studies = set.studies;

test("crr returns a confident-looking number for a separated study (R behaviour, recorded)", () => {
  const r = oracle.beats.B1.crr_separated;
  assert.strictEqual(r.converged, false);
  assert.ok(Number.isFinite(r.coef) && r.coef < -5, "crr log sHR " + r.coef);
  assert.ok(r.se < 1, "crr SE " + r.se + " is small, so the study would get real weight");
});

test("the app refuses the separated study for sHR and csHR, naming the reason", () => {
  const a = api.analyseStudy(studies[3], null);
  assert.strictEqual(a.sd.ok, false);
  assert.match(a.sd.reason, /all events of interest in arm 0.*infinite/);
  assert.strictEqual(a.cs.ok, false);
  const run = api.run(studies, { estimand: "sd" });
  assert.deepStrictEqual(run.excluded.map((e) => e.label), ["S4-4"]);
  assert.strictEqual(run.pooled.k, 3);
});

test("pooling crr's number moves the estimate materially; the app's pooled sHR matches R once the study is excluded", () => {
  const run = api.run(studies, { estimand: "sd" });
  const withR = oracle.beats.B1.pooled_with_crr_number;
  assert.strictEqual(withR.k, 4);
  console.log(`  pooled log sHR: app (S4-4 refused) ${run.pooled.reml.mu.toFixed(4)}; R with crr's number ${withR.mu.toFixed(4)} (tau2 ${withR.tau2.toFixed(2)})`);
  assert.ok(Math.abs(run.pooled.reml.mu - withR.mu) > 1, "shift > 1 on the log scale");
  assert.ok(withR.tau2 > 10, "spurious heterogeneity from the separated study");
  const ref = set.pooled.loghr_sd_tight;
  assert.ok(Math.abs(run.pooled.reml.mu - ref.tight.reml.mu) < 1e-4);
});
