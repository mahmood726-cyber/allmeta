// Planted defects (registered in robma/VALIDATION_PROTOCOL.md): each mutation is applied to the engine source in
// memory and must make the comparison against the R reference fixture fail on at least one check.
"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const C = require("./psma-compare.cjs");
const SRC = fs.readFileSync(path.join(__dirname, "..", "..", "shared", "robma-psma.js"), "utf8");
const fx = C.loadFixture();
const DATA = ["S6-k3", "S3-null", "S2-selection"].map(n => fx.datasets.find(d => d.name === n));

function load(src) { const m = { exports: {} }; new Function("module", "globalThis", "window", src)(m, {}, undefined); return m.exports; }
function failures(E) {
  let n = 0;
  for (const D of DATA) {
    try { n += C.bayesChecks(E, D).checks.filter(c => !c.pass).length; } catch (e) { n += 1; }
    n += C.mlChecks(E, D).filter(c => !c.pass && c.cls !== "R limitation" && c.cls !== "R local maximum").length;
  }
  return n;
}

const MUTATIONS = [
  ["one-sided p-values computed two-sided", s => s.split("wf.sides === 2").join("true").split("sides === 2 ?").join("true ?")],
  ["selection normalising constant A_i dropped", s => s.replace("ll -= Math.log(A);", "ll -= 0;")],
  ["PEESE prior scale 5 -> 1", s => s.replace("peeseScale: 5", "peeseScale: 1")],
  ["PET regressor se -> se^2", s => s.replace('var reg = model.kind === "PET" ? sei :', 'var reg = model.kind === "PET" ? vi :')],
  ["heterogeneity prior scale 0.15 -> 0.075", s => s.replace("tauScale: 0.15", "tauScale: 0.075")],
  ["equal 1/36 prior model weights", s => s.replace("prior: 0.5 * 0.5 * b.prior", "prior: 1 / 36")],
];

test("the unmutated engine passes the same comparison (control)", () => {
  assert.equal(failures(load(SRC)), 0);
});

let detected = 0;
for (const [name, mutate] of MUTATIONS) {
  test(`planted defect is detected: ${name}`, () => {
    const src = mutate(SRC);
    assert.notEqual(src, SRC, "mutation applied");
    const n = failures(load(src));
    assert.ok(n > 0, "failing checks: " + n);
    detected++;
  });
}
test("summary: detected / planted", () => { assert.equal(detected, MUTATIONS.length, `${detected}/${MUTATIONS.length}`); });
