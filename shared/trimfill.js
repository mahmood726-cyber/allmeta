/* shared/trimfill.js — Duval & Tweedie (2000) trim-and-fill.
 *
 * Estimates the number of studies k0 suppressed by publication bias on one side of
 * the funnel, imputes their mirror images about the trimmed pooled mean, and re-pools.
 * A SENSITIVITY analysis only (per advanced-stats.md) — never the primary estimate.
 *
 * Algorithm (matches metafor::trimfill.rma.uni, default estimator L0):
 *  1. Side: sign of the slope of yi on √vi from a regression fitted with the same tau2
 *     method (metafor's rule) — slope < 0 → "right", else "left".
 *  2. Work in z = s·yi (s = +1 left / −1 right), sorted ascending, so we always trim
 *     the top and impute the bottom. Iterate: pool the trimmed set (drop top k0) → βz;
 *     centred ranks rᵢ = sign(zᵢ−βz)·rank(|zᵢ−βz|); Sr = Σ rᵢ over positive residuals;
 *     L0 = (4·Sr − k(k+1)) / (2k−1); k0 = max(0, round(L0)); repeat to convergence.
 *  3. Impute k0 reflections of the most-extreme studies: yi_imp = 2·μ_trim − yi_extreme
 *     (variance carried over), then re-pool original ∪ imputed with the SAME method.
 *
 * Verified vs metafor::trimfill (estimator="L0") to ~1e-7 on k0, adjusted μ/SE/τ² for
 * FE and RE(DL), left- and right-side. Pooling delegates to shared/ma-core.js.
 *
 * Reference: Duval S, Tweedie R (2000), Biometrics 56(2):455-463; Biometrics 56:276-284.
 */
(function (global) {
  "use strict";

  function _pool(yi, vi, method) {
    if (global.AlmMaCore) {
      var r = global.AlmMaCore.pool(yi, vi, { method: method });
      return { mu: r.mu, se: r.se, ciLo: r.ciLo, ciHi: r.ciHi, tau2: r.tau2 };
    }
    // No silent fallback: without ma-core the old code pooled fixed-effect with z = 1.96 whatever method was asked,
    // so a Node script that forgot to load shared/ma-core.js got k0, tau2 and intervals that looked fine and were not.
    throw new Error("trimfill.js needs shared/ma-core.js loaded first (AlmMaCore is missing).");
  }
  function _poolMu(yi, vi, method) { return _pool(yi, vi, method).mu; }

  // WLS slope of yi on √vi (FE weights 1/vi) — only its SIGN is used for the side.
  function _eggerSlope(yi, vi) {
    var n = yi.length, sw = 0, swx = 0, swy = 0, swxx = 0, swxy = 0;
    for (var i = 0; i < n; i++) {
      var w = 1 / vi[i], x = Math.sqrt(vi[i]);
      sw += w; swx += w * x; swy += w * yi[i]; swxx += w * x * x; swxy += w * x * yi[i];
    }
    var denom = sw * swxx - swx * swx;
    return denom === 0 ? 0 : (sw * swxy - swx * swy) / denom;
  }

  // Slope of the mixed-effects regression of yi on sqrt(vi) with tau2 estimated by the SAME
  // method as the fit, which is metafor::trimfill's side rule when side is not given
  // (the fixed-effect slope above can have the opposite sign when tau2 > 0).
  function _regFit(y, x, v, t2) {
    var k = y.length, S0 = 0, S1 = 0, S2 = 0, Sy = 0, Sxy = 0, T0 = 0, T1 = 0, T2 = 0, i;
    var w = new Array(k), e = new Array(k);
    for (i = 0; i < k; i++) {
      var wi = 1 / (v[i] + t2); w[i] = wi;
      S0 += wi; S1 += wi * x[i]; S2 += wi * x[i] * x[i]; Sy += wi * y[i]; Sxy += wi * x[i] * y[i];
      T0 += wi * wi; T1 += wi * wi * x[i]; T2 += wi * wi * x[i] * x[i];
    }
    var D = S0 * S2 - S1 * S1;
    if (!(D > 1e-12 * S0 * S2)) return null;              // sqrt(vi) has no spread
    var b1 = (S0 * Sxy - S1 * Sy) / D, b0 = (Sy - b1 * S1) / S0, Q = 0, Q2 = 0;
    for (i = 0; i < k; i++) { e[i] = y[i] - b0 - b1 * x[i]; Q += w[i] * e[i] * e[i]; Q2 += w[i] * w[i] * e[i] * e[i]; }
    return { b1: b1, Q: Q, Q2: Q2, w: w, S0: S0, S1: S1, S2: S2, D: D,
      trP: S0 - (S2 * T0 - 2 * S1 * T1 + S0 * T2) / D };
  }
  function _trPP(f, x) {
    var k = x.length, s = 0;
    for (var i = 0; i < k; i++) for (var j = 0; j < k; j++) {
      var h = (f.S2 - f.S1 * (x[i] + x[j]) + f.S0 * x[i] * x[j]) / f.D;
      var p = (i === j ? f.w[i] : 0) - f.w[i] * f.w[j] * h;
      s += p * p;
    }
    return s;
  }
  function _regSlope(yi, vi, method) {
    if (method !== "DL" && method !== "PM" && method !== "REML") return _eggerSlope(yi, vi);  // FE etc.: unchanged rule
    var k = yi.length, df = k - 2, x = vi.map(Math.sqrt), f = _regFit(yi, x, vi, 0), t2 = 0, i;
    if (!f) return 0;
    if (method === "DL") {
      t2 = df > 0 ? Math.max(0, (f.Q - df) / f.trP) : 0;
    } else if (method === "PM") {
      if (f.Q > df) {
        var lo = 0, hi = 1, g = _regFit(yi, x, vi, hi);
        for (i = 0; i < 200 && g.Q > df; i++) { hi *= 2; g = _regFit(yi, x, vi, hi); }
        for (i = 0; i < 200; i++) { var m = (lo + hi) / 2; if (_regFit(yi, x, vi, m).Q > df) lo = m; else hi = m; }
        t2 = (lo + hi) / 2;
      }
    } else if (method === "REML") {
      t2 = df > 0 ? Math.max(0, (f.Q - df) / f.trP) : 0;
      for (i = 0; i < 1000; i++) {
        var c = _regFit(yi, x, vi, t2);
        var nw = Math.max(0, t2 + (c.Q2 - c.trP) / _trPP(c, x));
        if (Math.abs(nw - t2) < 1e-11) { t2 = nw; break; }
        t2 = nw;
      }
    } else {
      return _eggerSlope(yi, vi);                         // FE and methods without a regression form
    }
    return _regFit(yi, x, vi, t2).b1;
  }

  // true when sqrt(vi) has no spread: every SE equal, exactly or up to rounding (stats::lm's 1e-7 rank
  // tolerance on the norm of the centred predictor relative to its own norm).
  function _noSpread(vi) {
    var k = vi.length, m = 0, sxx = 0, sx2 = 0, i;
    for (i = 0; i < k; i++) m += Math.sqrt(vi[i]);
    m /= k;
    for (i = 0; i < k; i++) { var x = Math.sqrt(vi[i]); sxx += (x - m) * (x - m); sx2 += x * x; }
    return !(Math.sqrt(sxx) > 1e-7 * Math.sqrt(sx2));
  }

  // rank(|c|) with ties broken by order of appearance ("first").
  // tolAbs (optional, default off): distances within tolAbs of the first of a run are ranked as equal. It is used
  // only for the "tied distances" note (shared/trimfill-notes.js); the result shown never uses it.
  function _rankAbsFirst(c, average, tolAbs) {
    var idx = c.map(function (v, i) { return { a: Math.abs(v), i: i }; });
    idx.sort(function (p, q) { return p.a - q.a || p.i - q.i; });
    if (tolAbs > 0) {
      for (var g0 = 0; g0 < idx.length;) { var g1 = g0 + 1; while (g1 < idx.length && idx[g1].a - idx[g0].a <= tolAbs) { idx[g1].a = idx[g0].a; g1++; } g0 = g1; }
      idx.sort(function (p, q) { return p.a - q.a || p.i - q.i; });
    }
    var r = new Array(c.length);
    for (var j = 0; j < idx.length; j++) r[idx[j].i] = j + 1;
    if(average) {
      for(var start=0;start<idx.length;){var end=start+1;while(end<idx.length&&idx[end].a===idx[start].a)end++;
        for(var q=start;q<end;q++)r[idx[q].i]=(start+1+end)/2;start=end;}
    }
    return r;
  }

  // trimAndFill(yi, vi, {method:'FE'|'DL'|'PM'|'REML', side:'left'|'right', maxiter})
  // opts.tieTol (optional, e.g. 1e-9): rank distances equal within rounding as tied; for the note only, off by default.
  // → { k0, side, mu, se, ciLo, ciHi, tau2, kOrig, imputed:[{yi,vi}], slopeSign }
  // With no side given and every SE equal: { k0: 0, side: null, sideUndetermined: true, imputed: [], ... } (unfilled pool).
  function trimAndFill(yi, vi, opts) {
    opts = opts || {};
    var method = opts.method || "DL";
    // meta::trimfill(ma.common=TRUE) trims about the common-effect mean,
    // then pools the filled studies with the requested random-effects method.
    var trimMethod = opts.maCommon === true ? "FE" : method;
    var k = yi.length;
    if (k < 3) return { k0: 0, side: opts.side || "left", kOrig: k, imputed: [],
      _pooled: _pool(yi, vi, method) };

    // No side given and no spread in the SEs: the side regression has no slope (its arithmetic leaves one of
    // rounding size, whose sign used to pick the side). meta::trimfill() and metafor::trimfill() stop here.
    // Nothing is imputed; the caller is told the side is undetermined and can ask the user for one.
    if (!opts.side && _noSpread(vi)) {
      var un = _pool(yi, vi, method);
      return { k0: 0, side: null, sideUndetermined: true, kOrig: k, slopeSign: 0,
        mu: un.mu, se: un.se, ciLo: un.ciLo, ciHi: un.ciHi, tau2: un.tau2, imputed: [], _pooled: un };
    }

    var slope = opts.maCommon === true ? _eggerSlope(yi, vi) : _regSlope(yi, vi, method);
    var side = opts.side || (opts.maCommon === true ? (slope > 0 ? "left" : "right") : (slope < 0 ? "right" : "left"));
    var s = (side === "left") ? 1 : -1;

    // z = s·yi sorted ascending (carry vi).
    var order = yi.map(function (_, i) { return i; })
      .sort(function (a, b) { return (s * yi[a]) - (s * yi[b]); });
    var z = order.map(function (i) { return s * yi[i]; });
    var vz = order.map(function (i) { return vi[i]; });

    // A distance that is 0 in exact arithmetic must stay 0: the pooled mean of equal effects can come back one bit off,
    // and then every study counted as lying on one side (10 identical effects: up to 6 studies filled in). Same rule as
    // pet-peese and pubbias-tests; meta::trimfill gives k0 = 0 for identical effects.
    var tiny = 4 * k * Number.EPSILON * Math.max.apply(null, z.map(Math.abs));
    var k0 = 0, k0sav = -1, iter = 0, betaZ = 0, maxiter = opts.maxiter || (opts.maCommon === true ? 50 : 100);
    function dist(v) { var d = v - betaZ; return Math.abs(d) <= tiny ? 0 : d; }
    while (Math.abs(k0 - k0sav) > 0 && k0 < k && iter < maxiter) {
      k0sav = k0; iter++;
      var nt = k - k0;
      betaZ = _poolMu(z.slice(0, nt), vz.slice(0, nt), trimMethod);
      var tolAbs = opts.tieTol > 0 ? opts.tieTol * Math.max(Math.abs(betaZ), Math.abs(z[0]), Math.abs(z[k - 1])) : 0;
      var ranks = _rankAbsFirst(z.map(dist), opts.maCommon === true, tolAbs);
      var Sr = 0;
      for (var i = 0; i < k; i++) if (dist(z[i]) > tolAbs) Sr += ranks[i];
      var L0 = (4 * Sr - k * (k + 1)) / (2 * k - 1);
      k0 = Math.max(0, Math.round(L0));
    }

    k0 = Math.min(k0, k - 1);
    // Impute k0 reflections of the most-extreme studies about the trimmed mean.
    var imputed = [];
    var fillY = yi.slice(), fillV = vi.slice();
    if (k0 > 0) {
      for (var t = k - k0; t < k; t++) {
        var zImp = 2 * betaZ - z[t];
        var yImp = s * zImp;            // back to original scale
        imputed.push({ yi: yImp, vi: vz[t] });
        fillY.push(yImp); fillV.push(vz[t]);
      }
    }
    var adj = _pool(fillY, fillV, method);
    return {
      k0: k0, side: side, kOrig: k, slopeSign: slope < 0 ? -1 : 1,
      mu: adj.mu, se: adj.se, ciLo: adj.ciLo, ciHi: adj.ciHi, tau2: adj.tau2,
      imputed: imputed, _pooled: adj,
    };
  }

  var api = { trimAndFill: trimAndFill, _noSpread: _noSpread, _eggerSlope: _eggerSlope, _regSlope: _regSlope, _rankAbsFirst: _rankAbsFirst };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmTrimFill = api;
})(typeof window !== "undefined" ? window : globalThis);
