// Beats R: RTSA 0.2.2 asks for an 'order' column ("Please add a 'order' column in the data-set to specify the order")
// but then does data[sort(data$order), ]. sort() returns the sorted VALUES, so with order = a permutation of 1..k the
// rows are used in data order and the requested order has no effect. Evidence from the fixture: on datasets whose
// rows are not in 'order', RTSA's first look is the first ROW, not the trial with order 1. The page's allmeta
// conventions sort by the order column; its RTSA conventions reproduce RTSA (for parity) and say so in a note.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const T = require(path.join(__dirname, "..", "..", "shared", "refined-tsa.js"));
const O = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));

function zOne(r) {   // Mantel-Haenszel z of a single trial (RTSA's look-1 fixed-effect z)
  const s = T.synthesize(T.metaPrepare([r], { outcome: "RR" }), { re: "DL_HKSJ", profile: "rtsa" });
  return s.fixed.z;
}

test("RTSA's look 1 is the first data row, not the trial ordered first", () => {
  let shown = 0;
  for (const name of Object.keys(O.corpus)) {
    const ds = O.corpus[name], run = ds.runs.A1;
    if (run.error || ds.rows[0].order == null || ds.rows[0].order === 1) continue;
    const first = ds.rows[0], ordered1 = ds.rows.find((r) => r.order === 1);
    if (first.eI + first.eC === 0 || ordered1.eI + ordered1.eC === 0) continue;
    const zR = run.df.z_fixed.find((z) => z != null);
    const zRow1 = zOne(first), zOrd1 = zOne(ordered1);
    if (Math.abs(zRow1 - zOrd1) < 1e-6) continue;
    assert.ok(Math.abs(zR - zRow1) < 1e-9 * Math.max(1, Math.abs(zRow1)), name + ": RTSA look 1 = first row");
    assert.ok(Math.abs(zR - zOrd1) > 1e-6, name + ": RTSA look 1 is not the trial with order 1");
    // the page (allmeta conventions) starts with the trial ordered first
    const rows = ds.rows.map((r) => ({ study: r.study, eI: r.eI, nI: r.nI, eC: r.eC, nC: r.nC, order: r.order }));
    const res = T.analyse(rows, { outcome: "RR", mc: 0.8, profile: "allmeta", randomAdj: "D2" });
    assert.ok(Math.abs(res.looks[0].zFixed - zOrd1) < 1e-12, name + ": page look 1 = order 1");
    shown++;
  }
  assert.ok(shown >= 1, "datasets showing the effect: " + shown);
});
