// beta-binomial-ma: pre-registered planted defects (VALIDATION_PROTOCOL.md s6). Each mutation is applied to the
// engine source in memory; the comparison with the independent reference must then fail at least one check.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const L = require("./compare-lib.cjs");

const SRC = fs.readFileSync(path.join(__dirname, "..", "..", "shared", "beta-binomial-ma.js"), "utf8");
function load(src) {
  const m = { exports: {} };
  new Function("module", "exports", "window", src)(m, m.exports, undefined);
  return m.exports;
}

const PLANTED = {
  "PD1 double-zero studies dropped": ["studies.push(lab);", "if (v[0] === 0 && v[2] === 0) { arms.pop(); arms.pop(); } studies.push(lab);"],
  "PD2 wrong overdispersion mapping (rho reported as gamma)": ["function rhoOf(g) { return g / (1 + g); }", "function rhoOf(g) { return g; }"],
  "PD3 sign flip of the treatment indicator": ["eta = b0 + b1 * A.x", "eta = b0 - b1 * A.x"],
  "PD4 profile cut-off 1.96 instead of qchisq(.95, 1)": ["var CHI1_95 = 3.841458820694124;", "var CHI1_95 = 1.959963984540054;"],
  "PD5 off-by-one in the beta-binomial product": ["for (var k = 1; k < m; k++) {", "for (var k = 1; k <= m; k++) {"],
};

test("the unmutated engine passes every IND check (control)", () => {
  const r = L.runComparison(load(SRC), { parity: false });
  assert.strictEqual(r.checks.filter((c) => !c.pass).length, 0);
});

let detected = 0;
for (const [name, [from, to]] of Object.entries(PLANTED)) {
  test("planted defect is detected: " + name, () => {
    assert.ok(SRC.includes(from), "mutation site present");
    const src = SRC.split(from).join(to);
    assert.notStrictEqual(src, SRC);
    let r;
    try { r = L.runComparison(load(src), { parity: false }); } catch (e) { detected++; return; } // a crash is detection
    const fails = r.checks.filter((c) => !c.pass);
    assert.ok(fails.length > 0, "comparison did not detect " + name);
    detected++;
  });
}
test("detected / planted", () => {
  console.log(`PLANTED detected ${detected} / ${Object.keys(PLANTED).length}`);
  assert.strictEqual(detected, Object.keys(PLANTED).length);
});
