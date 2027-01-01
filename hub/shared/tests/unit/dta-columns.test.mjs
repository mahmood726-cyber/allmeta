import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const D = require("../../../../shared/dta-columns.js");
const rd = (p) => readFileSync(new URL("../../../../" + p, import.meta.url), "utf8");

// The page's order is TP, FP, FN, TN. A table typed TP, FN, FP, TN used to be read with FP and FN swapped.
test("TP, FN, FP, TN headings are mapped, not read by position", () => {
  const r = D.normalise("study,TP,FN,FP,TN\nA,10,2,3,50");
  assert.equal(r.text, "\nA,10,3,2,50");
  assert.match(r.notes[0], /rearranged by heading/);
  assert.match(r.notes[0], /FN = column 3/);
});
test("the page's own order passes through and still names the columns", () => {
  const r = D.normalise("Study,TP,FP,FN,TN\nA,10,3,2,50");
  assert.equal(r.text, "\nA,10,3,2,50");
  assert.doesNotMatch(r.notes[0], /rearranged/);
});
test("synonyms and column order other than the standard two", () => {
  const r = D.normalise("Author\tTrue negatives\tFalse positives\tTrue positives\tFalse negatives\nA\t50\t3\t10\t2");
  assert.equal(r.text, "\nA,10,3,2,50");
});
test("a heading row it cannot map is refused, not guessed", () => {
  assert.equal(D.normalise("study,TP,FN,FP\nA,1,2,3").problems.length, 1);
  assert.equal(D.normalise("s,A,B,C,D\nA,1,2,3,4").problems.length, 1);
  assert.ok(D.normalise("study,TP,TP,FP,TN\nA,1,2,3,4").problems.length >= 1);
  assert.match(D.normalise("study,TP,FN,FP,TN,n\nA,1,2,3,4,10").problems[0], /'n'/);
});
test("a row that does not match the heading width is named", () => {
  const r = D.normalise("study,TP,FN,FP,TN\nA,1,2,3");
  assert.match(r.problems[0], /Line 2/);
});
test("no heading row: page order is used and the note says so", () => {
  const r = D.normalise("A,10,3,2,50");
  assert.equal(r.text, "A,10,3,2,50");
  assert.match(r.notes[0], /No heading row/);
});
test("covariate mode keeps the covariate last", () => {
  const r = D.normalise("study,cov,TP,FN,FP,TN\nA,x,10,2,3,50", { covariate: true });
  assert.equal(r.text, "\nA,10,3,2,50,x");
});
test("hsroc and dta-sroc load the module and call it before reading the table", () => {
  for (const p of ["hsroc/index.html", "dta-sroc/index.html"]) {
    const h = rd(p);
    assert.ok(h.includes('src="../shared/dta-columns.js"'), p);
    assert.ok(h.indexOf("AlmDtaColumns.normalise") > h.indexOf("function parseStudies"), p);
  }
});
