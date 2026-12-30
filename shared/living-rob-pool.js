/* shared/living-rob-pool.js — living-evidence pooling with time-varying RoB.
 *
 * Standard living meta-analysis re-pools every time a new study lands.
 * This module adds two enhancements over the naive re-pool:
 *
 *   1. LATEST-RATING WEIGHTING — a study can be re-rated over time
 *      (e.g., judged "low risk" in 2020 and "some concerns" in 2024).
 *      Each study carries a list of (date, rob) ratings; at each snapshot
 *      pooling uses the LATEST rating dated on or before that snapshot,
 *      with effective weight w_eff = (1 − bias(rob_latest)) × 1/(v + τ²).
 *      Earlier ratings are replaced, not decayed: the age of a rating
 *      does not enter the weight.
 *
 *   2. SNAPSHOT TRACKING — given a list of snapshot dates (e.g. quarterly),
 *      compute the pooled estimate AS-OF each snapshot using only studies
 *      that existed and ratings that were assigned by that date. The
 *      result is a per-snapshot { date, mu, se, k, drift } series that
 *      surfaces drift in the pooled estimate over time.
 *
 * Input: rows of { yi, vi, published_date, rob_history: [{date, rob}, ...] }
 * where rob_history is sorted ascending by date.
 *
 * Output:
 *   { snapshots: [{ date, mu, se, ci_lo, ci_hi, tau2, k, drift_vs_prev,
 *                   warning? }, ...] }
 *
 * Reference (living systematic reviews in general): Elliott JH et al.
 * 2017 "Living systematic reviews: an emerging opportunity to narrow the
 * evidence-practice gap", PLOS Med 14(2):e1002264.  The (1 − bias)
 * down-weighting by the latest RoB rating and the default bias map below
 * are this module's own sensitivity heuristic; no published method is
 * claimed for them. Given those weights, the pooled mu, SE and PM tau2 at
 * every snapshot are checked against R metafor::rma (weights = (1 - bias) /
 * (vi + tau2), tau2 fixed): hub/shared/tests/unit/living-rob-pool-r-validation.*
 */
(function (global) {
  "use strict";

  // In node, ensure the audited pooling engine (AlmMaCore, used for PM τ²)
  // is loaded; in the browser it is provided by a prior <script> tag.
  if (typeof global.AlmMaCore === "undefined" && typeof require === "function") {
    try { require("./ma-core.js"); } catch (e) { /* other loader */ }
  }
  if (typeof global.AlmSequentialMA === "undefined" && typeof require === "function") {
    try { require("./sequential-ma.js"); } catch (e) { /* page loads it by <script> */ }
  }

  if (typeof global.AlmLivingForecast === "undefined" && typeof require === "function") {
    try { require("./living-forecast.js"); } catch (e) { /* page loads it by <script> */ }
  }

  // ---- RoB → bias map (reuse from network-bias-adjust default) ----------

  var DEFAULT_BIAS_MAP = {
    low: 0, "some": 0.25, "some-concerns": 0.25, moderate: 0.25,
    high: 0.5, serious: 0.5, critical: 0.5, "very-high": 0.7,
    unclear: 0.25, "no-info": 0.25, "no-information": 0.25,
  };

  // "Some concerns", "some_concerns" and "High risk" are the same ratings as some-concerns and high
  // (they were looked up verbatim and fell through to bias 0, i.e. low risk).
  function robKey(rob) {
    return rob.toLowerCase().trim().replace(/[\s_]+/g, "-").replace(/-risk(-of-bias)?$/, "");
  }
  // The rating as written (lower case, as main looked it up), else its normalised form, else a map key
  // that normalises to the same rating: a custom map keyed "some concerns" keeps working.
  function lookupRob(rob, m) {
    if (typeof rob !== "string") return undefined;
    var v = m[rob.toLowerCase().trim()];
    if (isFinite(v)) return v;
    var k = robKey(rob);
    if (isFinite(m[k])) return m[k];
    for (var key in m) if (Object.prototype.hasOwnProperty.call(m, key) && robKey(key) === k && isFinite(m[key])) return m[key];
    return undefined;
  }
  function biasFromRob(rob, customMap) {
    var v = lookupRob(rob, customMap || DEFAULT_BIAS_MAP);
    return isFinite(v) ? v : 0;
  }
  // True when the rating is in the map; an unknown rating would otherwise count as low risk.
  function isKnownRob(rob, customMap) {
    return isFinite(lookupRob(rob, customMap || DEFAULT_BIAS_MAP));
  }

  // ---- Resolve the RoB rating effective at `asOf` for a study -----------

  function _latestRobAsOf(robHistory, asOf) {
    if (!Array.isArray(robHistory) || !robHistory.length) return null;
    var asOfMs = new Date(asOf).getTime();
    var latest = null;
    for (var i = 0; i < robHistory.length; i++) {
      var rd = new Date(robHistory[i].date).getTime();
      if (rd > asOfMs) continue;
      if (!latest || rd > new Date(latest.date).getTime()) latest = robHistory[i];
    }
    return latest;
  }

  // ---- DL τ² pool with optional bias weights -----------------------------

  function _poolSnapshot(rows, asOf, opts) {
    opts = opts || {};
    var biasMap = opts.biasMap || DEFAULT_BIAS_MAP;
    // opts.biasScale multiplies every bias in the map (1 = the map as given). It is the knob of biasSensitivity():
    // the size of the bias is an assumption, so the page shows the pool over a range of sizes.
    var biasScale = (opts.biasScale == null) ? 1 : Number(opts.biasScale);
    if (!isFinite(biasScale) || biasScale < 0) throw new Error("biasScale must be a number >= 0");
    var asOfMs = new Date(asOf).getTime();

    // Filter to studies that existed by asOf.
    var eligible = rows.filter(function (r) {
      var pubMs = r.published_date ? new Date(r.published_date).getTime() : -Infinity;
      return pubMs <= asOfMs;
    });
    if (eligible.length < 2) {
      return { date: asOf, mu: NaN, se: NaN,
               k: eligible.length, k_eligible: eligible.length, tau2: NaN,
               warning: "fewer than 2 studies available at this snapshot" };
    }

    // Pull current RoB. A study with no rating in force at this snapshot (empty history, or first rated later) keeps
    // bias 0, i.e. it is pooled as if at low risk; it is listed in `unrated` (1-based input row) so the page can say so.
    var prepared = [], unrated = [];
    for (var i = 0; i < eligible.length; i++) {
      var r = eligible[i];
      var rob = _latestRobAsOf(r.rob_history, asOf);
      var bias = rob ? biasFromRob(rob.rob, biasMap) * biasScale : 0;
      if (!rob) unrated.push(rows.indexOf(r) + 1);
      if (bias >= 1) continue;   // exclusion
      prepared.push({ yi: r.yi, vi: r.vi, bias: bias, rob_used: rob });
    }
    if (prepared.length < 2) {
      return { date: asOf, mu: NaN, se: NaN, k: 0, tau2: NaN,
               unrated: unrated, warning: "no studies remain after RoB exclusion at this snapshot" };
    }

    // τ² via Paule–Mandel (PM) on the un-downweighted studies — house
    // default for the small k this living-MA module targets; DL is
    // downward-biased there. bias is a sensitivity adjustment on the pool,
    // not a heterogeneity reduction (Cochrane Handbook §10.10).
    var yiArr = prepared.map(function (p) { return p.yi; });
    var viArr = prepared.map(function (p) { return p.vi; });
    var tau2 = global.AlmMaCore.tau2PM(yiArr, viArr);

    // Bias-adjusted RE pool: w_eff = (1 − bias) / (v + τ²)
    var sw = 0, swy = 0, sww2 = 0;
    for (var m = 0; m < prepared.length; m++) {
      var w = (1 - prepared[m].bias) / (prepared[m].vi + tau2);
      sw += w;
      swy += w * prepared[m].yi;
      sww2 += w * w * (prepared[m].vi + tau2);
    }
    var mu = swy / sw;
    // Sandwich SE for non-IV (bias-scaled) weights: sqrt(Σ w_i² (v_i+τ²)) / Σ w_i.
    // Reduces to sqrt(1/Σw) when all bias equal.
    var se = Math.sqrt(sww2) / sw;
    var Z975 = 1.959963984540054;
    // 95% prediction interval: mu +/- t_{k-1} sqrt(tau2 + SE^2) with the SE reported above (Cochrane Handbook v6.5).
    var pi = global.AlmMaCore.predictionInterval({ mu: mu, se: se, tau2: tau2, k: prepared.length }, 0.95);
    return {
      date: asOf,
      mu: mu, se: se,
      ci_lo: mu - Z975 * se, ci_hi: mu + Z975 * se,
      pi_lo: pi ? pi.lo : null, pi_hi: pi ? pi.hi : null,
      tau2: tau2,
      k: prepared.length,
      k_eligible: eligible.length,
      unrated: unrated,
      detail: prepared.map(function (p) {
        return { yi: p.yi, vi: p.vi, bias: p.bias,
                 rob: p.rob_used ? p.rob_used.rob : null,
                 rob_date: p.rob_used ? p.rob_used.date : null };
      }),
    };
  }

  // ---- Date checks --------------------------------------------------------
  // A date that does not parse used to be dropped silently: a study with such a published_date
  // left every snapshot (NaN <= t is false), and a rating with such a date counted as dated
  // before every snapshot (NaN > t is false). Refuse them instead, naming the row.
  function _badDate(d) {
    // Validate the exact value that parsing and chronological sorting will use.
    if (typeof d !== "string" || d.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return true;
    var t = new Date(d).getTime();
    if (!isFinite(t)) return true;
    // yyyy-mm-dd must be a real calendar day (no 2024-02-30 rolling into March).
    return new Date(t).toISOString().slice(0, 10) !== d;
  }

  function _checkDates(rows, snapshotDates, biasMap) {
    var problems = [];
    rows.forEach(function (r, i) {
      if (_badDate(r.published_date)) {
        problems.push("study " + (i + 1) + ': published date "' + r.published_date + '" is not a date (use yyyy-mm-dd)');
      }
      (r.rob_history || []).forEach(function (h) {
        if (_badDate(String(h.date))) problems.push("study " + (i + 1) + ': RoB rating date "' + h.date + '" is not a date (use yyyy-mm-dd)');
        // An unknown rating would count as low risk (bias 0) without a word: refuse it and name it.
        if (!isKnownRob(h.rob, biasMap)) problems.push("study " + (i + 1) + ': RoB rating "' + h.rob + '" is not in the bias map');
      });
    });
    snapshotDates.forEach(function (d) {
      if (_badDate(String(d))) problems.push('snapshot date "' + d + '" is not a date (use yyyy-mm-dd)');
    });
    if (problems.length) throw new Error(problems.join("; "));
  }

  /**
   * Compute pooled estimates at each of a list of snapshot dates.
   * Returns the series with drift_vs_prev = mu[i] − mu[i-1] for trend
   * visualisation.
   */
  function poolOverTime(rows, snapshotDates, opts) {
    if (!Array.isArray(snapshotDates) || !snapshotDates.length) return [];
    _checkDates(rows, snapshotDates, opts && opts.biasMap);
    var sorted = snapshotDates.slice().sort();
    var prev = null;
    return sorted.map(function (d) {
      var snap = _poolSnapshot(rows, d, opts);
      // No change is defined next to a snapshot without a pooled estimate (null, not 0).
      snap.drift_vs_prev = (prev && isFinite(snap.mu) && isFinite(prev.mu))
        ? (snap.mu - prev.mu) : (prev ? null : 0);
      prev = snap;
      return snap;
    });
  }

  /**
   * Build a sensible default list of snapshot dates between min and max
   * of all study publication / rob dates, spaced at `intervalDays` apart.
   */
  function defaultSnapshots(rows, intervalDays) {
    _checkDates(rows, []);
    intervalDays = intervalDays || 90;
    var dates = [];
    rows.forEach(function (r) {
      if (r.published_date) dates.push(new Date(r.published_date).getTime());
      (r.rob_history || []).forEach(function (h) { dates.push(new Date(h.date).getTime()); });
    });
    if (!dates.length) return [];
    var lo = Math.min.apply(null, dates), hi = Math.max.apply(null, dates);
    var out = [];
    for (var t = lo; t <= hi; t += intervalDays * 24 * 3600 * 1000) {
      out.push(new Date(t).toISOString().slice(0, 10));
    }
    if (out[out.length - 1] !== new Date(hi).toISOString().slice(0, 10)) {
      out.push(new Date(hi).toISOString().slice(0, 10));
    }
    return out;
  }


  // ---- Sensitivity of the pool to the size of the bias --------------------
  //
  // The (1 - bias) weights rest on an assumed bias size that the data cannot confirm. biasSensitivity() re-pools the
  // snapshot at `asOf` with the whole bias map multiplied by each factor in opts.scales (default 0, 0.5, 1, 1.5, 2;
  // 0 = no down-weighting = the ordinary random-effects pool with the PM tau2), and finds the smallest factor in
  // [0, opts.maxScale] (default 4) at which the 95% CI first includes opts.null (default 0) or first excludes it,
  // i.e. the factor at which the conclusion changes ("tipping factor"), by bisection to 1e-6. A factor that makes a
  // bias reach 1 excludes that study (the rule of the main pool), so the pool is not continuous there; the tipping
  // search says so (jump: true) instead of reporting a smooth root.
  function biasSensitivity(rows, asOf, opts) {
    opts = opts || {};
    _checkDates(rows, [asOf], opts.biasMap);
    var scales = (opts.scales && opts.scales.length) ? opts.scales.slice() : [0, 0.5, 1, 1.5, 2];
    var nullV = (opts.null == null) ? 0 : Number(opts.null);
    var maxScale = opts.maxScale > 0 ? Number(opts.maxScale) : 4;
    function at(sc) {
      var o = {}; for (var k in opts) o[k] = opts[k];
      o.biasScale = sc;
      return _poolSnapshot(rows, asOf, o);
    }
    var table = scales.map(function (sc) {
      var s = at(sc);
      return { scale: sc, mu: s.mu, se: s.se, ci_lo: s.ci_lo, ci_hi: s.ci_hi, tau2: s.tau2, k: s.k,
               excludes_null: isFinite(s.ci_lo) ? (s.ci_lo > nullV || s.ci_hi < nullV) : null, warning: s.warning };
    });
    function excl(sc) { var s = at(sc); return isFinite(s.ci_lo) ? (s.ci_lo > nullV || s.ci_hi < nullV) : null; }
    var base = excl(1), tipping = { from: base, scale: null, jump: false, searched_to: maxScale };
    if (base !== null) {
      // Walk up in steps of 0.01 to bracket the first change from the state at scale 1, then bisect.
      var step = 0.01, lo = 1, hi = null;
      for (var si = 1, sc = 1 + step; sc <= maxScale + 1e-9; si++, sc = 1 + si * step) {
        var e = excl(sc);
        if (e !== base) { hi = sc; break; }
        lo = sc;
      }
      if (hi !== null) {
        var kLo = at(lo).k;
        for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {
          var mid = (lo + hi) / 2;
          if (excl(mid) === base) lo = mid; else hi = mid;
        }
        tipping.scale = hi;
        tipping.jump = at(hi).k !== kLo;
        // The same search downwards (factor < 1) is not needed: factor 0 is in the table.
      }
    }
    return { date: asOf, null_value: nullV, table: table, tipping: tipping };
  }

  // ---- Protection against chance findings: group-sequential overlay -------
  //
  // Repeated updating tests the pooled effect at each snapshot, so the chance of a spurious "significant" result at
  // some snapshot exceeds alpha. sequentialOverlay() turns a snapshot series into looks (z = mu / se, information
  // I = 1 / se^2, t = I / required information) and gives the Lan-DeMets alpha-spending boundary at each look (per-side
  // convention by default: the spending function of alpha/2 on each side, as in gsDesign, ldbounds and RTSA; the
  // 'total' convention spent alpha/2 per side from a(t) = 2 - 2*Phi(z/sqrt t) and sat 0.3 below gsDesign at early looks) from
  // shared/sequential-ma.js (exact recursive integration; checked against gsDesign-style exact solutions and RTSA in
  // sequential-ma-r-validation.*). Required information: opts.requiredInfo, else (z_{1-alpha/2} + z_{1-beta})^2 /
  // opts.delta^2 (Wetterslev 2008, in units of sum 1/SE^2), else the information of the last snapshot (then the last
  // look has t = 1 and an unadjusted-size final test: the earlier looks are still protected, and the result says so).
  // Snapshots need strictly increasing information; one that does not add information (a re-rating without a new study
  // can lower it) is left out and listed in `skipped`. The boundaries are those of independent increments of
  // information; with random effects, re-weighting by RoB and a tau2 re-estimated at each look that holds only
  // approximately, which the result states in `approximation`.
  function sequentialOverlay(series, opts) {
    opts = opts || {};
    var SM = global.AlmSequentialMA;
    if (!SM && typeof require === "function") { try { SM = require("./sequential-ma.js"); } catch (e) { SM = null; } }
    if (!SM) throw new Error("shared/sequential-ma.js is not loaded");
    var alpha = opts.alpha == null ? 0.05 : Number(opts.alpha), beta = opts.beta == null ? 0.2 : Number(opts.beta);
    var looks = [], skipped = [], lastI = 0;
    series.forEach(function (s) {
      if (!(isFinite(s.mu) && isFinite(s.se) && s.se > 0)) { skipped.push({ date: s.date, reason: "no pooled estimate" }); return; }
      var I = 1 / (s.se * s.se);
      if (!(I > lastI * (1 + 1e-12))) { skipped.push({ date: s.date, reason: "information did not increase" }); return; }
      lastI = I; looks.push({ date: s.date, z: s.mu / s.se, I: I, mu: s.mu, se: s.se });
    });
    if (!looks.length) return { looks: [], skipped: skipped, required_info: null, source: null, message: "no snapshot has a pooled estimate" };
    var req, source;
    if (opts.requiredInfo > 0) { req = Number(opts.requiredInfo); source = "given"; }
    else if (opts.delta > 0) {
      var za = SM._qnorm(1 - alpha / 2), zb = SM._qnorm(1 - beta);
      req = Math.pow(za + zb, 2) / (opts.delta * opts.delta); source = "delta";
    } else { req = looks[looks.length - 1].I; source = "last-snapshot"; }
    var res = SM.computeBoundary(looks.map(function (l) { return { t: l.I / req, z: l.z }; }),
      { alpha: alpha, beta: beta, family: opts.family || "OBF", sided: 2, spendingConvention: opts.spendingConvention || "per-side" });
    looks.forEach(function (l, i) {
      var r = res.looks[i];
      l.t = r.t; l.boundary = r.alpha_boundary; l.alpha_exhausted = !isFinite(r.alpha_boundary);
      l.crossed = l.alpha_exhausted ? null : Math.abs(l.z) >= r.alpha_boundary;   // null: all alpha is spent (t > 1), no further efficacy test
      l.fixed_sample_significant = Math.abs(l.z) >= SM._qnorm(1 - alpha / 2);
      l.decision = r.decision;
    });
    var lastBoundary = looks[looks.length - 1].boundary, usual = SM._qnorm(1 - alpha / 2);
    return {
      looks: looks, skipped: skipped, required_info: req, source: source, alpha: alpha, family: res.family,
      info_fraction_last: looks[looks.length - 1].t,
      approximation: "Boundaries assume independent increments of information. RoB re-weighting and a tau2 re-estimated at each snapshot depart from that, so treat the boundary as guidance, not an exact type-I error guarantee.",
      warning: source === "last-snapshot"
        ? "No required information size or target effect was given: the last snapshot is taken as the full information (t = 1). Its boundary is " + lastBoundary.toFixed(3) + (lastBoundary - usual > 5e-4 ? ", above the " + usual.toFixed(2) + " of a single analysis, because the earlier snapshots used part of the error rate" : ", as in a single analysis") + ". Earlier snapshots are protected; give a target effect to see how much information is still missing."
        : (looks[looks.length - 1].t < 1 ? "Required information is not reached: the pooled result is still provisional." : null),
    };
  }

  // ---- Will the next trial change this pool? (shared/living-forecast.js) --------------------------------------------
  // Forecast for ONE snapshot (as returned by poolOverTime). The snapshot's mu, se and tau2 are used as given; a
  // study that is added gets the ordinary random-effects weight 1/(v + tau2), whereas the snapshot may have
  // down-weighted studies by RoB, so with RoB down-weighting the update is an approximation (said in the result).
  function updateForecast(snapshot, newTrial, decision, ctx) {
    var LF = global.AlmLivingForecast;
    if (!LF) throw new Error("shared/living-forecast.js is not loaded");
    if (!snapshot || !isFinite(snapshot.mu) || !(snapshot.se > 0)) throw new Error("the snapshot has no pooled estimate");
    var fit = { mu: snapshot.mu, se: snapshot.se, tau2: snapshot.tau2, k: snapshot.k };
    var res = LF.forecast(fit, newTrial, decision, ctx);
    res.forecast_for = snapshot.date;
    var rob = (snapshot.detail || []).some(function (d) { return d.bias > 0; });
    if (rob) res.approximation += " This snapshot down-weights studies by RoB; the new trial is added with its ordinary weight, so the update is approximate.";
    return res;
  }

  var api = {
    updateForecast: updateForecast,
    biasSensitivity: biasSensitivity,
    sequentialOverlay: sequentialOverlay,
    biasFromRob: biasFromRob,
    isKnownRob: isKnownRob,
    DEFAULT_BIAS_MAP: DEFAULT_BIAS_MAP,
    poolOverTime: poolOverTime,
    defaultSnapshots: defaultSnapshots,
    _latestRobAsOf: _latestRobAsOf,
    _poolSnapshot: _poolSnapshot,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmLivingRoB = api;
})(typeof window !== "undefined" ? window : globalThis);
