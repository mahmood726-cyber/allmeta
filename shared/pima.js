/* SPDX-License-Identifier: GPL-3.0-only
 * Ported in part or in full from: pimeta 1.1.4 (GPL-3); R itself (GPL-2-or-later).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* shared/pima.js — prediction and confidence intervals for random-effects meta-analysis, as R's pimeta.
 *
 * pimeta (Nagashima, Noma, Furukawa; CRAN 1.1.4) gives, for the average effect of K studies:
 *   pima(y, se, { method }) : prediction interval  (+ the confidence interval of the same method)
 *     "boot"  parametric bootstrap from the confidence distribution of tau^2   (Nagashima et al., SMMR 2019;28:1689)
 *     "HTS"   DerSimonian-Laird tau^2, approximate variance, t(K-2)             (Higgins, Thompson, Spiegelhalter 2009)
 *     "HK" "SJ" "KR" "APX"  REML tau^2 with Hartung / bias-corrected Sidik-Jonkman / Kenward-Roger / approximate
 *                             variance                                           (Partlett and Riley, Stat Med 2017)
 *   cima(y, se, { method }) : confidence interval only; the same methods as pima ("DL" = "HTS") and
 *     "PL" profile likelihood (Hardy and Thompson 1996), "BC" Bartlett-corrected profile likelihood.
 *
 * The default is a line-by-line port of the R code of pimeta 1.1.4, including its own stopping rules: its REML and ML
 * estimates of tau^2 stop when the change is below 1e-5 (relative to 1 + tau^2), and the PL and BC limits come from
 * uniroot() with the default tolerance (about 1.2e-4). The page therefore agrees with the package, not with an exact
 * maximum; the distance to the exact value is reported by the tests. The optional tight mode uses two damped
 * iteration starts and compares their likelihoods with the zero boundary, with tighter stopping tolerances.
 *
 * The bootstrap reproduces R's random number stream (Mersenne-Twister seeded as set.seed(seed), inversion normals,
 * rt() through rgamma): the same seed gives the same interval as pimeta::pima(..., method = "boot", seed = seed).
 * The confidence distribution of tau^2 is inverted exactly at "nodes" points and interpolated (monotone cubic,
 * sampling = "table", the pimeta 1.1.4 default) or inverted for every draw (sampling = "exact").
 *
 * Browser: window.AlmPima. Node: module.exports.
 */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var Rate = global.AlmRateGlmm || (isNode ? require("./rate-glmm.js") : null);
  var qnorm = Rate._dist.qnorm, pnormUpper = Rate._dist.pnormUpper;
  var EPS = 2.220446049250313e-16;

  function qt(p, df) {
    var t = Rate._dist.qt(p, df);
    if (Math.abs(t) <= 1e100) return t;
    // In this extreme tail, t*t overflows in the ordinary solver. Invert
    // I_x(a, 1/2) = x^a / (a*B(a, 1/2)) * (1 + O(x)), x = df/(df+t*t),
    // in log space; the omitted O(x) term is below floating-point precision.
    // Only exp(logT) decides overflow, preserving representable large quantiles.
    var a = df / 2, lg = Rate._dist.lgamma;
    var logT = 0.5 * Math.log(df) - (Math.log(2 * Math.min(p, 1 - p)) + lg(1 + a) + lg(0.5) - lg(a + 0.5)) / df;
    return (p > 0.5 ? 1 : -1) * Math.exp(logT);
  }
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function qchisq1(p) { var z = qnorm(0.5 + p / 2); return z * z; }   // qchisq(p, 1)
  function pnorm(z) { return 1 - pnormUpper(z); }

  // ---------------------------------------------------------------- R's random number generator
  function Rng(seed) {
    var s = (seed | 0) >>> 0, j, i;
    for (j = 0; j < 50; j++) s = (Math.imul(69069, s) + 1) >>> 0;
    var seeds = new Uint32Array(625);
    for (j = 0; j < 625; j++) { s = (Math.imul(69069, s) + 1) >>> 0; seeds[j] = s; }
    this.mt = seeds.subarray(1); this.mti = 624;
    var N = 624, M = 397, self = this;
    function genrand() {
      var mt = self.mt, y, kk, mag = [0, 0x9908b0df];
      if (self.mti >= N) {
        for (kk = 0; kk < N - M; kk++) { y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff); mt[kk] = mt[kk + M] ^ (y >>> 1) ^ mag[y & 1]; }
        for (; kk < N - 1; kk++) { y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff); mt[kk] = mt[kk + (M - N)] ^ (y >>> 1) ^ mag[y & 1]; }
        y = (mt[N - 1] & 0x80000000) | (mt[0] & 0x7fffffff); mt[N - 1] = mt[M - 1] ^ (y >>> 1) ^ mag[y & 1];
        self.mti = 0;
      }
      y = mt[self.mti++];
      y ^= (y >>> 11); y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= (y >>> 18);
      return (y >>> 0) * 2.3283064365386963e-10;
    }
    var i2_32m1 = 2.328306437080797e-10;
    this.unif = function () { var x = genrand(); if (x <= 0) return 0.5 * i2_32m1; if (1 - x <= 0) return 1 - 0.5 * i2_32m1; return x; };
  }
  var EXPQ = [0.6931471805599453, 0.9333736875190459, 0.9888777961838675, 0.9984959252914960, 0.9998292811061389, 0.9999833164100727,
    0.9999985691438767, 0.9999998906925558, 0.9999999924734159, 0.9999999995283275, 0.9999999999728814, 0.9999999999985598,
    0.9999999999999289, 0.9999999999999968, 0.9999999999999999, 1.0];
  Rng.prototype.norm = function () { var u1 = this.unif(); u1 = Math.floor(134217728 * u1) + this.unif(); return qnorm(u1 / 134217728); };
  Rng.prototype.exp = function () {
    var a = 0, u = this.unif();
    while (u <= 0 || u >= 1) u = this.unif();
    for (;;) { u += u; if (u > 1) break; a += EXPQ[0]; }
    u -= 1;
    if (u <= EXPQ[0]) return a + u;
    var i = 0, ustar = this.unif(), umin = ustar;
    do { ustar = this.unif(); if (umin > ustar) umin = ustar; i++; } while (u > EXPQ[i]);
    return a + umin * EXPQ[0];
  };
  // rgamma(a, scale) of R (Ahrens-Dieter GD for a >= 1, GS for a < 1)
  Rng.prototype.gamma = function (a, scale) {
    var sqrt32 = 5.656854, expM1 = 0.36787944117144232159;
    var q1 = 0.04166669, q2 = 0.02083148, q3 = 0.00801191, q4 = 0.00144121, q5 = -7.388e-5, q6 = 2.4511e-4, q7 = 2.424e-4;
    var a1 = 0.3333333, a2 = -0.250003, a3 = 0.2000062, a4 = -0.1662921, a5 = 0.1423657, a6 = -0.1367177, a7 = 0.1233795;
    var e, p, q, r, t, u, v, w, x, retVal;
    if (a < 1) {
      e = 1 + expM1 * a;
      for (;;) {
        p = e * this.unif();
        if (p >= 1) { x = -Math.log((e - p) / a); if (this.exp() >= (1 - a) * Math.log(x)) break; }
        else { x = Math.exp(Math.log(p) / a); if (this.exp() >= x) break; }
      }
      return scale * x;
    }
    var s2 = a - 0.5, s = Math.sqrt(s2), d = sqrt32 - s * 12;
    t = this.norm(); x = s + 0.5 * t; retVal = x * x;
    if (t >= 0) return scale * retVal;
    u = this.unif();
    if (d * u <= t * t * t) return scale * retVal;
    r = 1 / a;
    var q0 = ((((((q7 * r + q6) * r + q5) * r + q4) * r + q3) * r + q2) * r + q1) * r, b, si, c;
    if (a <= 3.686) { b = 0.463 + s + 0.178 * s2; si = 1.235; c = 0.195 / s - 0.079 + 0.16 * s; }
    else if (a <= 13.022) { b = 1.654 + 0.0076 * s2; si = 1.68 / s + 0.275; c = 0.062 / s + 0.024; }
    else { b = 1.77; si = 0.75; c = 0.1515 / s; }
    if (x > 0) {
      v = t / (s + s);
      if (Math.abs(v) <= 0.25) q = q0 + 0.5 * t * t * ((((((a7 * v + a6) * v + a5) * v + a4) * v + a3) * v + a2) * v + a1) * v;
      else q = q0 - s * t + 0.25 * t * t + (s2 + s2) * Math.log(1 + v);
      if (Math.log(1 - u) <= q) return scale * retVal;
    }
    for (;;) {
      e = this.exp(); u = this.unif(); u = u + u - 1;
      t = u < 0 ? b - si * e : b + si * e;
      if (t >= -0.71874483771719) {
        v = t / (s + s);
        if (Math.abs(v) <= 0.25) q = q0 + 0.5 * t * t * ((((((a7 * v + a6) * v + a5) * v + a4) * v + a3) * v + a2) * v + a1) * v;
        else q = q0 - s * t + 0.25 * t * t + (s2 + s2) * Math.log(1 + v);
        if (q > 0) { w = Math.expm1(q); if (c * Math.abs(u) <= w * Math.exp(e - 0.5 * t * t)) break; }
      }
    }
    x = s + 0.5 * t;
    return scale * x * x;
  };
  Rng.prototype.t = function (df) { var num = this.norm(); return num / Math.sqrt(this.gamma(df / 2, 2) / df); };

  // ---------------------------------------------------------------- tau^2 estimators of pimeta
  function tau2DL(y, se) {
    var k = y.length, vi = se.map(function (s) { return 1 / (s * s); }), sv = sum(vi), sv2 = sum(vi.map(function (v) { return v * v; }));
    var m = sum(vi.map(function (v, i) { return v * y[i]; })) / sv, Q = 0;
    for (var i = 0; i < k; i++) Q += vi[i] * (y[i] - m) * (y[i] - m);
    return { tau2h: Math.max(0, (function (dlScale) { return (vi).length < 2 || !(dlScale > 0) ? 0 : (Q - (k - 1)) / dlScale; })(/* dl-scale:b6060eb5a9 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(vi, sv))), Q: Q };
  }
  // The REML / ML / profile fixed-point iterations of pimeta (stop at a relative change below 1e-5).
  function iterate(y, se, maxiter, tiFn, tol, logLik) {
    tol = tol || 1e-5;
    var tau2h = tau2DL(y, se).tau2h, r = 0, autoadj = 0, stepadj = 0.5;
    if (tol < 1e-5) {
      // A negative update is not evidence that the likelihood is maximized at zero.
      // In tight mode use damped, nonnegative updates from both DL and the sample
      // variance: DL can lie in the basin of a boundary local maximum. Compare
      // the converged candidates with the boundary using the actual likelihood.
      var mean = sum(y) / y.length, variance = sum(y.map(function (v) { return (v - mean) * (v - mean); })) / (y.length - 1);
      var starts = [tau2h, variance], best = 0, bestLL = logLik(0);
      for (var j = 0; j < starts.length; j++) {
        tau2h = starts[j];
        for (r = 0; r < maxiter; r++) {
          var weights = se.map(function (s) { return 1 / (s * s + tau2h); });
          var target = tiFn(weights), next = Math.max(0, tau2h + 0.5 * (target - tau2h));
          if (!isFinite(next)) throw new Error("The heterogeneity variance (tau^2) could not be calculated.");
          if (Math.abs(next - tau2h) / (1 + tau2h) < tol) { tau2h = next; break; }
          tau2h = next;
        }
        if (r === maxiter) throw new Error("The heterogeneity variance (tau^2) could not be calculated.");
        var value = logLik(tau2h);
        if (value > bestLL) { best = tau2h; bestLL = value; }
      }
      return best;
    }
    for (;;) {
      var wi = se.map(function (s) { return 1 / (s * s + tau2h); }), ti = tiFn(wi);
      if (ti <= 0) return 0;
      if (Math.abs(ti - tau2h) / (1 + tau2h) < tol) return tau2h;
      if (r === maxiter && autoadj === 1) throw new Error("The heterogeneity variance (tau^2) could not be calculated.");
      else if (r === maxiter && autoadj === 0) { r = 0; autoadj = 1; }
      else if (autoadj === 1) { r++; tau2h = tau2h + (ti - tau2h) * stepadj; }
      else { r++; tau2h = ti; }
    }
  }
  function wmean(y, wi) { return sum(wi.map(function (w, i) { return w * y[i]; })) / sum(wi); }
  function tau2REML(y, se, maxiter, tol) {
    // An explicit tolerance applies in dimensionless coordinates (centred, divided by the largest SE), so the stopping rule
    // does not depend on the unit of the outcome; the variance is returned in the original units. The default
    // (no tolerance) path is pimeta's own rule and is unchanged.
    var scale = 1;
    if (tol) {
      scale = Math.max.apply(null, se);
      var center = y[0];
      y = y.map(function (v) { return (v - center) / scale; });
      se = se.map(function (v) { return v / scale; });
    }
    return scale * scale * iterate(y, se, maxiter || 100, function (wi) {
      var m = wmean(y, wi), sw = sum(wi), num = 0, den = 0;
      for (var i = 0; i < y.length; i++) { num += wi[i] * wi[i] * ((y[i] - m) * (y[i] - m) + 1 / sw - se[i] * se[i]); den += wi[i] * wi[i]; }
      return num / den;
    }, tol, function (t) {
      var w = se.map(function (s) { return 1 / (s * s + t); });
      return ll(wmean(y, w), t, y, se) - 0.5 * Math.log(sum(w));
    });
  }
  function tau2ML(y, se, maxiter, tol) {
    return iterate(y, se, maxiter || 100, function (wi) {
      var m = wmean(y, wi), num = 0, den = 0;
      for (var i = 0; i < y.length; i++) { num += wi[i] * wi[i] * ((y[i] - m) * (y[i] - m) - se[i] * se[i]); den += wi[i] * wi[i]; }
      return num / den;
    }, tol, function (t) {
      var w = se.map(function (s) { return 1 / (s * s + t); });
      return ll(wmean(y, w), t, y, se);
    });
  }
  function tau2PL(mu, y, se, maxiter, tol) {
    return iterate(y, se, maxiter || 100, function (wi) {
      var num = 0, den = 0;
      for (var i = 0; i < y.length; i++) { num += wi[i] * wi[i] * ((y[i] - mu) * (y[i] - mu) - se[i] * se[i]); den += wi[i] * wi[i]; }
      return num / den;
    }, tol, function (t) { return ll(mu, t, y, se); });
  }
  function i2h(se, tau2h) {
    var k = se.length, wi = se.map(function (s) { return 1 / (s * s); }), sw = sum(wi), sw2 = sum(wi.map(function (w) { return w * w; }));
    var s2h = sw * (k - 1) / (sw * sw - sw2);
    return 100 * tau2h / (s2h + tau2h);
  }

  // ---------------------------------------------------------------- closed-form methods
  function fin(r, y, se, alpha, method) {
    r.method = method; r.alpha = alpha; r.K = y.length; r.i2h = i2h(se, r.tau2h); r.y = y; r.se = se; return r;
  }
  function hts(y, se, alpha) {
    var k = y.length, tau2h = tau2DL(y, se).tau2h, w = se.map(function (s) { return 1 / (s * s + tau2h); });
    var muhat = wmean(y, w), vmuhat = 1 / sum(w), tp = qt(1 - alpha / 2, k - 2), tc = qt(1 - alpha / 2, k - 1);
    return fin({ muhat: muhat, lpi: muhat - tp * Math.sqrt(tau2h + vmuhat), upi: muhat + tp * Math.sqrt(tau2h + vmuhat),
      lci: muhat - tc * Math.sqrt(vmuhat), uci: muhat + tc * Math.sqrt(vmuhat), tau2h: tau2h, vmuhat: vmuhat, nup: k - 2, nuc: k - 1 }, y, se, alpha, "HTS");
  }
  function htsreml(y, se, alpha, vartype, maxiter, tight) {
    var k = y.length, tau2h = tight ? tau2REML(y, se, 100000, 1e-13) : tau2REML(y, se, maxiter), w = se.map(function (s) { return 1 / (s * s + tau2h); });
    var muhat = wmean(y, w), w1 = sum(w), w2 = sum(w.map(function (x) { return x * x; })), w3 = sum(w.map(function (x) { return x * x * x; }));
    var nup = k - 2, nuc = k - 1, vmuhat, method, i;
    if (vartype === "HK") {
      var q = 0; for (i = 0; i < k; i++) q += w[i] * (y[i] - muhat) * (y[i] - muhat);
      vmuhat = Math.max(1, q / (k - 1)) / w1; method = "HK";
    } else if (vartype === "SJBC") {
      var t = 0;
      for (i = 0; i < k; i++) {
        var lambda = se[i] * se[i] + tau2h, h = 2 * w[i] / w1 - sum(w.map(function (x, j) { return x * x * (se[j] * se[j] + tau2h); })) / (lambda * w1 * w1);
        // pimeta: h <- 2*w/w1p - sum(w^2*lambda)/(lambda*w1p^2), where lambda is the vector sigma^2 + tau2h
        t += w[i] * w[i] * (y[i] - muhat) * (y[i] - muhat) / (1 - h);
      }
      vmuhat = t / (w1 * w1); method = "SJ";
    } else if (vartype === "KR") {
      var IE = w2 * 0.5 - w3 / w1 + 0.5 * Math.pow(w2 / w1, 2);
      vmuhat = (1 + 2 * (w3 / w1 - Math.pow(w2 / w1, 2)) / IE) / w1;
      nup = 2 * IE / Math.pow(vmuhat * w2, 2) - 1; nuc = 2 * IE / Math.pow(vmuhat * w2, 2); method = "KR";
    } else { vmuhat = 1 / w1; method = "APX"; }
    // R: qt() of a degree of freedom at or below 0 is NaN, so the limits are missing (KR with few studies gives nu - 1 <= 0)
    var tp = nup > 0 ? qt(1 - alpha / 2, nup) : NaN, tc = nuc > 0 ? qt(1 - alpha / 2, nuc) : NaN;
    return fin({ muhat: muhat, lpi: muhat - tp * Math.sqrt(tau2h + vmuhat), upi: muhat + tp * Math.sqrt(tau2h + vmuhat),
      lci: muhat - tc * Math.sqrt(vmuhat), uci: muhat + tc * Math.sqrt(vmuhat), tau2h: tau2h, vmuhat: vmuhat, nup: nup, nuc: nuc }, y, se, alpha, method);
  }

  // ---------------------------------------------------------------- uniroot (R's zeroin) and likelihood intervals
  // R's uniroot() (R_zeroin2 of src/library/stats/src/zeroin.c), default tol = .Machine$double.eps^0.25, maxiter = 1000
  function zeroin(f, lower, upper, tol, maxit) {
    var a = lower, b = upper, fa = f(a), fb = f(b), c, fc, tolHalf, tolAct, newStep, prevStep, p, q, t1, t2, cb, left;
    if (fa * fb > 0) return { status: 1 };
    if (fa === 0) return { root: a, status: 0 };
    if (fb === 0) return { root: b, status: 0 };
    c = a; fc = fa; tolHalf = tol / 2; left = maxit + 1;
    while (left--) {
      prevStep = b - a;
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      newStep = (c - b) / 2; tolAct = 2 * EPS * Math.abs(b) + tolHalf;
      if (fb === 0 || Math.abs(newStep) <= tolAct) return { root: b, status: 0 };
      if (Math.abs(prevStep) >= tolAct && Math.abs(fa) > Math.abs(fb)) {
        cb = c - b;
        if (a === c) { t1 = fb / fa; p = cb * t1; q = 1 - t1; }
        else { q = fa / fc; t1 = fb / fc; t2 = fb / fa; p = t2 * (cb * q * (q - t1) - (b - a) * (t1 - 1)); q = (q - 1) * (t1 - 1) * (t2 - 1); }
        if (p > 0) q = -q; else p = -p;
        if (p < (0.75 * cb * q - Math.abs(tolAct * q) / 2) && p < Math.abs(prevStep * q / 2)) newStep = p / q;
      }
      if (Math.abs(newStep) < tolAct) newStep = newStep > 0 ? tolAct : -tolAct;
      a = b; fa = fb; b += newStep; fb = f(b);
      if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) { c = a; fc = fa; }
    }
    return { root: b, status: 3 };
  }
  var R_UNIROOT_TOL = Math.pow(EPS, 0.25);
  function ll(mu, tau2, y, se) {
    var s1 = 0, s2 = 0;
    for (var i = 0; i < y.length; i++) { var v = se[i] * se[i] + tau2; s1 += Math.log(v); s2 += (y[i] - mu) * (y[i] - mu) / v; }
    return -0.5 * s1 - 0.5 * s2;
  }
  function likelihoodCI(y, se, alpha, bartlett, tight) {
    // Solve in dimensionless, centred coordinates: the variance iteration and the root tolerance must not depend on
    // the unit of the outcome (pimeta's absolute tolerances stopped early on small scales).
    var originalY = y, originalSE = se, center = y[0], scale = Math.max.apply(null, se);
    y = y.map(function (v) { return (v - center) / scale; });
    se = se.map(function (v) { return v / scale; });
    var itol = tight ? 1e-13 : 1e-10;
    var tau2h = tau2ML(y, se, 100000, itol), rtol = tight ? 1e-12 : 1e-10, w = se.map(function (s) { return 1 / (s * s + tau2h); }), muhat = wmean(y, w), step = 10 * Math.sqrt(1 / sum(w));
    var crit = qchisq1(1 - alpha), ll0 = ll(muhat, tau2h, y, se);
    var peqn = function (mu) {
      var t2 = tau2PL(mu, y, se, 100000, itol), c = 0.5;
      if (bartlett) {
        var v = se.map(function (s) { return s * s + t2; });
        c = 0.5 + sum(v.map(function (x) { return Math.pow(x, -3); })) / (sum(v.map(function (x) { return 1 / x; })) * sum(v.map(function (x) { return Math.pow(x, -2); })));
      }
      return ll(mu, t2, y, se) - ll0 + c * crit;
    };
    var upper = muhat + step, n = 0;
    while (peqn(upper) > 0 && n++ < 1000) upper += step;
    var ru = zeroin(peqn, muhat, upper, rtol, 1000);
    var lower = muhat - step; n = 0;
    while (peqn(lower) > 0 && n++ < 1000) lower -= step;
    var rl = zeroin(peqn, lower, muhat, rtol, 1000);
    if (ru.status || rl.status) throw new Error("Could not find a solution. Try another estimator.");
    return fin({ muhat: center + scale * muhat, lci: center + scale * rl.root, uci: center + scale * ru.root,
      tau2h: scale * scale * tau2h, vmuhat: null, nuc: NaN }, originalY, originalSE, alpha, bartlett ? "BC" : "PL");
  }

  // ---------------------------------------------------------------- bootstrap (confidence distribution of tau^2)
  // symmetric eigenvalues (Householder tridiagonalisation, then QL with implicit shifts); ascending
  function eigvals(A, n) {
    var a = A.map(function (r) { return r.slice(); }), d = new Array(n), e = new Array(n), i, j, k, l, f, g, h, hh, scale;
    for (i = n - 1; i > 0; i--) {
      l = i - 1; h = scale = 0;
      if (l > 0) {
        for (k = 0; k <= l; k++) scale += Math.abs(a[i][k]);
        if (scale === 0) e[i] = a[i][l];
        else {
          for (k = 0; k <= l; k++) { a[i][k] /= scale; h += a[i][k] * a[i][k]; }
          f = a[i][l]; g = f >= 0 ? -Math.sqrt(h) : Math.sqrt(h); e[i] = scale * g; h -= f * g; a[i][l] = f - g; f = 0;
          for (j = 0; j <= l; j++) {
            g = 0;
            for (k = 0; k <= j; k++) g += a[j][k] * a[i][k];
            for (k = j + 1; k <= l; k++) g += a[k][j] * a[i][k];
            e[j] = g / h; f += e[j] * a[i][j];
          }
          hh = f / (h + h);
          for (j = 0; j <= l; j++) { f = a[i][j]; e[j] = g = e[j] - hh * f; for (k = 0; k <= j; k++) a[j][k] -= f * e[k] + g * a[i][k]; }
        }
      } else e[i] = a[i][l];
      d[i] = h;
    }
    for (i = 0; i < n; i++) d[i] = a[i][i];
    for (i = 1; i < n; i++) e[i - 1] = e[i];
    e[n - 1] = 0;
    for (l = 0; l < n; l++) {
      var iter = 0, m;
      do {
        for (m = l; m < n - 1; m++) { var dd = Math.abs(d[m]) + Math.abs(d[m + 1]); if (Math.abs(e[m]) <= EPS * dd) break; }
        if (m !== l) {
          if (iter++ === 60) throw new Error("eigenvalue iteration did not converge");
          g = (d[l + 1] - d[l]) / (2 * e[l]); var r = Math.hypot(g, 1); g = d[m] - d[l] + e[l] / (g + (g >= 0 ? Math.abs(r) : -Math.abs(r)));
          var s = 1, c = 1, p = 0, ii, bail = false;
          for (ii = m - 1; ii >= l; ii--) {
            f = s * e[ii]; var b = c * e[ii]; r = Math.hypot(f, g); e[ii + 1] = r;
            if (r === 0) { d[ii + 1] -= p; e[m] = 0; bail = true; break; }
            s = f / r; c = g / r; g = d[ii + 1] - p; r = (d[ii] - g) * s + 2 * c * b; p = s * r; d[ii + 1] = g + p; g = c * r - b;
          }
          if (bail) continue;
          d[l] -= p; e[l] = g; e[m] = 0;
        }
      } while (m !== l);
    }
    return d.sort(function (x, y) { return x - y; });
  }
  // Farebrother (1984, AS 204) for a positive combination of chi-squares(1); as pimeta's pQCpp (mode = 1)
  function pQ(qa, lambda, maxit, eps) {
    var n = lambda.length, i, k, m, hold, beta = lambda[0], sm = lambda[0], tol = -200;
    if (n < 1 || qa < 0 || maxit < 1 || eps < 0) return { prob: -2, ifault: 2 };
    for (i = 0; i < n; i++) { hold = lambda[i]; if (hold <= 0) return { prob: -7, ifault: -i }; if (beta > hold) beta = hold; if (sm < hold) sm = hold; }
    var gamma = new Array(n), theta = new Array(n), a = new Array(maxit), b = new Array(maxit);
    k = 0; var prod = 1;
    for (i = 0; i < n; i++) { hold = beta / lambda[i]; gamma[i] = 1 - hold; prod *= hold; k++; theta[i] = 1; }
    var ao = Math.exp(0.5 * Math.log(prod));
    if (ao <= 0) return { prob: 0, ifault: 1 };
    var z = qa / beta, lans, dans, pans, s1, i0, ifault = 0, prob;
    if (k % 2 === 0) { i0 = 2; lans = -0.5 * z; dans = Math.exp(lans); pans = 1 - dans; }
    else { i0 = 1; lans = -0.5 * (z + Math.log(z)) - 0.22579135264473; dans = Math.exp(lans); pans = pnorm(Math.sqrt(z)) - pnorm(-Math.sqrt(z)); }
    k -= 2;
    for (var j = i0; j <= k; j += 2) { if (lans < tol) { lans += Math.log(z / j); dans = Math.exp(lans); } else dans = dans * z / j; pans -= dans; }
    prob = pans;
    var eps2 = eps / ao, aoinv = 1 / ao, sm2 = aoinv - 1, flg = 0;
    for (m = 1; m < maxit + 1; m++) {
      s1 = 0;
      for (i = 0; i < n; i++) { hold = theta[i] * gamma[i]; theta[i] = hold; s1 += hold; }
      s1 *= 0.5; b[m - 1] = s1;
      for (i = m - 1; i > 0; i--) s1 += b[i - 1] * a[m - i - 1];
      s1 /= m; a[m - 1] = s1;
      k += 2;
      if (lans < tol) { lans += Math.log(z / k); dans = Math.exp(lans); } else dans = dans * z / k;
      pans -= dans; sm2 -= s1; s1 = pans * s1; prob += s1;
      if (prob < -aoinv) { return { prob: -3, ifault: 3 }; }
      if (Math.abs(pans * sm2) < eps2 && Math.abs(s1) < eps2) { ifault = 0; flg = 1; break; }
    }
    if (!flg) ifault = 4;
    prob = ao * prob;
    if (prob < 0 || prob > 1) ifault += 5; else if (dans < 0) ifault += 6;
    return { prob: prob, ifault: ifault };
  }
  function getA(sn) {
    var k = sn.length, w = sn.map(function (s) { return 1 / (s * s); }), sw = sum(w), A = [], i, j;
    for (i = 0; i < k; i++) { A.push([]); for (j = 0; j < k; j++) A[i].push((i === j ? w[i] : 0) - w[i] * w[j] / sw); }
    return A;
  }
  // 1 - Pr(Q <= qa | tau2) - alpha (side 0)
  function fx(tau2, alpha, qa, sn, A, maxit, eps) {
    var k = sn.length, z = sn.map(function (s) { return Math.sqrt(s * s + tau2); }), Z = [], i, j;
    for (i = 0; i < k; i++) { Z.push([]); for (j = 0; j < k; j++) Z[i].push(z[i] * A[i][j] * z[j]); }
    var lam = eigvals(Z, k).slice(1);
    var r = pQ(qa, lam, maxit, eps);
    if (r.ifault !== 0 || !isFinite(r.prob) || r.prob < 0 || r.prob > 1) {
      throw new Error("Bootstrap unavailable: Farebrother probability calculation failed (ifault=" + r.ifault + ").");
    }
    return 1 - r.prob - alpha;
  }
  function findRootTau2(u, qa, sn, A, maxit, eps, lower, upper, maxit2, tol) {
    var f = function (t) { return fx(t, u, qa, sn, A, maxit, eps); };
    var a = lower, b = upper, fa = f(a), fb = f(b), tol1, iter = 0, c, fc, d, e, xm, p, q, r, s;
    if (fa * fb >= 0) return { tau2: NaN, status: 1 };
    c = a; fc = fa; d = b - a; e = d;
    for (;;) {
      iter++;
      if (fa !== fa || fb !== fb) return { tau2: NaN, status: 2 };
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      tol1 = 2 * EPS * Math.abs(b) + 0.5 * tol; xm = 0.5 * (c - b);
      if (Math.abs(xm) <= tol1 || fb === 0) return { tau2: b, status: 0 };
      if (Math.abs(e) < tol1 && Math.abs(fa) <= Math.abs(fb)) { d = xm; e = d; }
      else {
        if (a !== c) { q = fa / fc; r = fb / fc; s = fb / fa; p = s * (2 * xm * q * (q - r) - (b - a) * (r - 1)); q = (q - 1) * (r - 1) * (s - 1); }
        else { s = fb / fa; p = 2 * xm * s; q = 1 - s; }
        if (p > 0) q = -q;
        p = Math.abs(p);
        if (2 * p < 3 * xm * q - Math.abs(tol1 * q) && p < Math.abs(0.5 * e * q)) { e = d; d = p / q; } else { d = xm; e = d; }
      }
      a = b; fa = fb;
      if (Math.abs(d) > tol1) b += d; else b += xm < 0 ? -tol1 : tol1;
      fb = f(b);
      if (fb * (fc / Math.abs(fc)) > 0) { c = a; fc = fa; d = b - a; e = d; }
      if (iter >= maxit2) return { tau2: b, status: 3 };
    }
  }
  function findRootGrow(u, qa, sn, A, maxit, eps, lower, mupper, maxit2, tol) {
    var k = sn.length, lo = lower, hi = Math.max(2 * lower, 10 * (1 + qa / (k - 1)));
    while (hi < mupper) { var f = fx(hi, u, qa, sn, A, maxit, eps); if (!(f < 0)) break; lo = hi; hi *= 100; }
    return findRootTau2(u, qa, sn, A, maxit, eps, lo, Math.min(hi, mupper), maxit2, tol);
  }
  // monotone piecewise cubic Hermite (Fritsch-Carlson with Moler's end slopes), as cdtable.h
  function pchipEnd(h0, h1, del0, del1) {
    var d = ((2 * h0 + h1) * del0 - h0 * del1) / (h0 + h1);
    if (d * del0 <= 0) d = 0; else if (del0 * del1 <= 0 && Math.abs(d) > Math.abs(3 * del0)) d = 3 * del0;
    return d;
  }
  function pchipSlopes(x, y) {
    var n = x.length, d = new Array(n).fill(0), h = [], del = [], k;
    for (k = 0; k < n - 1; k++) { h.push(x[k + 1] - x[k]); del.push((y[k + 1] - y[k]) / h[k]); }
    if (n === 2) { d[0] = del[0]; d[1] = del[0]; return d; }
    for (k = 1; k < n - 1; k++) {
      if (del[k - 1] * del[k] > 0) { var w1 = 2 * h[k] + h[k - 1], w2 = h[k] + 2 * h[k - 1]; d[k] = (w1 + w2) / (w1 / del[k - 1] + w2 / del[k]); } else d[k] = 0;
    }
    d[0] = pchipEnd(h[0], h[1], del[0], del[1]);
    d[n - 1] = pchipEnd(h[n - 2], h[n - 3], del[n - 2], del[n - 3]);
    return d;
  }
  function pchipEval(x, y, d, u) {
    var n = x.length, lo = 0, hi = n;                                  // upper_bound
    while (lo < hi) { var mid = (lo + hi) >> 1; if (x[mid] <= u) lo = mid + 1; else hi = mid; }
    var j = Math.min(Math.max(lo, 1), n - 1), i = j - 1, hh = x[j] - x[i], t = (u - x[i]) / hh, t1 = 1 - t;
    return (1 + 2 * t) * t1 * t1 * y[i] + t * t1 * t1 * hh * d[i] + t * t * (3 - 2 * t) * y[j] + t * t * (t - 1) * hh * d[j];
  }
  // draws from the confidence distribution of tau^2: rtau2CDCppWrap
  function rtau2CD(n, y, sigma, rng, o) {
    var k = y.length, maxit1 = o.maxit1, eps = o.eps, lower = o.lower, upper = o.upper, maxit2 = o.maxit2, tol = o.tol;
    var pvec = new Float64Array(n), i; for (i = 0; i < n; i++) pvec[i] = rng.unif();
    var rnd = new Float64Array(n), s2 = 0, sw = 0, swy = 0;
    for (i = 0; i < k; i++) s2 += sigma[i] * sigma[i];
    s2 /= k; var ss = Math.sqrt(s2), sn = sigma.map(function (s) { return s / ss; }), yn = new Array(k);
    for (i = 0; i < k; i++) { var w = 1 / (sn[i] * sn[i]); sw += w; swy += w * y[i]; }
    for (i = 0; i < k; i++) yn[i] = (y[i] - swy / sw) / ss;
    var A = getA(sn), qa = 0, j;
    for (i = 0; i < k; i++) for (j = 0; j < k; j++) qa += yn[i] * A[i][j] * yn[j];
    qa = Math.max(0, qa);
    if (!(qa > 0)) return { rnd: rnd, nNA: 0, identical: true };
    var lowern = lower / s2, mupper = Math.max(upper / s2, 1e8, 1e6 * qa), tolfine = Math.min(tol, 1e-10);
    var zeroval = fx(0, 0, qa, sn, A, maxit1, eps);
    var px = [], ty = [], dy = [], usetable = o.sampling === "table" && lower <= 0 && o.nodes >= 4 && isFinite(zeroval) && zeroval < 1;
    if (usetable) {
      var M = o.nodes, pn = [];
      for (j = 1; j < M; j++) pn.push(zeroval + (1 - zeroval) * (1 - Math.cos(Math.PI * j / M)) * 0.5);
      for (j = 0; j < pn.length; j++) {
        var rr = findRootGrow(pn[j], qa, sn, A, maxit1, eps, 0, mupper, maxit2, tolfine);
        if (rr.status !== 0 || !isFinite(rr.tau2)) break;
        var xj = -Math.log1p(-pn[j]);
        if (!isFinite(xj) || (px.length && !(xj > px[px.length - 1]))) break;
        var t = rr.tau2;
        if (ty.length && Math.log(t + 1) < ty[ty.length - 1]) t = Math.exp(ty[ty.length - 1]) - 1;
        px.push(xj); ty.push(Math.log(t + 1));
      }
      if (px.length < 4) usetable = false; else dy = pchipSlopes(px, ty);
    }
    var plo = usetable ? -Math.expm1(-px[0]) : 0, phi = usetable ? -Math.expm1(-px[px.length - 1]) : -1, tolx = usetable ? tolfine : tol;
    var redraw = new Uint8Array(n), nNA = 0, nInf = 0;
    function draw(u) {
      if (zeroval >= u) return 0;
      if (usetable && u >= plo && u <= phi) { var v = Math.exp(pchipEval(px, ty, dy, -Math.log1p(-u))) - 1; return s2 * (v < 0 ? 0 : v); }
      var r = findRootGrow(u, qa, sn, A, maxit1, eps, lowern, mupper, maxit2, tolx);
      if (r.status === 1) return Infinity;
      if (r.status === 2) return NaN;
      return s2 * r.tau2;
    }
    for (i = 0; i < n; i++) { rnd[i] = draw(pvec[i]); if (rnd[i] !== rnd[i]) redraw[i] = 1; }
    for (i = 0; i < n; i++) {
      var iter = 0;
      while (redraw[i] === 1) {
        if (++iter > 100) break;
        var v2 = draw(rng.unif()); if (v2 === v2) { rnd[i] = v2; redraw[i] = 0; }
      }
    }
    for (i = 0; i < n; i++) { if (rnd[i] !== rnd[i]) nNA++; else if (rnd[i] === Infinity) nInf++; }
    return { rnd: rnd, nNA: nNA, nInf: nInf, zeroval: zeroval, usedTable: usetable, qa: qa };
  }
  function quantile7(sorted, p) {
    var n = sorted.length, index = (n - 1) * p, lo = Math.floor(index), hi = Math.ceil(index), h = index - lo;
    return index > lo ? (1 - h) * sorted[lo] + h * sorted[hi] : sorted[lo];
  }
  // bootPICppWrap: prediction and confidence limits from tau^2 draws
  function bootPI(rnd, y, sigma, alpha, rng) {
    var k = y.length, n = rnd.length, i, j, tau2h = tau2DL(y, sigma).tau2h, dpt = new Float64Array(n), dpn = new Float64Array(n);
    var mB = new Float64Array(n), vB = new Float64Array(n), w = new Array(k);
    for (i = 0; i < n; i++) {
      var sw = 0, swy = 0;
      for (j = 0; j < k; j++) { w[j] = 1 / (sigma[j] * sigma[j] + rnd[i]); sw += w[j]; swy += w[j] * y[j]; }
      mB[i] = swy / sw; var q = 0;
      for (j = 0; j < k; j++) q += w[j] * (y[j] - mB[i]) * (y[j] - mB[i]);
      vB[i] = q / (k - 1) / sw;
    }
    var rt = new Float64Array(n), rn = new Float64Array(n);
    for (i = 0; i < n; i++) rt[i] = rng.t(k - 1);
    for (i = 0; i < n; i++) rn[i] = rng.norm();
    for (i = 0; i < n; i++) { dpt[i] = mB[i] + rn[i] * Math.sqrt(rnd[i]) - rt[i] * Math.sqrt(vB[i]); dpn[i] = mB[i] - rt[i] * Math.sqrt(vB[i]); }
    dpt.sort(); dpn.sort();
    return { lpi: quantile7(dpt, alpha / 2), upi: quantile7(dpt, 1 - alpha / 2), lci: quantile7(dpn, alpha / 2), uci: quantile7(dpn, 1 - alpha / 2) };
  }
  function boot(y, se, alpha, o) {
    o = o || {};
    var opt = { maxit1: o.maxit1 || 100000, eps: o.eps || 1e-10, lower: o.lower || 0, upper: o.upper || 1000, maxit2: o.maxit2 || 1000,
      tol: o.tol || R_UNIROOT_TOL, sampling: o.sampling || "table", nodes: o.nodes || 400 };
    var B = o.B || 25000, rng = new Rng(o.seed == null ? Math.floor(Math.random() * 2147483647) : o.seed), k = y.length;
    var draws = o.rnd ? { rnd: o.rnd, nNA: 0, nInf: 0 } : rtau2CD(B, y, se, rng, opt);
    var tau2h = tau2DL(y, se).tau2h, w = se.map(function (s) { return 1 / (s * s + tau2h); }), muhat = wmean(y, w);
    var use = [], ninf = 0;
    for (var i = 0; i < draws.rnd.length; i++) { var v = draws.rnd[i]; if (v !== v) continue; if (v === Infinity) { ninf++; v = 1e200; } use.push(v); }
    var r = bootPI(use, y, se, alpha, rng);
    if (ninf > 0) ["lpi", "upi"].forEach(function (key) { if (isFinite(r[key]) && Math.abs(r[key]) >= 1e90) r[key] = r[key] > 0 ? Infinity : -Infinity; });
    r.muhat = muhat; r.tau2h = tau2h; r.vmuhat = null; r.nup = k - 1; r.nuc = k - 1; r.rnd = draws.rnd;
    r.notes = { nNA: draws.nNA || 0, nInf: ninf, identical: !!draws.identical, zeroval: draws.zeroval, usedTable: draws.usedTable };
    return fin(r, y, se, alpha, "boot");
  }

  // ---------------------------------------------------------------- front doors
  function check(y, se, alpha, minK) {
    if (!Array.isArray(y) || !Array.isArray(se) || y.length !== se.length) throw new Error("y and se must be arrays of the same length");
    if (y.length < minK) throw new Error("At least " + minK + " studies are needed for this method.");
    for (var i = 0; i < y.length; i++) {
      if (!isFinite(y[i])) throw new Error("study " + (i + 1) + ": the estimate is not a finite number");
      if (!(se[i] > 0) || !isFinite(se[i])) throw new Error("study " + (i + 1) + ": the standard error must be above 0");
    }
    if (!(alpha > 0 && alpha < 1)) throw new Error("alpha must be between 0 and 1");
  }
  function pima(y, se, o) {
    o = o || {}; var alpha = o.alpha == null ? 0.05 : o.alpha, m = o.method || "boot";
    check(y, se, alpha, m === "boot" ? 2 : 3);
    if (m === "boot") return boot(y, se, alpha, o);
    if (m === "HTS") return hts(y, se, alpha);
    if (m === "HK") return htsreml(y, se, alpha, "HK", o.maxiter, o.tight);
    if (m === "SJ") return htsreml(y, se, alpha, "SJBC", o.maxiter, o.tight);
    if (m === "KR") return htsreml(y, se, alpha, "KR", o.maxiter, o.tight);
    if (m === "APX" || m === "CL") return htsreml(y, se, alpha, "APX", o.maxiter, o.tight);
    throw new Error("Unknown method " + m);
  }
  function cima(y, se, o) {
    o = o || {}; var alpha = o.alpha == null ? 0.05 : o.alpha, m = o.method || "boot";
    if (m === "PL" || m === "BC") { check(y, se, alpha, 2); return likelihoodCI(y, se, alpha, m === "BC", o.tight); }
    if (m === "DL") { var r = pima(y, se, { method: "HTS", alpha: alpha }); r.method = "DL"; return r; }
    return pima(y, se, o);
  }

  var api = { pima: pima, cima: cima, tau2DL: tau2DL, tau2REML: tau2REML, tau2ML: tau2ML, tau2PL: tau2PL, i2h: i2h, Rng: Rng,
    zeroin: zeroin, pQ: pQ, eigvals: eigvals, rtau2CD: rtau2CD, bootPI: bootPI, fx: fx, getA: getA,
    PI_METHODS: ["boot", "HTS", "HK", "SJ", "KR", "APX"], CI_METHODS: ["boot", "DL", "HK", "SJ", "KR", "APX", "PL", "BC"] };
  if (isNode) module.exports = api;
  global.AlmPima = api;
})(typeof window !== "undefined" ? window : globalThis);
