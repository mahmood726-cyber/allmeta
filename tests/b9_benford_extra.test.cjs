// B9 beyond-R: shared/benford-extra.js (applicability gate, exact/MC p, 2nd/last digit, Holm, calibration).
//   node --test tests/b9_benford_extra.test.cjs
// Hand-enumerated cases + an independent brute-force oracle (all k^n sequences). Seeded; no wall-clock.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const X = require("../shared/benford-extra.js");
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " got " + a + " want " + b);

test("second-digit Benford probabilities: sum 1, known values", () => {
  close(X.BENFORD_SECOND.reduce((a, b) => a + b, 0), 1, 1e-12);
  close(X.BENFORD_SECOND[0], 0.11968, 5e-5);
  close(X.BENFORD_SECOND[9], 0.08500, 5e-5);
});

test("digit extraction", () => {
  assert.strictEqual(X.secondDigit(1234), 2);
  assert.strictEqual(X.secondDigit(5), null);   // a bare single digit has no second digit
  assert.strictEqual(X.secondDigit(50), 0);
  assert.strictEqual(X.secondDigit(0.5), null);
  assert.strictEqual(X.secondDigit(0.0345), 4);
  assert.strictEqual(X.secondDigit(-1999), 9);
  assert.strictEqual(X.secondDigit(0), null);
  assert.strictEqual(X.lastDigit(1200), 0);       // integers keep trailing zeros
  assert.strictEqual(X.lastDigit(123), 3);
  assert.strictEqual(X.lastDigit(12), null);      // < 3 significant digits
  assert.strictEqual(X.lastDigit(12, 2), 2);
  assert.strictEqual(X.lastDigit(0.0345), 5);
  assert.strictEqual(X.lastDigit(NaN), null);
  assert.strictEqual(X.lastDigit(1200, 3, true), null);  // dropZeros: "12" has 2 digits
  assert.strictEqual(X.lastDigit(12000, 3, true), null); // "12"
  assert.strictEqual(X.lastDigit(1230, 3, true), 3);
});

test("exact p: hand enumeration k=2, n=2, p=(.5,.5)", () => {
  // tables (2,0),(1,1),(0,2) with probs .25,.5,.25; chi2 = 2,0,2
  close(X.exactP([2, 0], [0.5, 0.5]).p, 0.5, 1e-12);
  close(X.exactP([0, 2], [0.5, 0.5]).p, 0.5, 1e-12);
  close(X.exactP([1, 1], [0.5, 0.5]).p, 1, 1e-12);
});

test("exact p: hand enumeration k=2, n=3, p=(.25,.75)", () => {
  // P(c)= 27/64, 27/64, 9/64, 1/64 for c=0..3 ; chi2 = 1.7778*(c-.75)^2 -> 1.0, .111, 2.78, 9.0
  close(X.exactP([0, 3], [0.25, 0.75]).p, 37 / 64, 1e-12); // c=0: stats >= 1.0 are c=0,2,3
  close(X.exactP([1, 2], [0.25, 0.75]).p, 1, 1e-12);        // c=1: smallest stat
  close(X.exactP([2, 1], [0.25, 0.75]).p, 10 / 64, 1e-12);  // c=2: stats >= 2.78: c=2,3
  close(X.exactP([3, 0], [0.25, 0.75]).p, 1 / 64, 1e-12);
  close(X.exactP([3, 0], [0.25, 0.75]).mass, 1, 1e-12, "probability mass");
});

function brute(counts, probs, stat) { // independent oracle: enumerate every length-n sequence
  const k = probs.length, n = counts.reduce((a, b) => a + b, 0), sf = stat === "mad" ? X.madStat : X.chiSq;
  const obs = sf(counts, probs); let p = 0; const seq = new Array(n).fill(0);
  for (let m = 0; m < Math.pow(k, n); m++) {
    let t = m, w = 1; const c = new Array(k).fill(0);
    for (let i = 0; i < n; i++) { const d = t % k; t = (t - d) / k; c[d]++; w *= probs[d]; }
    if (sf(c, probs) >= obs - 1e-9) p += w;
  }
  return p;
}
test("exact p equals brute-force oracle (chi2 and MAD), k=3 n=6 and k=4 n=5", () => {
  const cases = [[[2, 2, 2], [0.2, 0.3, 0.5]], [[6, 0, 0], [0.2, 0.3, 0.5]], [[0, 1, 5], [0.2, 0.3, 0.5]], [[3, 1, 2], [0.2, 0.3, 0.5]],
    [[1, 1, 1, 2], [0.1, 0.2, 0.3, 0.4]], [[0, 0, 0, 5], [0.1, 0.2, 0.3, 0.4]], [[5, 0, 0, 0], [0.1, 0.2, 0.3, 0.4]]];
  cases.forEach(([c, p]) => ["chi2", "mad"].forEach(stat => {
    close(X.exactP(c, p, { stat }).p, brute(c, p, stat), 1e-9, JSON.stringify(c) + " " + stat);
  }));
});

test("exact p returns null when too many tables; pValue falls back to Monte Carlo then asymptotic", () => {
  const c = [30, 18, 12, 10, 8, 7, 6, 5, 4];
  assert.strictEqual(X.exactP(c, X.BENFORD_FIRST), null);
  assert.strictEqual(X.pValue(c, X.BENFORD_FIRST, { seed: 3, B: 500 }).method, "mc");
  const big = [3000, 1760, 1250, 970, 790, 670, 580, 510, 470];
  assert.strictEqual(X.pValue(big, X.BENFORD_FIRST).method, "asymptotic");
  assert.strictEqual(X.pValue([3, 2, 1, 1, 1, 1, 1, 0, 0], X.BENFORD_FIRST).method, "exact");
});

test("Monte Carlo p is seeded/reproducible and agrees with exact p", () => {
  const c = [4, 2, 1, 1, 1, 1, 1, 1, 0], pr = X.BENFORD_FIRST; // n = 12, 125970 tables
  const e = X.exactP(c, pr).p, a = X.mcP(c, pr, { B: 20000, seed: 11 }), b = X.mcP(c, pr, { B: 20000, seed: 11 });
  assert.strictEqual(a.p, b.p);
  close(a.p, e, 0.02, "MC vs exact");
  assert.ok(a.p > 0 && a.p <= 1);
});

test("Holm adjustment hand case", () => {
  const adj = X.holm([0.01, 0.04, 0.03]);
  close(adj[0], 0.03, 1e-12); close(adj[1], 0.06, 1e-12); close(adj[2], 0.06, 1e-12);
  assert.deepStrictEqual(X.holm([0.5]), [0.5]);
  close(X.holm([0.4, 0.9])[1], 0.9, 1e-12);
});

test("applicability gate", () => {
  const g1 = X.applicability([1, 10, 100, 1000, 5000]);
  assert.strictEqual(g1.rangeOk, true); assert.strictEqual(g1.nOk, false); assert.strictEqual(g1.level, "warn");
  close(g1.orders, Math.log10(5000), 1e-12);
  const narrow = []; for (let i = 0; i < 200; i++) narrow.push(0.2 + i / 1000);
  const g2 = X.applicability(narrow);
  assert.strictEqual(g2.rangeOk, false); assert.strictEqual(g2.level, "fail"); assert.ok(/NOT evidence/.test(g2.messages[0]));
  const wide = []; for (let i = 0; i < 120; i++) wide.push(Math.pow(10, (i / 119) * 3.2));
  assert.strictEqual(X.applicability(wide).pass, true);
  assert.strictEqual(X.applicability([0, NaN, -0]).level, "fail");
  assert.strictEqual(X.applicability([0, 5, 50000]).dropped, 1);
});

test("chi-square critical value and noncentral power (hand-checkable)", () => {
  close(X.chi2Crit(0.05, 8), 15.5073, 1e-3);
  close(X.chi2Crit(0.05, 1), 3.8415, 1e-3);
  close(X.ncChi2Power(0, 8, X.chi2Crit(0.05, 8)), 0.05, 1e-6);
  // df=1: power .80 at alpha .05 needs lambda = (1.95996 + 0.84162)^2 = 7.8489
  close(X.ncChi2Power(7.8489, 1, X.chi2Crit(0.05, 1)), 0.8, 2e-3);
});

test("calibration: scales as 1/sqrt(n); small n can be undetectable", () => {
  const a = X.calibrate(100), b = X.calibrate(400);
  close(a.piMin / b.piMin, 2, 1e-9);
  assert.ok(a.lambda > 15 && a.lambda < 18, "lambda df=8 power .8 ~16.0, got " + a.lambda);
  assert.strictEqual(X.calibrate(2000).detectable, true);
  assert.strictEqual(X.calibrate(5).detectable, false);
  assert.ok(/cannot reach/.test(X.calibrate(5).statement));
  assert.ok(/uniformly random/.test(a.statement));
});

test("screen: wide Benford-like data is not flagged; narrow-range data is gated", () => {
  const v = []; for (let i = 0; i < 600; i++) v.push(Math.round(Math.pow(10, 0.3 + 4 * (i + 0.5) / 600)));
  const r = X.screen(v, { seed: 5 });
  assert.strictEqual(r.gate.pass, true); assert.deepStrictEqual(r.flagged, []);
  assert.strictEqual(r.familySize, 3);
  const nar = []; for (let i = 0; i < 300; i++) nar.push(Math.round(100 + 400 * i / 300) / 100);
  const q = X.screen(nar, { seed: 5 });
  assert.strictEqual(q.gate.rangeOk, false);
  assert.ok(q.tests.filter(t => t.needsBenford).every(t => !t.interpretable));
});

test("screen: rounded-to-5 fabrication is caught by the last-digit test, not the first-digit test", () => {
  const v = []; for (let i = 0; i < 400; i++) v.push(5 * Math.round(Math.pow(10, 1.2 + 3.5 * (i + 0.5) / 400) / 5));
  const r = X.screen(v, { seed: 9 });
  assert.ok(r.flagged.indexOf("last") >= 0, "last flagged: " + JSON.stringify(r.flagged));
  assert.ok(r.flagged.indexOf("first") < 0);
});

test("screen: decimal data uses last NON-ZERO digit (uniform 1-9); trailing zeros are not a signal", () => {
  const v = []; for (let i = 0; i < 400; i++) v.push((100 + ((i * 37) % 900)) / 100); // 1.00..9.99, 2dp, parsed
  const r = X.screen(v, { seed: 4 }), last = r.tests[2];
  assert.strictEqual(last.probs.length, 9); assert.strictEqual(last.counts.length, 9);
  assert.ok(last.p > 0.05, "last-digit p on uniform decimals should not flag, got " + last.p);
});

test("screen: uniform invented first digits are caught", () => {
  const v = []; for (let d = 1; d <= 9; d++) for (let e = 1; e <= 4; e++) for (let i = 0; i < 6; i++) v.push(d * Math.pow(10, e) + 7 * i * Math.pow(10, e - 1) + 3);
  assert.ok(X.screen(v, { seed: 2 }).flagged.indexOf("first") >= 0);
});

test("asymptotic chi-square is mildly liberal at small n (true size by full enumeration, n=10, k=9: 0.0574)", () => {
  // size of the nominal 5% asymptotic test = P(chi2 >= 15.507) under Benford, summed over all C(18,8) tables
  const n = 10, p = X.BENFORD_FIRST, crit = X.chi2Crit(0.05, 8); let size = 0;
  (function rec(cell, rem, c, w) {
    if (cell === 8) { c[8] = rem; const cc = c.slice(); let ww = w, f = 1; for (let i = 1; i <= n; i++) f *= i;
      for (let i = 0; i < 9; i++) { ww *= Math.pow(p[i], cc[i]); for (let j = 2; j <= cc[i]; j++) ww /= j; }
      if (X.chiSq(cc, p) >= crit) size += ww * f; return; }
    for (let k = 0; k <= rem; k++) { c[cell] = k; rec(cell + 1, rem - k, c, w); }
  })(0, n, new Array(9).fill(0), 1);
  close(size, 0.0574, 5e-4, "enumerated size of the nominal 5% test");
  assert.ok(size > 0.055, "liberal");
});

test("page wiring: benford-screen loads the module and has the new regions", () => {
  const html = fs.readFileSync(path.resolve(__dirname, "..", "benford-screen", "index.html"), "utf8");
  assert.ok(html.includes('src="../shared/benford-extra.js"'));
  assert.ok(html.indexOf("benford-v1.js") < html.indexOf("benford-extra.js"));
  ["extra-gate", "extra-tests", "extra-calib"].forEach(id => assert.ok(html.includes('id="' + id + '"'), id));
  assert.ok(/overflow-x:\s*auto/.test(html));
});
