// Pre-registered planted defects (VALIDATION_PROTOCOL.md section 7): each mutation of the engine source
// must make the R comparison fail.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const h = require("./harness.cjs");

const DEFECTS = {
  "D1 HKSJ df = k": (s) => s.replace("res.df = res.k - 1; lnp = logPT2(stat, res.k - 1);", "res.df = res.k; lnp = logPT2(stat, res.k);"),
  "D2 HKSJ p from z": (s) => s.replace("lnp = logPT2(stat, res.k - 1);", "lnp = logPNorm2(stat);"),
  "D3 nearest-rank percentiles": (s) => s.replace("return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);",
    "return sorted[Math.max(0, Math.ceil(n * p) - 1)];"),
  "D4 correction added to every study": (s) => s.replace("if (hasZeroCell(r)) {\n        if (cc === \"drop\") return;",
    "if (cc === \"drop\" && hasZeroCell(r)) return;\n      {"),
  "D5 exclude drops missing tags": (s) => s.replace("return v === null || level.values.indexOf(v) < 0; // missing tag: kept",
    "return v !== null && level.values.indexOf(v) < 0;"),
  "D6 HKSJ floor not applied": (s) => s.replace("knhaFloor: an.ci === \"hksj-floor\"", "knhaFloor: false"),
};

const fx = h.loadFixture();
let detected = 0;
for (const [name, mut] of Object.entries(DEFECTS)) {
  test("planted defect is detected: " + name, () => {
    const V = h.loadEngine(mut);
    const r = h.compareAll(V, fx);
    assert.ok(r.failures.length > 0, name + " was not detected");
    detected++;
  });
}
test("all planted defects detected", () => { assert.equal(detected, Object.keys(DEFECTS).length); });

test("the unmutated engine passes (control)", () => {
  const r = h.compareAll(h.loadEngine(), fx);
  assert.equal(r.failures.length, 0);
});
