// CS and HCS (crossed-ma, covariance-structure panel): a search that runs towards a singular marginal covariance
// matrix ends without converging, and the log-likelihood printed there is rounding noise (off by whole units from a
// dense likelihood at the printed parameters), with standard errors near 1e-9. The page only said "did not bring
// the gradient below 1e-10. Treat the numbers with caution". It now says not to use them. No number changes.
// Data are generated, not research data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");
const panel = readFileSync(new URL("../../../../crossed-ma/struct-panel.js", import.meta.url), "utf8");

const CASES = [{"yi":[-0.052,0.457,-0.139,-0.01,0.212,0.608,-0.017,0.043,0.454,0.299,-0.219,0.667,0.549,-0.065,-0.176,0.188],"vi":[0.129,0.0681,0.0825,0.2054,0.1186,0.0902,0.0518,0.0277,0.2001,0.1852,0.0112,0.0377,0.0534,0.1306,0.0237,0.0508],"inner":["x0","x1","x2","x3","x0","x1","x2","x3","x0","x1","x2","x3","x0","x1","x2","x3"],"outer":["s0","s0","s0","s0","s1","s1","s1","s1","s2","s2","s2","s2","s3","s3","s3","s3"],"struct":"HCS","method":"REML","fixed":"intercept"},{"yi":[-0.101,0.463,0.621,0.31,0.46,0.306,-0.092,0.671,-0.131,0.601,-0.075,0.66,0.576,-0.151,-0.203,0.452,0.236,0.595,0.668,-0.278,-0.038,0.345,0.584,0.409],"vi":[0.0586,0.054,0.1413,0.0119,0.0375,0.1995,0.1568,0.0316,0.0616,0.1157,0.0143,0.0329,0.0535,0.124,0.1741,0.1342,0.0202,0.1942,0.0636,0.0411,0.0422,0.0503,0.1105,0.1994],"inner":["x0","x1","x2","x3","x0","x1","x2","x3","x0","x1","x2","x3","x0","x1","x2","x3","x0","x1","x2","x3","x0","x1","x2","x3"],"outer":["s0","s0","s0","s0","s1","s1","s1","s1","s2","s2","s2","s2","s3","s3","s3","s3","s4","s4","s4","s4","s5","s5","s5","s5"],"struct":"HCS","method":"REML","fixed":"intercept"}];

test("a non-converged fit at a numerically singular covariance is flagged", () => {
  for (const d of CASES) {
    const f = G.fit(d);
    assert.equal(f.converged, false);
    assert.equal(f.numericallySingular, true);
    assert.ok(f.se[0] < 1e-6, "the SE that the page would print is not an estimate: " + f.se[0]);
  }
});

test("converged fits are not flagged", () => {
  for (const d of CASES) for (const struct of ["ID", "DIAG"]) assert.equal(G.fit({ ...d, struct }).numericallySingular, false);
});

test("the panel says not to use the numbers, and the CSV carries it", () => {
  assert.match(panel, /if \(f\.numericallySingular\) h \+= '<p class="msg err" id="almst-singular" role="alert"><strong>Do not use the numbers below\./);
  assert.match(panel, /if \(f\.numericallySingular\) rows\.push\(\["warning"/);
});
