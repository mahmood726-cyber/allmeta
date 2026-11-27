/* multiplicative-ma/re-options.js -- page-local helpers for the random-effects row options (P29 parity batch 1).
 * The tau2 estimators, Knapp-Hartung and its floored (ad hoc) variant and the prediction interval come from the
 * audited shared/ma-core.js (not modified here). This file adds what metafor reports beside them and the core does
 * not: the t-test interval (rma test = "t"), H2, and the Q-test p-value (rma $QEp, upper chi-square tail).
 * Verified against R metafor 5.2.1 through the page (lane p29par, multiplicative-ma/tests/re-options.test.cjs).
 */
(function (global) {
  "use strict";
  var METHODS = ["PM", "REML", "ML", "DL", "EB", "SJ", "HE", "HS"];
  var TESTS = ["z", "t", "knha", "adhoc"];
  var TEST_NAME = { z: "z", t: "t", knha: "Knapp-Hartung", adhoc: "ad hoc Knapp-Hartung" };

  // log Gamma, Lanczos g = 7, n = 9 (relative error ~1e-15 for x > 0).
  var LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    var a = LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Regularised upper incomplete gamma Q(a, x): series for x < a + 1 (as 1 - P), Lentz continued fraction otherwise.
  function gammaQ(a, x) {
    if (!(a > 0) || isNaN(x)) return NaN;
    if (x <= 0) return 1;
    if (x === Infinity) return 0;
    var lf = a * Math.log(x) - x - lgamma(a), n;
    if (x < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (n = 0; n < 10000; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; }
      return 1 - sum * Math.exp(lf);
    }
    var FP = 1e-300, b = x + 1 - a, c = 1 / FP, d = 1 / b, h = d;
    for (n = 1; n < 10000; n++) {
      var an = -n * (n - a); b += 2;
      d = an * d + b; if (Math.abs(d) < FP) d = FP;
      c = b + an / c; if (Math.abs(c) < FP) c = FP;
      d = 1 / d; var dl = d * c; h *= dl;
      if (Math.abs(dl - 1) < 1e-16) break;
    }
    return Math.exp(lf) * h;
  }
  // P(chi2_df >= q) = pchisq(q, df, lower.tail = FALSE)
  function pchisqUpper(q, df) { return gammaQ(df / 2, q / 2); }

  // Adds the reported quantities to a shared/ma-core pool() result (which is never modified).
  // test: "z" | "t" | "knha" | "adhoc" (knha/adhoc intervals already come from pool()).
  function extend(fit, yi, vi, test, level) {
    var core = global.AlmMaCore, k = yi.length, df = k - 1, alpha = 1 - (level || 0.95);
    var sw = 0, swsq = 0;
    for (var i = 0; i < k; i++) { var w = 1 / vi[i]; sw += w; swsq += w * w; }
    var s2 = df * sw / (sw * sw - swsq);          // Higgins-Thompson typical within-study variance (metafor vt)
    var ciLo = fit.ciLo, ciHi = fit.ciHi;
    if (test === "t") { var tq = core._qt(1 - alpha / 2, df); ciLo = fit.mu - tq * fit.se; ciHi = fit.mu + tq * fit.se; }
    var pi = core.predictionInterval({ mu: fit.mu, se: fit.se, tau2: fit.tau2, k: k }, level || 0.95);
    return { method: fit.method, test: test, k: k, df: df, tau2: fit.tau2, mu: fit.mu, se: fit.se, ciLo: ciLo, ciHi: ciHi,
      I2: fit.I2, H2: (fit.tau2 + s2) / s2, Q: fit.Q, Qp: pchisqUpper(fit.Q, df),
      piLo: pi ? pi.lo : NaN, piHi: pi ? pi.hi : NaN };
  }
  function fmtP(p) { return !isFinite(p) ? "—" : p < 0.0001 ? "< 0.0001" : p.toFixed(4); }

  var api = { METHODS: METHODS, TESTS: TESTS, TEST_NAME: TEST_NAME, lgamma: lgamma, gammaQ: gammaQ,
    pchisqUpper: pchisqUpper, extend: extend, fmtP: fmtP };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMmaRe = api;
})(typeof window !== "undefined" ? window : globalThis);
