// Input sweep 30 Dec 2026: positional "label, estimate, SE" readers took the last two columns and skipped the header without reading it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const G = createRequire(import.meta.url)("../../../../shared/input-guard.js");
const P = (t) => G.check(t).problems.join(" | ");

test("a clean label, estimate, SE table (with or without a header, label with a comma and year) is not refused", () => {
  assert.deepEqual(G.check("Study,Effect,SE\nA 2001,0.5,0.1\nB 2002,0.3,0.2").problems, []);
  assert.deepEqual(G.check("# logOR\nTrial A, -0.22, 0.11\nTrial B, -0.31, 0.14").problems, []);
  assert.deepEqual(G.check("Smith, 2020, 0.5, 0.1\nJones 2019,0.3,0.2").problems, []);
});
test("SE before estimate in the headings is refused, not swapped silently", () => assert.match(P("Study,SE,Effect\nA,0.11,0.50\nB,0.12,0.30"), /SE .* before the estimate/));
test("extra columns are refused (a year or n could be read as the SE)", () => assert.match(P("Study,n,n1,n2,Effect,SE,Year\nA,80,40,40,0.5,0.11,2001"), /7 columns/));
test("three columns headed Std err are refused", () => assert.match(P("Study,SMD,Std err,Hedges g,Std err,MD,Std err\nA,0.5,0.11,0.48,0.22,5,0.33"), /7 columns/));
test("a variance heading, a natural-scale ratio heading and confidence limits are refused", () => {
  assert.match(P("Study,Effect,Variance\nA,0.5,0.0121"), /is a variance/);
  assert.match(P("Study,OR,SE\nA,1.65,0.2"), /natural scale/);
  assert.match(P("Study,Effect,CI\nA,0.3,0.1 to 0.5"), /confidence limits/);
});
test("a range, a bracketed value, a percentage and NA in the estimate or SE cell are refused", () => {
  assert.match(P("Study,Effect,SE\nA,12.3 (4.5),0.1"), /not a plain number/);
  assert.match(P("Study,Effect,SE\nA,45%,0.1"), /percentage/);
  assert.match(P("Study,Effect,SE\nA,NA,0.1"), /not a plain number/);
});
test("semicolons and a decimal comma split in two are refused", () => {
  assert.match(P("Study;Effect;SE\nA;0,25;0,12"), /semicolons/);
  assert.match(P("Study,Effect,SE\nGamma 2003,0,25,0,12"), /decimal comma/);
});
test("the four pages that read the last two columns load the guard and call it before reading a row", () => {
  for (const p of ["funnel-plot", "tsa", "webr-validator", "workbench"]) {
    const h = fs.readFileSync(new URL(`../../../../${p}/index.html`, import.meta.url), "utf8");
    assert.match(h, /<script src="\.\.\/shared\/input-guard\.js"><\/script>/, p);
    const i = h.indexOf("function parseStudies(text) {");
    assert.ok(h.slice(i, i + 400).includes("AlmInputGuard.check(text"), p + " calls the guard first");
  }
});

test("cellsHandled: a page that names its own unreadable rows is not refused for a bad cell, but still for table-wide problems", () => {
  const G = createRequire(import.meta.url)("../../../../shared/input-guard.js");
  assert.equal(G.check("S1, 1.95x, 0.8\nS2, 0.4, 0.2", { cellsHandled: true }).problems.length, 0);
  assert.ok(G.check("S1, 1.95x, 0.8\nS2, 0.4, 0.2").problems.length);
  assert.ok(G.check("label,n,estimate,se,year\nA,100,0.5,0.11,2001", { cellsHandled: true }).problems.length);
  assert.ok(G.check("label,se,estimate\nA,0.11,0.5", { cellsHandled: true }).problems.length);
});
