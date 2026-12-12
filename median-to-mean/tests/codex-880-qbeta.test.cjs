// Codex review of #880 @a4a8a8b1 (still so at 4b0b6bc3): QE dropped the beta fit whenever a beta quantile came within
// 2^-53 of 1 (the emulation of R's qbeta() accuracy warning, on which estmeansd drops beta). R does not always warn
// there: qbeta(1/6, 0.006418206137022209, 0.0009999999999998899) returns 1 with no warning (R 4.6.0), while
// qbeta(1/6, 1, 0.001) returns 1 - 2^-53 with the warning. R's choice depends on qbeta's internal Newton path
// (log-x scale |log F - log p| > 3 vs probability scale |F - p| > 1e-4), which the page does not reproduce.
// n = 6, 0.0003573 / 0.004062 / 0.01614 / 0.05265 / 0.8219, QE: page Weibull mean 1540.2, SD 337757 with no flag;
// the R algorithm keeping beta (Codex, explicit R formulas and optim()) gives beta, mean 0.196718959375, SD 0.372395961334.
// The page cannot know which R does, so the row must be flagged unreliable and name the beta alternative.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const ROOT = path.join(__dirname, "..");
const M = require(path.join(ROOT, "fivenum-estmeansd.js")), B = require(path.join(ROOT, "fivenum-batch.js"));

test("QE: a beta fit dropped only by the emulated qbeta() warning is flagged, with the beta alternative named", () => {
  const s = { n: 6, min: 0.0003573, q1: 0.004062, median: 0.01614, q3: 0.05265, max: 0.8219 };
  const r = M.estimate("qe", s);
  assert.equal(r.qbetaUncertain, true, "flag");
  const w = r.warnings.join(" ");
  assert.match(w, /qbeta\(\)/);
  const m = /beta (\d+\.\d+) \/ (\d+\.\d+)/.exec(w);
  assert.ok(m, w);
  assert.ok(Math.abs(Number(m[1]) / 0.196718959375 - 1) < 1e-3 && Math.abs(Number(m[2]) / 0.372395961334 - 1) < 1e-3, m[0]);
  const res = B.analyse(B.parseStudies("study,n,min,q1,median,q3,max\nQB,6,0.0003573,0.004062,0.01614,0.05265,0.8219").studies, { meanMethod: "qe", sdMethod: "qe" });
  assert.equal(res.rows[0].unreliable, true);
});

test("QE: rows where beta was dropped but would not win anyway are not flagged for it", () => {
  const r = M.estimate("qe", { n: 84, min: 1, q1: 3, median: 5, q3: 9, max: 41 });
  assert.ok(!r.qbetaUncertain);
});

// Codex review of 63609840: the flag and the beta alternative were shown, but the primary Mean/SD cells and the CSV still
// held the Weibull result (1540.2 / 337757), which R does not give when its qbeta() does not warn (beta 0.19672 / 0.37240).
// The page cannot tell which R does, so it withholds the estimate there and names both candidates in the row notes.
test("QE: when R's qbeta() path decides the family, the row's mean and SD are withheld (NA), both candidates in the notes", () => {
  const res = B.analyse(B.parseStudies("study,n,min,q1,median,q3,max\nQB,6,0.0003573,0.004062,0.01614,0.05265,0.8219\nOK,84,1,3,5,9,41").studies, { meanMethod: "qe", sdMethod: "qe" });
  const r = res.rows[0];
  assert.ok(Number.isNaN(r.mean) && Number.isNaN(r.sd), `withheld: ${r.mean} / ${r.sd}`);
  const notes = r.notes.join(" ");
  assert.match(notes, /withheld/);
  assert.match(notes, /beta 0\.19671\d* \/ 0\.37239\d*/);
  assert.match(notes, /weibull 1540\.2\d* \/ 337757/);
  const line = B.toCSV(res).split("\r\n")[1].split(",");
  assert.equal(line[9], "NA"); assert.equal(line[10], "NA");
  assert.ok(Number.isFinite(res.rows[1].mean) && Number.isFinite(res.rows[1].sd), "other rows keep their estimates");
});
