// umbrella-overlap: one line separated by commas and another by spaces.
//   node --test umbrella-overlap/tests/mixed-separators.test.cjs
// "B: 2 3 4" beside "A: 1, 2, 3" was read as ONE study called "2 3 4": CCA 0.0% "Slight overlap".
// By hand the two reviews share 2 of 4 studies: CCA = (6 - 4) / (4*2 - 4) = 50%, very high.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const U = require("../../shared/umbrella-overlap-v1.js");
const run = t => U.overlap(U.parseReviews(t));

for (const [what, line] of [["numbers", "2 3 4"], ["PMIDs", "12345678 23456789"], ["NCT ids", "NCT00000001 NCT00000002"],
  ["DOIs", "10.1056/a1 10.1016/S0140-6736(20)30183-5"], ["a mixture", "12345678 NCT00000002"], ["the last field of a list", "9; 2 3 4"]])
  test("space-separated " + what + " on a comma page are refused by review name", () => {
    const r = run("A: 1, 2, 3\nReview B: " + line);
    assert.strictEqual(r.ok, false, JSON.stringify(r));
    assert.match(r.error, /Review B/);
    assert.match(r.error, /comma/);
  });

test("the same list in one style gives the hand value", () => {
  for (const t of ["A: 1, 2, 3\nB: 2, 3, 4", "A: 1 2 3\nB: 2 3 4", "A: 1; 2; 3\nB: 2, 3, 4"]) assert.strictEqual(run(t).cca, 0.5);
});

test("labels with spaces stay one study", () => {
  const r = run("A: Smith 2010, 4S 1994, UKPDS 33 1998\nB: Smith 2010\nC: Study 1 2, NCT00000001 (Smith)");
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.nUnique, 5);
});

test("a refusal clears the pairwise matrix of the earlier result", () => {
  const h = require("./page-harness.cjs")(), d = h.nodes["f-data"];
  d.value = "A: 1, 2\nB: 2, 3"; d.handlers.input();
  assert.match(h.nodes.matrix.innerHTML, /table/);
  d.value = "A: 1, 2\nB: 2 3"; d.handlers.input();
  assert.match(h.nodes.result.innerHTML, /separate them with commas/);
  assert.strictEqual(h.nodes.matrix.innerHTML, "");
});
