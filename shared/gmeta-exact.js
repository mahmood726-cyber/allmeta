/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: gmeta 2.3-1 (GPL (>= 2)); R itself (GPL-2-or-later).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* shared/gmeta-exact.js — exact meta-analysis of 2x2 tables with rare events by combining confidence distributions,
 * as method "exact1" of R gmeta 2.3-1 (Liu, Liu, Xie 2014, JASA 109:1450-65; gmeta by Yang, Cheng, Xie, Qian).
 *
 * Each study gives an exact confidence distribution for the odds ratio: the mid-p value of Fisher's noncentral
 * hypergeometric distribution of the treatment-arm events given the total events. The study distributions are combined
 * on the normal-quantile scale with weights from an empirical-Bayes fit (Efron 1996), and the combined distribution
 * is inverted for the median, the interval and the p-value of odds ratio 1. The "adjusted" version applies the
 * mixed-beta correction of the paper to each study's distribution before combining.
 *
 * This is a line-by-line port of gmeta.exact.indiv, gmeta.exact.combine and .Estimates, including the stopping rules
 * of R: Nelder-Mead of optim() with its default control (R's nmmin), uniroot() with tol = 0.001 for every quantile
 * and for the conditional maximum likelihood estimate, and the fixed integration grids of .Integrate. The two
 * functions R takes from BiasedUrn (dFNCHypergeo, pFNCHypergeo) are computed by exact enumeration.
 *
 * Studies enter as x events of n in the treatment arm and y events of m in the control arm.
 * Browser: window.AlmGmetaExact. Node: module.exports.
 */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var Pima = global.AlmPima || (isNode ? require("./pima.js") : null);
  var Rate = global.AlmRateGlmm || (isNode ? require("./rate-glmm.js") : null);
  var qnorm = Rate._dist.qnorm, pnormUpper = Rate._dist.pnormUpper, lgamma = Rate._dist.lgamma;
  var zeroin = Pima.zeroin, TINY = 1e-300;
  function pnorm(z) { return pnormUpper(-z); }
  function uniroot(f, lo, hi, tol) {
    var flo = f(lo), fhi = f(hi);
    if (!(flo * fhi <= 0)) throw new Error("f() values at end points not of opposite sign");
    var r = zeroin(f, lo, hi, tol, 1000);
    if (r.status === 1) throw new Error("f() values at end points not of opposite sign");
    return r.root;
  }

  // ---- Fisher's noncentral hypergeometric distribution (exact enumeration) ----
  function fnch(m1, m2, t, odds) {
    var lo = Math.max(0, t - m2), hi = Math.min(t, m1), lw = [], mx = -Infinity, i, lo1 = Math.log(odds);
    for (i = lo; i <= hi; i++) { var v = lchoose(m1, i) + lchoose(m2, t - i) + i * lo1; lw.push(v); if (v > mx) mx = v; }
    var w = lw.map(function (v) { return Math.exp(v - mx); }), s = 0;
    w.forEach(function (v) { s += v; });
    return { lo: lo, hi: hi, p: w.map(function (v) { return v / s; }) };
  }
  function lchoose(n, k) { return lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1); }
  function dF(x, m1, m2, t, odds) { var r = fnch(m1, m2, t, odds); return x < r.lo || x > r.hi ? 0 : r.p[x - r.lo]; }
  function midp(x, N, M, t, odds) {
    var r = fnch(N, M, t, odds), c = 0, i, d = x < r.lo || x > r.hi ? 0 : r.p[x - r.lo];
    // upper tail P(X > x) summed directly, smallest terms first: 1 - P(X <= x) loses the whole value once the tail
    // is below 1e-16 and can come out negative, which then has no normal quantile
    for (i = r.hi; i > x && i >= r.lo; i--) c += r.p[i - r.lo];
    return Math.min(1, c + d / 2);
  }
  // 1 - midp, also summed directly: P(X < x) + P(X = x) / 2
  function midpLower(x, N, M, t, odds) {
    var r = fnch(N, M, t, odds), c = 0, i, d = x < r.lo || x > r.hi ? 0 : r.p[x - r.lo];
    for (i = r.lo; i < x && i <= r.hi; i++) c += r.p[i - r.lo];
    return Math.min(1, c + d / 2);
  }

  // ---- distributions used by the weights ----
  // R's dbinom_raw / dbeta (nmath): saddle-point form, stable for huge shape parameters
  var LN_SQRT_2PI = 0.918938533204672741780329736406, LN_2PI = 1.837877066409345483560659472811;
  function stirlerr(n) {
    var S0 = 0.083333333333333333333, S1 = 0.00277777777777777777778, S2 = 0.00079365079365079365079365, S3 = 0.000595238095238095238095238, S4 = 0.0008417508417508417508417508, nn;
    if (n <= 15) return lgamma(n + 1) - (n + 0.5) * Math.log(n) + n - LN_SQRT_2PI;
    nn = n * n;
    if (n > 500) return (S0 - S1 / nn) / n;
    if (n > 80) return (S0 - (S1 - S2 / nn) / nn) / n;
    if (n > 35) return (S0 - (S1 - (S2 - S3 / nn) / nn) / nn) / n;
    return (S0 - (S1 - (S2 - (S3 - S4 / nn) / nn) / nn) / nn) / n;
  }
  function bd0(x, np) {
    if (Math.abs(x - np) < 0.1 * (x + np)) {
      var v = (x - np) / (x + np), s = (x - np) * v, ej = 2 * x * v, s1, j; v = v * v;
      for (j = 1; j < 1000; j++) { ej *= v; s1 = s + ej / ((j << 1) + 1); if (s1 === s) return s1; s = s1; }
    }
    return x * Math.log(x / np) + np - x;
  }
  function ldbinomRaw(x, n, p, q) {
    var lc, lf;
    if (p === 0) return x === 0 ? 0 : -Infinity;
    if (q === 0) return x === n ? 0 : -Infinity;
    if (x === 0) { if (n === 0) return 0; lc = p < 0.1 ? -bd0(n, n * q) - n * p : n * Math.log(q); return lc; }
    if (x === n) { lc = q < 0.1 ? -bd0(n, n * p) - n * q : n * Math.log(p); return lc; }
    if (x < 0 || x > n) return -Infinity;
    lc = stirlerr(n) - stirlerr(x) - stirlerr(n - x) - bd0(x, n * p) - bd0(n - x, n * q);
    lf = LN_2PI + Math.log(x) + Math.log1p(-x / n);
    return lc - 0.5 * lf;
  }
  function dbinom(x, n, p) { return Math.exp(ldbinomRaw(x, n, p, 1 - p)); }
  function lbeta(a, b) { return lgamma(a) + lgamma(b) - lgamma(a + b); }
  function dbeta(p, a, b) {
    var lval;
    if (a <= 2 || b <= 2) lval = (a - 1) * Math.log(p) + (b - 1) * Math.log1p(-p) - lbeta(a, b);
    else lval = Math.log(a + b - 1) + ldbinomRaw(a - 1, a + b - 2, p, 1 - p);
    return Math.exp(lval);
  }
  function betacf(a, b, x) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, h, m, aa, del;
    if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; h = d;
    for (m = 1; m <= 10000; m++) {
      var m2 = 2 * m;
      aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function pbeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(a * Math.log(x) + b * Math.log1p(-x) - lbeta(a, b));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function adjustBeta(x, n, pt, m, pc) {
    var s = x < 0.5 ? 1 + 1 / (2 * m * pc * (1 - pc)) : 1 + 1 / (2 * n * pt * (1 - pt));
    return pbeta(x, s, s);
  }

  // ---- R's optim(method = "Nelder-Mead") with default control (nmmin of src/appl/optim.c) ----
  function nelderMead(fn, par) {
    var n = par.length, big = 1e35, alpha = 1, bet = 0.5, gamm = 2, intol = 1.490116119384766e-08, maxit = 500;
    var B = par.slice(), P = [], i, j, f, n1 = n + 1, C = n + 2, L = 1, step = 0, size = 0, trystep, oldsize, calcvert, funcount, VL, VH, VR, H, temp, convtol;
    function fin(v) { return v === Infinity || v === -Infinity || v !== v ? big : v; }
    for (i = 0; i < n1; i++) { P.push([]); for (j = 0; j < C; j++) P[i].push(0); }
    f = fn(B);
    if (!isFinite(f)) throw new Error("function cannot be evaluated at initial parameters");
    funcount = 1; convtol = intol * (Math.abs(f) + intol);
    P[n1 - 1][0] = f; for (i = 0; i < n; i++) P[i][0] = B[i];
    for (i = 0; i < n; i++) if (0.1 * Math.abs(B[i]) > step) step = 0.1 * Math.abs(B[i]);
    if (step === 0) step = 0.1;
    for (j = 2; j <= n1; j++) {
      for (i = 0; i < n; i++) P[i][j - 1] = B[i];
      trystep = step;
      while (P[j - 2][j - 1] === B[j - 2]) { P[j - 2][j - 1] = B[j - 2] + trystep; trystep *= 10; }
      size += trystep;
    }
    oldsize = size; calcvert = true;
    do {
      if (calcvert) {
        for (j = 0; j < n1; j++) if (j + 1 !== L) { for (i = 0; i < n; i++) B[i] = P[i][j]; f = fin(fn(B)); funcount++; P[n1 - 1][j] = f; }
        calcvert = false;
      }
      VL = P[n1 - 1][L - 1]; VH = VL; H = L;
      for (j = 1; j <= n1; j++) if (j !== L) { f = P[n1 - 1][j - 1]; if (f < VL) { L = j; VL = f; } if (f > VH) { H = j; VH = f; } }
      if (VH <= VL + convtol || VL <= -Infinity) break;
      for (i = 0; i < n; i++) { temp = -P[i][H - 1]; for (j = 0; j < n1; j++) temp += P[i][j]; P[i][C - 1] = temp / n; }
      for (i = 0; i < n; i++) B[i] = (1 + alpha) * P[i][C - 1] - alpha * P[i][H - 1];
      f = fin(fn(B)); funcount++; VR = f;
      if (VR < VL) {
        P[n1 - 1][C - 1] = f;
        for (i = 0; i < n; i++) { f = gamm * B[i] + (1 - gamm) * P[i][C - 1]; P[i][C - 1] = B[i]; B[i] = f; }
        f = fin(fn(B)); funcount++;
        if (f < VR) { for (i = 0; i < n; i++) P[i][H - 1] = B[i]; P[n1 - 1][H - 1] = f; }
        else { for (i = 0; i < n; i++) P[i][H - 1] = P[i][C - 1]; P[n1 - 1][H - 1] = VR; }
      } else {
        if (VR < VH) { for (i = 0; i < n; i++) P[i][H - 1] = B[i]; P[n1 - 1][H - 1] = VR; }
        for (i = 0; i < n; i++) B[i] = (1 - bet) * P[i][H - 1] + bet * P[i][C - 1];
        f = fin(fn(B)); funcount++;
        if (f < P[n1 - 1][H - 1]) { for (i = 0; i < n; i++) P[i][H - 1] = B[i]; P[n1 - 1][H - 1] = f; }
        else if (VR >= VH) {
          calcvert = true; size = 0;
          for (j = 0; j < n1; j++) if (j + 1 !== L) for (i = 0; i < n; i++) { P[i][j] = bet * (P[i][j] - P[i][L - 1]) + P[i][L - 1]; size += Math.abs(P[i][j] - P[i][L - 1]); }
          if (size < oldsize) oldsize = size; else break;
        }
      }
    } while (funcount <= maxit);
    var X = []; for (i = 0; i < n; i++) X.push(P[i][L - 1]);
    return { par: X, value: P[n1 - 1][L - 1], counts: funcount };
  }

  // ---- empirical-Bayes estimates (.Estimates, .Estimates.1arm, .Integrate, .conditionalMLE) ----
  function seqBy(from, to, by) { var n = Math.floor((to - from) / by + 1e-10), o = [], i; for (i = 0; i <= n; i++) o.push(Math.min(from + i * by, to)); return o; }
  var SS1 = seqBy(0.0001, 0.1, 0.0001), SS2 = seqBy(0.101, 0.999, 0.001);
  function integrate(f) { var a = 0, b = 0; SS1.forEach(function (v) { a += f(v); }); SS2.forEach(function (v) { b += f(v); }); return a * 0.0001 + b * 0.001; }
  function mean(a) { var s = 0; a.forEach(function (v) { s += v; }); return s / a.length; }
  function variance(a) { var m = mean(a), s = 0; a.forEach(function (v) { s += (v - m) * (v - m); }); return s / (a.length - 1); }
  function sum(a) { var s = 0; a.forEach(function (v) { s += v; }); return s; }
  // The weights start from a beta distribution matched to the mean and variance of the control-arm proportions (R gmeta
  // .Estimates). With equal proportions the variance is 0 and the start is infinite; with proportions more spread out than
  // mu (1 - mu) it is negative. R's optim then stops with "function cannot be evaluated at initial parameters". Say why.
  // Equality is decided on the counts (y_i m_1 = y_1 m_i), not on the computed variance: in floating point the mean of
  // equal proportions can differ from them in the last bit (9/100 three times), which gives a variance near 1e-34 and a
  // start near 1e30. The optimiser cannot move from there, so what came out was the start itself, and only when the
  // proportion happened to lie on the integration grid; otherwise the optimiser message came back.
  function startOK(y, m, mu, v2, b1, b2) {
    if (y.every(function (v, i) { return v * m[0] === y[0] * m[i]; })) throw new Error("the same control-arm event proportion in every study (" + Number((y[0] / m[0]).toPrecision(4)) + "): the method's weights start from the variance of these proportions between studies, which is 0 here, so they cannot be worked out");
    if (b1 > 0 && b2 > 0 && isFinite(b1) && isFinite(b2)) return;
    throw new Error("the control-arm event proportions differ too much between studies (mean " + Number(mu.toPrecision(4)) + ", variance " + Number(v2.toPrecision(4)) + "): the method's weights start from a beta distribution with this mean and variance, and none exists");
  }
  function estimates1arm(y, m) {
    var K = m.length, r = y.map(function (v, i) { return v / m[i]; }), mu = mean(r), v2 = variance(r), b1 = mu * (mu * (1 - mu) / v2 - 1), b2 = b1 * (1 - mu) / mu;
    startOK(y, m, mu, v2, b1, b2);
    var res = nelderMead(function (p) { var a = Math.exp(p[0]), b = Math.exp(p[1]), ff = 0, i; for (i = 0; i < K; i++) ff += lbeta(y[i] + a, m[i] - y[i] + b) - lbeta(a, b); return -ff; }, [Math.log(b1), Math.log(b2)]);
    var a = Math.exp(res.par[0]), b = Math.exp(res.par[1]);
    return y.map(function (v, i) { return (v + a) / (m[i] + a + b); });
  }
  function conditionalMLE(x, y, N, M) {
    var K = x.length;
    if (sum(x) === 0) return 0;
    if (sum(y) === 0) return Infinity;
    function est(theta) {
      var s = 0, j, k;
      for (j = 0; j < K; j++) {
        var t = x[j] + y[j], r = fnch(N[j], M[j], t, theta), e = 0;
        for (k = Math.max(0, t - M[j]); k <= Math.min(N[j], t); k++) e += k * r.p[k - r.lo];
        s += e - x[j];
      }
      return s;
    }
    return uniroot(est, 0.0001, 10000, 0.001);
  }
  function estimates(x, y, N, M) {
    var K = x.length, sx = sum(x), sy = sum(y), p0, p1, psi, w, i;
    if (sx + sy === 0) { return { orHat: NaN, ptHat: null, pcHat: null, weight: x.map(function () { return 1; }) }; }
    if (sy === 0) { p1 = x.map(function () { return sx / sum(N); }); return { orHat: Infinity, ptHat: p1, pcHat: null, weight: M.map(function (m, i) { return Math.sqrt(m * p1[i] / (1 - p1[i])); }) }; }
    if (sx === 0) { p0 = estimates1arm(y, M); return { orHat: 0, ptHat: null, pcHat: p0, weight: N.map(function (n, i) { return Math.sqrt(n * p0[i] / (1 - p0[i])); }) }; }
    var r = y.map(function (v, i) { return v / M[i]; }), mu = mean(r), v2 = variance(r), b1 = mu * (mu * (1 - mu) / v2 - 1), b2 = b1 * (1 - mu) / mu, psi0 = conditionalMLE(x, y, N, M);
    startOK(y, M, mu, v2, b1, b2);
    function lik(i, b1, b2, ps) { return function (q) { var q1 = ps * q / (1 - q + ps * q); return dbinom(x[i], N[i], q1) * dbinom(y[i], M[i], q) * dbeta(q, b1, b2); }; }
    var opt = nelderMead(function (p) { var a = Math.exp(p[0]), b = Math.exp(p[1]), ps = Math.exp(p[2]), ff = 0, i; for (i = 0; i < K; i++) ff += Math.log(integrate(lik(i, a, b, ps))); return -ff; }, [Math.log(b1), Math.log(b2), Math.log(psi0)]);
    var a = Math.exp(opt.par[0]), b = Math.exp(opt.par[1]); psi = Math.exp(opt.par[2]); p0 = [];
    for (i = 0; i < K; i++) { var f = lik(i, a, b, psi); p0.push(integrate(function (q) { return q * f(q); }) / integrate(f)); }
    p1 = p0.map(function (q) { return psi * q / (1 - q + psi * q); });
    w = p1.map(function (q, i) { return 1 / Math.sqrt(1 / (N[i] * q * (1 - q)) + 1 / (M[i] * p0[i] * (1 - p0[i]))); });
    return { orHat: psi, ptHat: p1, pcHat: p0, weight: w };
  }

  // ---- confidence distributions ----
  function quantileCD(CDF, p) {
    var pl, pu, f = function (t) { return CDF(t) - p; };
    for (pl = 0; pl <= 15; pl++) if (f(Math.pow(10, -pl)) < 0) break;
    for (pu = 0; pu <= 15; pu++) if (f(Math.pow(10, pu)) > 0) break;
    if (pl === 16) pl = 15; if (pu === 16) pu = 15;
    if (pl === 15) return 0;
    if (pu === 15) return Infinity;
    return uniroot(f, Math.pow(10, -pl), Math.pow(10, pu), 0.001);
  }
  // The same quantile solved on the log odds-ratio scale to full precision (bisection). R's rule above stops within
  // 0.001 on the odds-ratio scale, which is coarse when the quantile itself is below about 0.01: the search can stop at
  // the end of its bracket (a power of ten). Returns 0 or Infinity in the cases where R's rule does.
  function quantileCDConverged(CDF, p) {
    var f = function (t) { return CDF(t) - p; }, pl, pu, lo, hi, mid, i;
    for (pl = 0; pl <= 15; pl++) if (f(Math.pow(10, -pl)) < 0) break;
    for (pu = 0; pu <= 15; pu++) if (f(Math.pow(10, pu)) > 0) break;
    if (pl >= 15) return 0;
    if (pu >= 15) return Infinity;
    lo = -pl * Math.LN10; hi = pu * Math.LN10;
    for (i = 0; i < 200; i++) { mid = (lo + hi) / 2; if (f(Math.exp(mid)) < 0) lo = mid; else hi = mid; if (hi - lo < 1e-13) break; }
    return Math.exp((lo + hi) / 2);
  }

  function exact1(x, n, y, m, opt) {
    opt = opt || {};
    var level = opt.level == null ? 0.95 : opt.level, alpha = 1 - level, K = x.length, j;
    if (K < 2) throw new Error("R gmeta stops with one study (its code drops the matrix dimension); give at least two studies");
    for (j = 0; j < K; j++) {
      [x[j], n[j], y[j], m[j]].forEach(function (v) { if (!(v >= 0) || v !== Math.floor(v)) throw new Error("counts must be whole numbers, 0 or more"); });
      if (x[j] > n[j] || y[j] > m[j]) throw new Error("events cannot exceed the arm size");
    }
    var tt = x.map(function (v, i) { return v + y[i]; });
    var est = estimates(x, y, n, m), w = opt.weight || est.weight, sw2 = Math.sqrt(sum(w.map(function (v) { return v * v; })));
    var indiv = [];
    for (j = 0; j < K; j++) (function (j) {
      var pf = function (th) { return midp(x[j], n[j], m[j], tt[j], th); };
      indiv.push({ ci: [Math.log(quantileCD(pf, alpha / 2)), Math.log(quantileCD(pf, 1 - alpha / 2))], median: Math.log(quantileCD(pf, 0.5)) });
    })(j);
    function make(adj) {
      return function (th) {
        var z = 0, i, ff, low;
        for (i = 0; i < K; i++) {
          ff = midp(x[i], n[i], m[i], tt[i], th);
          // The quantile comes from the smaller tail. A value next to 1 was capped at 1 - 1e-12 while a value next to 0
          // was not, so of two exactly opposite studies one counted more (0/1000 v 100/1000 and the reverse gave OR 3.5,
          // p = 0.0008; it is 1). The two-sided bound of 1e-300 only keeps the quantile finite.
          low = ff > 0.5;
          if (low) ff = midpLower(x[i], n[i], m[i], tt[i], th);
          // the beta correction is symmetric about 1/2; its shape is that of the half the value lies in
          if (adj) ff = low ? adjustBeta(ff, m[i], est.pcHat[i], n[i], est.ptHat[i]) : adjustBeta(ff, n[i], est.ptHat[i], m[i], est.pcHat[i]);
          z += w[i] * (low ? -1 : 1) * qnorm(Math.max(ff, TINY));
        }
        return pnorm(z / sw2);
      };
    }
    var F = make(false), out = {
      level: level, weight: w, orHat: est.orHat, ptHat: est.ptHat, pcHat: est.pcHat, indiv: indiv,
      mean: Math.log(quantileCD(F, 0.5)), ci: [Math.log(quantileCD(F, alpha / 2)), Math.log(quantileCD(F, 1 - alpha / 2))],
      pvalue: 2 * Math.min(F(1), 1 - F(1))
    };
    // Converged values of the same confidence distribution (not R's stopping rule); see quantileCDConverged.
    var conv = function (CD) { return { mean: Math.log(quantileCDConverged(CD, 0.5)), ci: [Math.log(quantileCDConverged(CD, alpha / 2)), Math.log(quantileCDConverged(CD, 1 - alpha / 2))] }; };
    out.converged = conv(F);
    if (isNaN(est.orHat) || est.orHat === 0 || est.orHat === Infinity) {
      out.meanAdj = est.orHat; out.ciAdj = [NaN, NaN]; out.pvalueAdj = NaN; out.adjustedAvailable = false;
    } else {
      var Fa = make(true);
      out.meanAdj = Math.log(quantileCD(Fa, 0.5)); out.ciAdj = [Math.log(quantileCD(Fa, alpha / 2)), Math.log(quantileCD(Fa, 1 - alpha / 2))];
      out.pvalueAdj = 2 * Math.min(Fa(1), 1 - Fa(1)); out.adjustedAvailable = true;
      out.convergedAdj = conv(Fa);
    }
    return out;
  }

  // Largest relative difference, on the odds-ratio scale, between R's stopping rule and the converged values.
  function toleranceGap(g) {
    var worst = 0, pairs = [[g.mean, g.converged.mean], [g.ci[0], g.converged.ci[0]], [g.ci[1], g.converged.ci[1]]];
    if (g.adjustedAvailable && g.convergedAdj) pairs.push([g.meanAdj, g.convergedAdj.mean], [g.ciAdj[0], g.convergedAdj.ci[0]], [g.ciAdj[1], g.convergedAdj.ci[1]]);
    pairs.forEach(function (q) { if (isFinite(q[0]) && isFinite(q[1])) worst = Math.max(worst, Math.abs(Math.exp(q[0] - q[1]) - 1)); });
    return worst;
  }

  var api = { exact1: exact1, toleranceGap: toleranceGap, midp: midp, fnch: fnch, dF: dF, nelderMead: nelderMead, estimates: estimates, quantileCD: quantileCD, quantileCDConverged: quantileCDConverged, pbeta: pbeta, adjustBeta: adjustBeta, integrate: integrate, conditionalMLE: conditionalMLE, dbinom: dbinom, dbeta: dbeta, estimates1arm: estimates1arm };
  if (isNode) module.exports = api;
  global.AlmGmetaExact = api;
})(typeof window !== "undefined" ? window : globalThis);
