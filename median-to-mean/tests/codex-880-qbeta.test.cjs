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
