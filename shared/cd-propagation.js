/* shared/cd-propagation.js - confidence-distribution propagation prediction interval (Noma and Schwarzer, arXiv:2608.26527).
 * Draw tau^2 from the confidence distribution that inverts the exact distribution of Cochran's Q (the same draws pimeta's "boot"
 * uses, taken here from AlmPima.rtau2CD); given each tau^2 draw, mu ~ N(muhat(tau2), V(tau2)) with V = 1/sum w, then a future
 * true effect theta ~ N(mu, tau2). The prediction limits are empirical quantiles of theta; the same draws give intervals for mu,
 * tau^2, tau and I^2 (I^2 with the typical variance of Higgins and Thompson 2002).
 * Implemented from the paper's description; the authors' R package cdmeta (CRAN) was not read or run. Monte Carlo.
 * Browser: window.AlmCdPropagation. Node: module.exports. */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var Pima = global.AlmPima || (isNode ? require("./pima.js") : null);
  var Rate = global.AlmRateGlmm || (isNode ? require("./rate-glmm.js") : null);
  function q7(s, p) { var n = s.length, i = (n - 1) * p, lo = Math.floor(i), hi = Math.ceil(i), h = i - lo; return hi > lo ? (1 - h) * s[lo] + h * s[hi] : s[lo]; }
  function asc(a) { return Float64Array.from(a).sort(); }
  function cdPropagation(y, se, opts) {
    opts = opts || {};
    var k = y.length, i, j;
    if (k < 2 || se.length !== k) throw new RangeError("cdPropagation: need k>=2 effects with matching standard errors");
    for (i = 0; i < k; i++) if (!isFinite(y[i]) || !(se[i] > 0) || !isFinite(se[i])) throw new RangeError("cdPropagation: effects must be finite and standard errors positive");
    var B = opts.B || 10000, level = opts.level || 0.95, alpha = 1 - level, seed = opts.seed == null ? 20261223 : opts.seed;
    var rng = new Pima.Rng(seed), z = Rate._dist.qnorm;
    var o = { maxit1: 100000, eps: 1e-10, lower: 0, upper: 1000, maxit2: 1000, tol: 1.220703125e-4, sampling: "table", nodes: opts.nodes || 400 };
    var d = Pima.rtau2CD(B, y, se, rng, o), ninf = 0, nna = 0;
    var th = [], mus = [], t2s = [], i2s = [];
    var sw0 = 0, sw02 = 0; for (i = 0; i < k; i++) { var w0 = 1 / (se[i] * se[i]); sw0 += w0; sw02 += w0 * w0; }
    var typ = (k - 1) * sw0 / (sw0 * sw0 - sw02);
    for (i = 0; i < d.rnd.length; i++) {
      var t2 = d.rnd[i]; if (t2 !== t2) { nna++; continue; }
      if (t2 === Infinity) { ninf++; t2 = 1e200; }
      var sw = 0, swy = 0; for (j = 0; j < k; j++) { var w = 1 / (se[j] * se[j] + t2); sw += w; swy += w * y[j]; }
      var m = swy / sw + rng.norm() / Math.sqrt(sw);
      mus.push(m); t2s.push(t2); i2s.push(t2 / (t2 + typ)); th.push(m + Math.sqrt(t2) * rng.norm());
    }
    var a = asc(th), mm = asc(mus), tt = asc(t2s), ii = asc(i2s), lo = alpha / 2, hi = 1 - alpha / 2;
    var piLo = q7(a, lo), piHi = q7(a, hi);
    if (ninf > 0) { if (Math.abs(piLo) >= 1e90) piLo = -Infinity; if (Math.abs(piHi) >= 1e90) piHi = Infinity; }
    var mean = 0; for (i = 0; i < mm.length; i++) mean += mm[i]; mean /= mm.length;
    return { k: k, B: B, level: level, seed: seed, piLo: piLo, piHi: piHi, muLo: q7(mm, lo), muHi: q7(mm, hi), muMedian: q7(mm, 0.5), muMean: mean,
      tau2Median: q7(tt, 0.5), tau2Lo: q7(tt, lo), tau2Hi: q7(tt, hi), i2Median: q7(ii, 0.5), i2Lo: q7(ii, lo), i2Hi: q7(ii, hi),
      notes: { nNA: nna, nInf: ninf, zeroMass: d.zeroval, typicalVariance: typ } };
  }
  var api = { cdPropagation: cdPropagation };
  if (isNode) module.exports = api;
  global.AlmCdPropagation = api;
})(typeof window !== "undefined" ? window : globalThis);
