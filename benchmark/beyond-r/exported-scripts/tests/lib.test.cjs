// What counts as a downloadable script, and how one desktop R run is judged.
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const { fileNames, judge, looksLikeRScript, derive } = require("../lib.cjs");

test("file names offered for download are read from source; generated-on-disk paths and comments are not", () => {
  assert.deepEqual(fileNames(`a.download = "x-check.R"; fs.writeFileSync('C:/tmp/y.R'); // Run: Rscript z.R\n var FILE = 'w.R'; fetch("core.R")`), ["w.R", "x-check.R"]);
});
test("an exit code of zero is not a reproduction: the script's own last verdict decides", () => {
  assert.equal(judge({ code: 0, stdout: "a page=1 R=1\nMATCH 7/7\n", stderr: "" }).outcome, "reproduced");
  assert.equal(judge({ code: 0, stdout: "MATCH 6/7\n", stderr: "" }).outcome, "disagrees");
  assert.equal(judge({ code: 1, stdout: "MISMATCH in 1 of 7\n", stderr: "" }).outcome, "disagrees");
  assert.equal(judge({ code: 0, stdout: "MATCH 4/4 (2 more NOT CHECKED: see above)\n", stderr: "" }).outcome, "partly-reproduced");
  assert.equal(judge({ code: 0, stdout: "estimate 0.5\n", stderr: "" }).outcome, "ran-no-comparison");
  assert.equal(judge({ code: 0, stdout: "", stderr: "" }).outcome, "ran-no-output");
  assert.equal(judge({ code: 1, stdout: "", stderr: "Error in library(foo) : there is no package called 'foo'" }).outcome, "failed");
  assert.equal(judge({ code: 1, stdout: "", stderr: "Error in library(foo) : there is no package called 'foo'" }).cause, "missing package: foo");
  assert.equal(judge({ code: null, stdout: "", stderr: "", timedOut: true }).outcome, "timed-out");
});
test("scripts with their own verdict line are read too", () => {
  const o = stdout => judge({ code: 0, stdout, stderr: "" }).outcome;
  assert.equal(o("ALL 202/202 app values reproduced\r\n"), "reproduced");
  assert.equal(o("Ahmadmeta check: 631/631 quantities match\n"), "reproduced");
  assert.equal(o("MATCH: 3 studies agree with metafor 5.2.1 conv.fivenum\n"), "reproduced");
  assert.equal(o("CHECK: MATCH - mvmeta reproduces the page's log-likelihood\n"), "reproduced");
  assert.equal(o("Ahmadmeta check: 630/631 quantities match\n"), "disagrees");
  assert.equal(o("CHECK: MISMATCH - mvmeta reached a higher log-likelihood\n"), "disagrees");
  assert.equal(o("CHECK: NOT CHECKED - mvmeta did not return\n"), "ran-no-comparison");
  assert.equal(o("Ahmadmeta check: 0/0 quantities match\n"), "disagrees");
});
test("a verdict in the script's help line is not a result", () => {
  assert.equal(judge({ code: 0, stdout: "The last line is MATCH n/n or MISMATCH.\n", stderr: "" }).outcome, "ran-no-comparison");
});
test("captured text must be an R script", () => {
  assert.ok(looksLikeRScript("# check\nlibrary(metafor)\nx <- c(1,2)\n")); assert.ok(!looksLikeRScript("<!doctype html><html></html>"));
});
test("every script name found in the source is in the ledger, as collected or with a reason", () => {
  const led = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "scripts.json"), "utf8")), have = new Set([...led.scripts, ...led.notCollected].map(s => s.app + "/" + s.file));
  const missing = derive(path.join(__dirname, "..", "..", "..", "..")).filter(s => !have.has(s.app + "/" + s.file)).map(s => s.app + "/" + s.file);
  assert.deepEqual(missing, []); assert.ok(led.notCollected.every(s => s.reason));
});
