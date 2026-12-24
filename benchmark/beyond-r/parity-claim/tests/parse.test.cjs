const test = require("node:test"), assert = require("node:assert");
const { fromStdout, fromGrid, classify, recheck } = require("../parse.cjs");

test("verdict comes from the status line; help text and other words do not count", () => {
  assert.equal(classify("R says: MATCH 7/7"), "agree");
  assert.equal(classify("18/18 live R quantities passed."), "agree");
  assert.equal(classify("17/18 live R quantities passed. FAIL: discrepancies exceed tolerance or quantities are unavailable."), "disagree");
  assert.equal(classify("MISMATCH 6/7"), "disagree");
  assert.equal(classify("MATCH 6/7"), "disagree");
  assert.equal(classify("MATCH 13/13 (2 more NOT CHECKED: see above)"), "amber");
  assert.equal(classify("PARTIAL MATCH 13/13"), "amber");
  assert.equal(classify("Downloaded x.R: it ends with MATCH n/n or MISMATCH."), "no-verdict");
  assert.equal(classify("Verify in R cannot run in this browser: package EValue"), "not-run");
  assert.equal(classify("R was not run: package x is not available"), "not-run");
  assert.equal(classify("Running R..."), "no-verdict");
  assert.equal(classify(""), "no-verdict");
});
test("a check that says it cannot run is not run, even when the same line explains the verdicts", () => {
  assert.equal(classify("Verify in R cannot run in this browser: package X is missing. Its last line is MATCH n/n or MISMATCH."), "not-run");
});
test("a check that compared nothing gave no verdict, whatever it calls itself", () => {
  assert.equal(classify("R finished: NOT CHECKED 0/24 (package gsDesign not available)"), "not-run");
  assert.equal(classify("NOT CHECKED: package IPDfromKM is not installed here"), "not-run");
  assert.equal(classify("PARTIAL MATCH 13/13 (2 more NOT CHECKED: see above)"), "amber");
});
test("a bare verdict word is read whatever case the page styles it in", () => {
  assert.equal(classify("MATCH"), "agree"); assert.equal(classify("MISMATCH"), "disagree"); assert.equal(classify("INCOMPLETE: R output lacks tau2"), "amber");
});
test("R that could not finish is not run", () => {
  assert.equal(classify("The in-browser R engine could not complete validation."), "not-run");
});
test("all passed but part not checked or skipped is partial, not full agreement", () => {
  assert.equal(classify("9/9 PASS, 2 NOT CHECKED"), "amber"); assert.equal(classify("9/9 PASS, 1 skipped"), "amber");
  assert.equal(classify("9/9 PASS"), "agree"); assert.equal(classify("8/9 PASS, 1 skipped"), "disagree");
});
test("a difference column is found under any of its usual headings", () => {
  assert.equal(fromGrid({ head: ["Field", "R (metafor)", "JS (in-page)", "|Δ|"], rows: [["mu", "0.5", "0.5", "2.0e-17"]] })[0].diff, 2e-17);
  assert.equal(fromStdout("quantity   page   R   |diff|\nk   12   12   7.0e-15  ok")[0].diff, 7e-15);
});
test("a page that says its main result is outside the check is partial", () => {
  assert.equal(classify("✅ Compared DL arithmetic agrees within tolerance. Dose-response fits are not checked."), "amber");
  assert.equal(classify("ALL MATCH\nNot this page's model: the RBesT-model posterior shown above"), "amber");
  assert.equal(fromGrid({ head: ["Metric", "R", "App (JS)", "Match"], rows: [["Q p-value", "0.2", "N/A", "not compared (R only)"], ["Q", "3", "3", "✓"]] }).length, 1);
});
test("R printed before page, without equals signs", () => {
  const r = fromStdout("OR CI upper                R 0.9488    page 0.9487    |diff| 1.0e-4  ok")[0];
  assert.deepEqual([r.label, r.page, r.r, r.diff, r.pass], ["OR CI upper", 0.9487, 0.9488, 1e-4, true]);
});
test("a results table is read by its column names", () => {
  const t = fromGrid({ head: ["Metric", "JS", "R", "|Diff|", "Tolerance", "Status"], rows: [["mu", "0.5000", "0.5001", "1.0e-4", "1e-3", "✓ PASS"], ["tau2", "0.2", "0.1", "0.1", "1e-3", "✗ FAIL"]] });
  assert.deepEqual(t.map(r => [r.label, r.page, r.r, r.diff, r.tol, r.pass]), [["mu", 0.5, 0.5001, 1e-4, 1e-3, true], ["tau2", 0.2, 0.1, 0.1, 1e-3, false]]);
  assert.deepEqual(fromGrid({ head: ["Study", "Effect"], rows: [["A", "1"]] }), []);
  assert.equal(classify("41/41 checks PASS"), "agree"); assert.equal(classify("40/41 checks PASS"), "disagree");
});
test("rows are read from each script layout used by the pages", () => {
  const a = fromStdout("x page=1.5 R=1.5000001 |diff|=1.0e-07 ok");
  assert.equal(a.length, 1); assert.equal(a[0].page, 1.5); assert.ok(Math.abs(a[0].diff - 1e-7) < 1e-12);
  const c = fromStdout("tau2                   R = 0.33     page = 0.34     |diff| = 1.0e-02   <-- MISMATCH");
  assert.deepEqual([c[0].label, c[0].page, c[0].r, c[0].pass], ["tau2", 0.34, 0.33, false]);
  const b = fromStdout(" quantity page R tol abs_diff ok\n  FE estimate -0.4303 -0.4303 1e-09 1.1e-16 TRUE\n");
  assert.equal(b.length, 1); assert.equal(b[0].tol, 1e-9); assert.equal(b[0].pass, true); assert.equal(b[0].label, "FE estimate");
});
test("a green verdict whose own rows fail is reported", () => {
  const rows = [{ label: "a", page: 1, r: 2, diff: 1, tol: 0.1, pass: true }];
  assert.equal(recheck("agree", rows).length, 1);
  assert.equal(recheck("agree", [{ label: "a", page: 1, r: 1, diff: 0, tol: 0.1, pass: true }]).length, 0);
});

test("classify: a verdict on a hidden tab comes with the indentation of the source", () => {
  assert.equal(classify("\n    \n    58/58 checks PASS\n    Excellent\n"), "agree");
  assert.equal(classify("\n    57/58 checks PASS\n"), "disagree");
  assert.equal(classify("    58/58 checks PASS\n   Not compared like with like:the intervals"), "amber");
});
