// Claude API review of #880 @9c8d7115: a QE row whose family depends on R's qbeta() path has its mean and SD
// withheld (NA) on the page, but the downloaded R check still compared R's number with NA and so reported
// "DIFFERS ... mean/sd" (and a selected-distribution mismatch) on every run, whatever R returned. The script must
// leave such a row's mean, SD and family unchecked, say so, and print R's values; other rows are checked as before.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const B = require(path.join(__dirname, "..", "fivenum-batch.js"));
const script = () => B.rScript(B.analyse(B.parseStudies(
  "study,n,min,q1,median,q3,max\nQB,6,0.0003573,0.004062,0.01614,0.05265,0.8219\nOK,84,1,3,5,9,41").studies,
  { meanMethod: "qe", sdMethod: "qe" }));

test("R check: the withheld qbeta row is not compared on mean, SD or family", () => {
  const s = script();
  assert.match(s, /undecided <- c\(TRUE, FALSE\)/);
  assert.match(s, /page\.dist <- c\(NA, "lnorm"\)/);
  assert.match(s, /if \(k %in% c\("mean", "sd"\) && undecided\[i\]\) next/);
  assert.match(s, /list\(study = "QB",[^\n]*undecided = TRUE\)/);
  assert.match(s, /NOT CHECKED/);
});

test("controls: the decided row keeps its family and values", () => {
  const s = script();
  assert.match(s, /list\(study = "OK",[^\n]*page = c\(mean = [0-9.]+, sd = [0-9.]+\), dist = "log-normal"\)/);
  assert.doesNotMatch(s.split("\n").filter(l => l.includes('study = "OK"')).join(""), /undecided/);
});
