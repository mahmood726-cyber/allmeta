/* shared/reml-profile-diagnostic.js - does the REML profile likelihood of tau^2 have more than one local
 * maximum, or a flat stretch, so that "the" REML estimate is a choice among several answers?
 *
 * remlProfile(yi, vi, opts) evaluates the restricted log-likelihood of the intercept-only random-effects model
 *   l(t) = -(k-1)/2 log(2 pi) + 1/2 log k  [i.e. + 1/2 log|X'X|, X = column of ones]
 *          - 1/2 sum log(v_i + t) - 1/2 log(sum w_i) - 1/2 sum w_i (y_i - mu_hat)^2,   w_i = 1/(v_i + t)
 * on an even tau^2 grid, returned for plotting (the constants are the ones metafor includes, so l matches logLik(rma(..., tau2 = t, method="REML"))),
 * lists every local maximum on that grid plus geometric points down to 0.001 x the smallest v_i (an interior one, or the boundary tau^2 = 0 when the profile is falling
 * there), and flags
 *   multiModal : more than one local maximum whose log-likelihood is within `minDrop` of the best, AND separated
 *                from it by a trough deeper than `minDrop` (so grid noise cannot create a second mode)
 *   flat       : the profile stays within `flatTol` of its maximum over a stretch wider than `flatWidth` x the
 *                maximum's tau^2 scale (or the grid range when the maximum is at 0)
 * and gives the tau^2 that maximises l on the grid refined by golden-section search (the REML estimate when the
 * profile is unimodal).
 *
 * New in allmeta: heterogeneity pages report one REML tau^2 (Fisher scoring) and never show the profile, so a
 * bimodal or ridge-shaped likelihood is invisible. This module is the diagnostic only; it does not change any
 * estimator. Licence: MIT. Written from the REML likelihood (Viechtbauer 2005), no code copied.
 * Browser: window.AlmRemlProfile; Node: module.exports.
 */
(function (global) {
  "use strict";

  function clean(yi, vi) {
    var y = [], v = [];
    if (!Array.isArray(yi) || !Array.isArray(vi) || yi.length !== vi.length) throw new Error("yi and vi must be arrays of equal length");
    for (var i = 0; i < yi.length; i++) {
      if (!isFinite(yi[i]) || !isFinite(vi[i]) || vi[i] <= 0) throw new Error("study " + (i + 1) + ": yi must be finite and vi > 0");
      y.push(+yi[i]); v.push(+vi[i]);
    }
    if (y.length < 2) throw new Error("at least 2 studies are needed");
    return { y: y, v: v };
  }

  function remlLogLik(y, v, t) {
    var k = y.length, sw = 0, swy = 0, sl = 0, i, w;
    for (i = 0; i < k; i++) { w = 1 / (v[i] + t); sw += w; swy += w * y[i]; sl += Math.log(v[i] + t); }
    var mu = swy / sw, rss = 0;
    for (i = 0; i < k; i++) { w = 1 / (v[i] + t); rss += w * (y[i] - mu) * (y[i] - mu); }
    return -0.5 * (k - 1) * Math.log(2 * Math.PI) + 0.5 * Math.log(k) - 0.5 * sl - 0.5 * Math.log(sw) - 0.5 * rss;
  }

  function defaultUpper(y, v) {
    var k = y.length, m = 0, i;
    for (i = 0; i < k; i++) m += y[i]; m /= k;
    var s2 = 0, mv = 0;
    for (i = 0; i < k; i++) { s2 += (y[i] - m) * (y[i] - m); mv += v[i]; }
    s2 /= (k - 1); mv /= k;
    return Math.max(10 * Math.max(s2 - mv, 0), 4 * s2, 4 * mv, 1e-6);
  }

  function golden(f, a, b) {
    var g = 0.6180339887498949, c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
    for (var it = 0; it < 200 && (b - a) > 1e-13 * (1 + Math.abs(b)); it++) {
      if (fc > fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); }
      else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
    }
    return 0.5 * (a + b);
  }

  function remlProfile(yi, vi, opts) {
    opts = opts || {};
    var d = clean(yi, vi), y = d.y, v = d.v;
    var n = opts.n == null ? 801 : Math.max(21, opts.n | 0);
    var upper = opts.upper != null ? +opts.upper : defaultUpper(y, v);
    if (!(upper > 0)) throw new Error("upper must be > 0");
    var minDrop = opts.minDrop == null ? 1e-3 : +opts.minDrop;      // log-lik units
    var flatTol = opts.flatTol == null ? 1e-2 : +opts.flatTol;
    var flatWidth = opts.flatWidth == null ? 0.5 : +opts.flatWidth;
    var grid = [], ll = [], i;
    for (i = 0; i < n; i++) { var t = upper * i / (n - 1); grid.push(t); ll.push(remlLogLik(y, v, t)); }
    // The search grid adds geometric points to the even grid. When the variances differ widely one even step can be
    // larger than the REML tau^2, and an even grid alone then reports tau^2 = 0 (or misses a mode close to 0).
    var sg = grid.slice(), low = Math.min(1e-3 * Math.min.apply(null, v), upper / (n - 1)), nGeo = 400;
    for (i = 0; i < nGeo; i++) sg.push(low * Math.pow(upper / low, i / nGeo));
    sg.sort(function (a, b) { return a - b; });
    sg = sg.filter(function (t, j) { return j === 0 || t - sg[j - 1] > 1e-9 * t; });
    var sl = sg.map(function (t) { return remlLogLik(y, v, t); }), ns = sg.length;
    // local maxima on the search grid (boundary at 0 counts when the profile falls away from it)
    var cand = [];
    for (i = 0; i < ns - 1; i++) {
      var left = i === 0 ? -Infinity : sl[i - 1];
      if (sl[i] >= left && sl[i] > sl[i + 1]) cand.push(i);
    }
    var maxima = cand.map(function (j) {
      var tau2 = sg[j], val = sl[j];
      if (j > 0) {
        tau2 = golden(function (t) { return remlLogLik(y, v, t); }, sg[j - 1], sg[j + 1]);
        val = remlLogLik(y, v, tau2);
      }
      return { tau2: tau2, ll: val, kind: j === 0 ? "boundary" : "interior", gridIndex: j };
    });
    // boundary maximum at the upper end of the grid means the profile is still rising: report it
    var rising = ll[n - 1] > ll[n - 2];
    // merge near-duplicates and keep only maxima separated by a trough deeper than minDrop
    maxima.sort(function (a, b) { return a.tau2 - b.tau2; });
    var kept = [];
    for (i = 0; i < maxima.length; i++) {
      var m = maxima[i];
      if (kept.length) {
        var p = kept[kept.length - 1], trough = Infinity;
        for (var j = p.gridIndex; j <= m.gridIndex; j++) trough = Math.min(trough, sl[j]);
        var depth = Math.min(p.ll, m.ll) - trough;
        if (depth <= minDrop) { if (m.ll > p.ll) kept[kept.length - 1] = m; continue; }
        m.troughDepth = depth; p.troughAfter = depth;
      }
      kept.push(m);
    }
    var best = kept.reduce(function (a, b) { return b.ll > a.ll ? b : a; }, kept[0] || { tau2: upper, ll: ll[n - 1] });
    var competing = kept.filter(function (m) { return m !== best && best.ll - m.ll <= (opts.competeWithin == null ? 2 : +opts.competeWithin); });
    // flat stretch around the best point
    var stretch = 0;
    for (i = 1; i < ns; i++) if (best.ll - sl[i] <= flatTol && best.ll - sl[i - 1] <= flatTol) stretch += sg[i] - sg[i - 1];
    var scale = best.tau2 > 0 ? best.tau2 : upper;
    var flat = stretch > flatWidth * scale;
    return {
      k: y.length, upper: upper, grid: grid, ll: ll,
      maxima: kept.map(function (m) { return { tau2: m.tau2, ll: m.ll, kind: m.kind }; }),
      tau2Best: best.tau2, llBest: best.ll,
      risingAtUpper: rising,
      multiModal: kept.length > 1,
      competing: competing.map(function (m) { return { tau2: m.tau2, ll: m.ll, kind: m.kind, llBelowBest: best.ll - m.ll }; }),
      flat: flat, flatStretch: stretch,
      note: kept.length > 1 ? "REML profile has " + kept.length + " local maxima: the reported tau2 depends on the start value / algorithm."
        : flat ? "REML profile is flat near its maximum: tau2 is weakly determined by these data." : "REML profile has one maximum."
    };
  }

  var api = { remlProfile: remlProfile, remlLogLik: function (yi, vi, t) { var d = clean(yi, vi); return remlLogLik(d.y, d.v, t); } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.AlmRemlProfile = api;
})(typeof window !== "undefined" ? window : globalThis);
