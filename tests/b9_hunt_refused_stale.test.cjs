// A refused import (unclosed quote) or one with no citations left the PREVIOUS run on screen and in both exports,
// so "download clean CSV" after a broken paste gave the last file's records (on a fresh page, the demo's).
//   node --test tests/b9_hunt_refused_stale.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { loadPage } = require("./b9_hunt_load.cjs");

const GOOD = "id,title,authors,year,journal,doi\nA,Earlier study of something,Lee K,2020,J,";
for (const [what, bad] of [["unclosed quote", 'id,title,authors,year,journal,doi\nB,"Broken,Kim J,2021,J,\nC,Third,Ng P,2022,J,'], ["blank input", "  "]]) {
  test("a refused import (" + what + ") clears the previous run", () => {
    const p = loadPage();
    assert.strictEqual(p.run(GOOD).records.length, 1);
    assert.match(p.exportClean(), /Earlier study/);
    const st = p.run(bad);
    assert.strictEqual(st.records.length, 0);
    assert.doesNotMatch(p.exportClean(), /Earlier study/);
    assert.strictEqual(p.el("m-in").textContent, "0");
  });
}
