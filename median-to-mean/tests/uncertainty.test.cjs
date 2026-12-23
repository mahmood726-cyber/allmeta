// B8 uncertainty of the converted mean (median-to-mean/uncertainty.js). Run: node median-to-mean/tests/uncertainty.test.cjs
// New module: on origin/main these fail with "Cannot find module ../uncertainty.js" (that is the fail-first state).
const assert = require("assert"), U = require("../uncertainty.js"), K = require("../fivenum-estmeansd.js");
let n = 0; const t = (name, f) => { f(); n++; console.log("ok -", name); };

t("seeded: the same inputs give identical output; a different seed changes the bootstrap but not the point estimate", () => {
  const s = { n: 60, min: 0.3, q1: 0.8, median: 1.2, q3: 2.4, max: 12 }, a = U.propagate(s, { B: 150, seed: 3 }), b = U.propagate(s, { B: 150, seed: 3 }), c = U.propagate(s, { B: 150, seed: 4 });
  assert.deepStrictEqual(a, b); assert.strictEqual(a.mean, c.mean); assert.notStrictEqual(a.seConverted, c.seConverted);
});
t("a Monte Carlo error is reported with the SE (rough: it is kurtosis-based and underestimates for heavy tails at small B)", () => {
  const s = { n: 200, min: 0.05, median: 1.1, max: 31 }, a = U.propagate(s, { B: 400 });
  assert.ok(isFinite(a.seMCError) && a.seMCError > 0 && a.seMCError < a.seConverted); assert.match(a.audit, /Monte Carlo error/);
});
t("point estimate and SD are Luo's mean and Wan's SD from the page's own (R-checked) formulas", () => {
  const s = { n: 50, min: 0.4, median: 1.2, max: 9.5 }, r = U.propagate(s, { B: 100 });
  assert.strictEqual(r.mean, K.luoMean([0.4, 1.2, 9.5], 50, "S1")); assert.strictEqual(r.sd, K.wanSD([0.4, 1.2, 9.5], 50, "S1"));
  assert.strictEqual(r.seNaive, r.sd / Math.sqrt(50));
});
t("Box-Cox estimator path returns the page's Box-Cox mean and a positive SE; bias-corrected mean = mean - bootstrap bias", () => {
  const s = { n: 80, q1: 0.7, median: 1.3, q3: 2.9 }, r = U.propagate(s, { B: 100, estimator: "bc" });
  assert.strictEqual(r.mean, K.bc(s).mean); assert.ok(r.seConverted > 0); assert.ok(Math.abs(r.meanCorrected - (r.mean - r.bootBias)) < 1e-12);
});
t("refusals: negative values, unordered quantiles and n below 3 are refused (inherited from the Box-Cox fit), never estimated", () => {
  assert.throws(() => U.propagate({ n: 50, min: -1, median: 1, max: 5 }), /non-negative|negative/);
  assert.throws(() => U.propagate({ n: 50, min: 3, median: 1, max: 5 }), /order/);
  assert.throws(() => U.propagate({ n: 2, min: 1, median: 2, max: 3 }), /n must be/);
});
t("the claim: lognormal(0,1), n = 200, five-number summary, 100 seeded datasets: SD/sqrt(n) covers the population mean far less often than the bias-corrected mean with the propagated SE", () => {
  const u = U._rng(99), z = U._normal(U._rng(100)), mu = Math.exp(0.5); let naive = 0, corr = 0, biasL = 0, biasC = 0; const R = 100;
  for (let r = 0; r < R; r++) {
    const xs = Array.from({ length: 200 }, () => Math.exp(z())), s = Object.assign({ n: 200 }, U._summarise(xs, "S3")), p = U.propagate(s, { B: 100, seed: 1000 + r });
    naive += Math.abs(p.mean - mu) <= 1.959964 * p.seNaive; corr += Math.abs(p.meanCorrected - mu) <= 1.959964 * p.seConverted; biasL += p.mean - mu; biasC += p.meanCorrected - mu;
  }
  console.log("   coverage SD/sqrt(n) " + naive / R + ", corrected + propagated SE " + corr / R + "; mean error Luo " + (biasL / R).toFixed(3) + ", corrected " + (biasC / R).toFixed(3));
  assert.ok(corr / R - naive / R >= 0.15, "coverage gain " + (corr / R - naive / R)); assert.ok(Math.abs(biasC) < Math.abs(biasL));
});
console.log(n + " passed");
