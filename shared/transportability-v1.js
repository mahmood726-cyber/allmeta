/* shared/transportability-v1.js — transport a meta-analytic effect to a target
 * population via effect-modifier standardisation.
 *
 * Standard meta-analysis answers "what was the average effect ACROSS the
 * trials". Transportability answers "what effect should we expect in OUR
 * population", when an effect modifier (e.g. baseline risk, mean age, % with
 * diabetes) differs between the trials and the target. This is an aggregate,
 * IPD-free, one-covariate version of the ML-NMR / one-step-NMR transport idea:
 * fit a random-effects meta-regression on the modifier, then PREDICT the mean
 * effect at the target population's modifier value, propagating uncertainty.
 *
 * No mainstream systematic-review tool offers transport — it is a frontier
 * generalisability method. It is also strongly assumption-laden, so this module
 * also returns an unmeasured-modifier sensitivity (how much residual modifier
 * shift would nullify the transported effect) and the caller MUST surface the
 * transport assumptions. τ² is Paule-Mandel (not DL — k is usually < 10), CIs
 * are Knapp-Hartung t_{k-2} with the HKSJ q = max(1, RSS/(k-2)) floor, matching
 * the meta-regression app's conventions.
 *
 * Pure + dual-mode (node-testable; needs shared/ma-core.js for the t-quantile).
 * Browser global: window.AlmTransport.
 *
 * Inputs: studies [{est, se, x}] on the ANALYSIS scale (log for ratios);
 *         target = the target population's modifier value x*.
 */
(function (global) {
  "use strict";

  // The t quantile comes from shared/ma-core.js. Without it there is NO fallback: a normal quantile here
  // used to give narrower intervals still labelled Knapp-Hartung t_{k-2} (k = 8: 1.96 instead of 2.447).
  function qt(p, df) {
    if (global.AlmMaCore && typeof global.AlmMaCore._qt === "function") return global.AlmMaCore._qt(p, df);
    return NaN;
  }

  // Weighted centred sums for y ~ 1 + x. A determinant of the raw normal
  // equations can cancel even after plain centring when precisions differ.
  function _fit(y, x, w) {
    var s00 = 0, sx = 0, sy = 0, i, anchor = 0;
    for (i = 1; i < y.length; i++) if (w[i] > w[anchor]) anchor = i;
    for (i = 0; i < y.length; i++) {
      s00 += w[i];
      sx += w[i] * (x[i] - x[anchor]);
      sy += w[i] * (y[i] - y[anchor]);
    }
    var xbar = x[anchor] + sx / s00, ybar = y[anchor] + sy / s00, sxx = 0, sxy = 0;
    for (i = 0; i < y.length; i++) {
      var dx = x[i] - xbar;
      sxx += w[i] * dx * dx;
      sxy += w[i] * dx * (y[i] - ybar);
    }
    if (!(sxx > 0) || !isFinite(sxx) || !isFinite(s00)) return null;
    var b1 = sxy / sxx, b0 = ybar - b1 * xbar;
    var inv = [[1 / s00 + xbar * xbar / sxx, -xbar / sxx], [-xbar / sxx, 1 / sxx]];
    return { beta: [b0, b1], cov: inv, xbar: xbar, ybar: ybar, sumw: s00, sxx: sxx };
  }
  function _rss(y, x, w, fit) {
    var r = 0, i; for (i = 0; i < y.length; i++) { var e = (y[i] - fit.ybar) - fit.beta[1] * (x[i] - fit.xbar); r += w[i] * e * e; } return r;
  }

  // Paule-Mandel residual τ²: find τ² with Σ w_i(τ²)·resid² = k - 2.
  function _tau2PM(y, x, se2) {
    var k = y.length, dfree = k - 2;
    if (dfree < 1) return 0;
    function rssAt(t2) {
      var w = se2.map(function (v) { return 1 / (v + t2); });
      var f = _fit(y, x, w); if (!f) return null;
      return _rss(y, x, w, f);
    }
    var r0 = rssAt(0); if (r0 == null) return 0;
    if (r0 <= dfree) return 0;                              // no excess residual heterogeneity
    var lo = 0, hi = 1;
    for (var g = 0; g < 60 && rssAt(hi) > dfree; g++) hi *= 2; // bracket
    // Not bracketed after 60 doublings (RSS still > k - 2 at tau^2 = 2^60), or a singular fit inside the
    // bracket: the equation is unresolved. Returning the midpoint reported that as a fitted tau^2.
    var rh = rssAt(hi); if (rh == null || !(rh <= dfree)) return NaN;
    for (var it = 0; it < 200; it++) {
      var m = (lo + hi) / 2, rm = rssAt(m);
      if (rm == null || !isFinite(rm)) return NaN;
      if (rm > dfree) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }

  // Unit invariance: the fit is computed on effects and SEs divided by u, the power of two nearest the largest finite
  // |effect| or SE, and every effect-scale result is multiplied back by u (tau2 by u^2). Division by a power of two
  // is exact, so effects and SEs x s give the x1 results x s, whatever s. (The tau2 bracket [0, 2^60] and the 2x2
  // normal equations were in the data's units: from x1e9 on tau2 was "not resolved", at x1e+-150 the design
  // "singular". Scaling by the SEs alone failed the other way: SEs of 1e-9 with effects of 10 put tau2 = 66.7 at
  // 2^60 scaled units, past the bracket.) The factor is applied in steps of at most 2^1000, so a subnormal or
  // near-overflow input cannot make it Infinity; a result that does not fit in a double once scaled back is refused.
  function _ldexp(v, n) {
    while (n > 1000) { v *= Math.pow(2, 1000); n -= 1000; }
    while (n < -1000) { v *= Math.pow(2, -1000); n += 1000; }
    return v * Math.pow(2, n);
  }
  function _allFinite(o) {
    for (var key in o) {
      var v = o[key];
      if (typeof v === "boolean") continue;
      if (v && typeof v === "object") { if (!_allFinite(v)) return false; }
      else if (!Number.isFinite(v)) return false;
    }
    return true;
  }
  var RANGE_ERR = "the fit did not give finite estimates and intervals for these inputs (numerical range)";
  function transport(input) {
    input = input || {};
    var rows = input.studies, maxMag = 0;
    if (Array.isArray(rows)) for (var i = 0; i < rows.length; i++) {
      if (!rows[i]) continue;
      if (rows[i].se > maxMag && rows[i].se < Infinity) maxMag = rows[i].se;
      if (Number.isFinite(rows[i].est) && Math.abs(rows[i].est) > maxMag) maxMag = Math.abs(rows[i].est);
    }
    var e = maxMag > 0 ? Math.round(Math.log2(maxMag)) : 0;
    if (e === 0 || !isFinite(e)) {
      var r0 = transportFit(input);
      return r0.ok && !_allFinite(r0) ? { ok: false, error: RANGE_ERR } : r0;
    }
    // Only finite numbers are rescaled: anything else reaches the validation below unchanged (null must not become 0).
    var down = function (v) { return Number.isFinite(v) ? _ldexp(v, -e) : v; }, up = function (v) { return _ldexp(v, e); };
    var scaled = Object.assign({}, input, { studies: rows.map(function (r) {
      return r ? Object.assign({}, r, { est: down(r.est), se: down(r.se) }) : r;
    }) });
    var res = transportFit(scaled);
    if (!res.ok) return res;
    var pt = function (o) { return { x: o.x, est: up(o.est), se: up(o.se), ciLo: up(o.ciLo), ciHi: up(o.ciHi) }; };
    res.tau2 = up(up(res.tau2));
    res.slope = Object.assign({}, res.slope, { est: up(res.slope.est), se: up(res.slope.se), ciLo: up(res.slope.ciLo), ciHi: up(res.slope.ciHi) });
    res.atTrialMean = pt(res.atTrialMean);
    res.transported = pt(res.transported);
    res.shift = up(res.shift);
    res.sensitivity = { biasToNull: up(res.sensitivity.biasToNull), significant: res.sensitivity.significant };
    // A scaled SE that underflowed to 0 (subnormal inputs) or a result past the double range is not a result.
    if (!_allFinite(res) || !(res.transported.se > 0) || !(res.atTrialMean.se > 0)) return { ok: false, error: RANGE_ERR };
    return res;
  }

  function transportFit(input) {
    input = input || {};
    var rows = input.studies;
    if (!Array.isArray(rows)) return { ok: false, error: "studies must be an array" };
    for (var ri = 0; ri < rows.length; ri++) {
      var study = rows[ri];
      if (!study) return { ok: false, error: "study " + (ri + 1) + " is missing; no rows were dropped" };
      for (var fi = 0; fi < 3; fi++) {
        var field = ["est", "se", "x"][fi];
        if (!Number.isFinite(study[field]) || (field === "se" && !(study.se > 0)))
          return { ok: false, error: "study " + (ri + 1) + ": " + field + " must be a finite number" + (field === "se" ? " greater than zero" : "") + "; no rows were dropped" };
      }
    }
    var k = rows.length;
    if (k < 3) return { ok: false, error: "transport needs ≥3 studies with a modifier value" };
    var xs = rows.map(function (s) { return s.x; });
    if (Math.max.apply(null, xs) === Math.min.apply(null, xs)) return { ok: false, error: "the modifier is constant across studies — effect modification is not identifiable" };
    var target = input.target;
    if (!Number.isFinite(target)) return { ok: false, error: "target modifier value (x*) is required" };

    // The model is fitted on the modifier centred at its plain mean (the same model: only the intercept moves).
    // With the raw values the 2x2 normal equations cancel when the modifier is far from 0 relative to its spread:
    // the built-in example with 1e7 added to every modifier value and to x* gave a transported effect of -1.708
    // instead of -1.738 (hub/shared/tests/unit/transportability-r-validation.test.mjs).
    var xc = 0, ci; for (ci = 0; ci < k; ci++) xc += xs[ci] / k;
    var xraw = xs;
    xs = xs.map(function (v) { return v - xc; });
    if (Math.max.apply(null, xs) === Math.min.apply(null, xs)) xs = xraw, xc = 0;   // spread lost to rounding: keep the raw values
    var targetRaw = target; target = target - xc;
    var y = rows.map(function (s) { return s.est; });
    var se2 = rows.map(function (s) { return s.se * s.se; });
    var tau2 = _tau2PM(y, xs, se2);
    if (!isFinite(tau2)) return { ok: false, error: "the Paule-Mandel equation for tau^2 could not be resolved for these inputs (numerical range)" };
    var w = se2.map(function (v) { return 1 / (v + tau2); });
    var fit = _fit(y, xs, w);
    if (!fit) return { ok: false, error: RANGE_ERR };                 // x is not constant (checked above): singular only numerically

    var df = k - 2;
    var rss = _rss(y, xs, w, fit);
    var q = Math.max(1, rss / df);                          // HKSJ scaling, floored at 1
    var tcrit = qt(0.975, df);
    if (!isFinite(tcrit)) return { ok: false, error: "the t quantile (shared/ma-core.js) did not load, so the Knapp-Hartung t interval cannot be formed" };
    var xbar = fit.xbar;

    function predict(xstar) {
      var dx = xstar - fit.xbar;
      var est = fit.ybar + fit.beta[1] * dx;
      var v = q * (1 / fit.sumw + dx * dx / fit.sxx);
      var se = Math.sqrt(Math.max(0, v));
      return { x: xstar + xc, est: est, se: se, ciLo: est - tcrit * se, ciHi: est + tcrit * se };
    }

    var slopeSE = Math.sqrt(q * fit.cov[1][1]);
    var tSlope = fit.beta[1] / slopeSE;
    var pSlope = _tsf2(tSlope, df);
    var atTrial = predict(xbar);
    var trans = predict(target); trans.x = targetRaw;

    // Unmeasured-modifier sensitivity: the residual transported-effect shift
    // that would move the nearer CI bound to the null (analysis scale).
    // A non-finite estimate, SE or bound is a numerical failure, not a result (negative variances were clamped to 0).
    var vals = [fit.beta[0], fit.beta[1], slopeSE, pSlope, q, xbar, atTrial.est, atTrial.ciLo, atTrial.ciHi, trans.est, trans.ciLo, trans.ciHi];
    if (!vals.every(isFinite) || !(atTrial.se > 0) || !(trans.se > 0)) return { ok: false, error: RANGE_ERR };
    var nearBound = Math.abs(trans.ciLo) < Math.abs(trans.ciHi) ? trans.ciLo : trans.ciHi;
    var biasToNull = (trans.ciLo > 0 || trans.ciHi < 0) ? Math.abs(nearBound) : 0;

    return {
      ok: true, k: k, tau2: tau2, q: q, df: df, trialMean: xbar + xc,
      slope: { est: fit.beta[1], se: slopeSE, ciLo: fit.beta[1] - tcrit * slopeSE, ciHi: fit.beta[1] + tcrit * slopeSE, t: tSlope, p: pSlope },
      atTrialMean: atTrial,
      transported: trans,
      shift: fit.beta[1] * (target - xbar),
      sensitivity: { biasToNull: biasToNull, significant: biasToNull > 0 }
    };
  }

  // Student-t CDF (regularised incomplete beta) — local so the module is self-contained.
  function _tcdf(t, df) {
    var x = df / (df + t * t), a = df / 2, b = 0.5, ib = _betai(a, b, x);
    return t > 0 ? 1 - 0.5 * ib : 0.5 * ib;
  }
  // Two-sided P(|T| > |t|) = I_x(df/2, 1/2), x = df/(df + t^2): the tail itself, so it keeps
  // relative precision where 2 * (1 - tcdf(|t|)) would cancel to 0 (R: 2 * pt(-|t|, df)).
  function _tsf2(t, df) { return _betai(df / 2, 0.5, df / (df + t * t)); }
  function _betai(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(_gln(a + b) - _gln(a) - _gln(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * _betacf(a, b, x) / a : 1 - bt * _betacf(b, a, 1 - x) / b;
  }
  function _betacf(a, b, x) {
    // P58: converge to double precision (was 3e-7 / 200 iterations, which left slope p-values off by up to ~4e-9)
    var fpmin = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < fpmin) d = fpmin; d = 1 / d; var h = d, m;
    for (m = 1; m <= 300; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < fpmin) d = fpmin; c = 1 + aa / c; if (Math.abs(c) < fpmin) c = fpmin; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < fpmin) d = fpmin; c = 1 + aa / c; if (Math.abs(c) < fpmin) c = fpmin; d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-15) break;
    }
    return h;
  }
  // log-gamma, Lanczos g = 7, n = 9 (relative error ~1e-15; the previous 6-term version was ~2e-10). z > 0.
  var _LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function _gln(z) {
    if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - _gln(1 - z);
    z -= 1; var x = _LG[0], j;
    for (j = 1; j < 9; j++) x += _LG[j] / (z + j);
    var t = z + 7.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }

  var api = { transport: transport, _tau2PM: _tau2PM, _fit: _fit, _tcdf: _tcdf, _tsf2: _tsf2 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmTransport = api;
})(typeof window !== "undefined" ? window : globalThis);
