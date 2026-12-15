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
 * claimed for them, and they are not validated against an external
 * reference.
 */
(function (global) {
  "use strict";

  // In node, ensure the audited pooling engine (AlmMaCore, used for PM τ²)
  // is loaded; in the browser it is provided by a prior <script> tag.
  if (typeof global.AlmMaCore === "undefined" && typeof require === "function") {
    try { require("./ma-core.js"); } catch (e) { /* other loader */ }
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

    // Pull current RoB (with bias 0 if no history → trust default low).
    var prepared = [];
    for (var i = 0; i < eligible.length; i++) {
      var r = eligible[i];
      var rob = _latestRobAsOf(r.rob_history, asOf);
      var bias = rob ? biasFromRob(rob.rob, biasMap) : 0;
      if (bias >= 1) continue;   // exclusion
      prepared.push({ yi: r.yi, vi: r.vi, bias: bias, rob_used: rob });
    }
    if (prepared.length < 2) {
      return { date: asOf, mu: NaN, se: NaN, k: 0, tau2: NaN,
               warning: "no studies remain after RoB exclusion at this snapshot" };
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
      detail: prepared.map(function (p) {
        return { yi: p.yi, vi: p.vi, bias: p.bias,
                 rob: p.rob_used ? p.rob_used.rob : null,
                 rob_date: p.rob_used ? p.rob_used.date : null };
      }),
    };
  }

  /**
   * Compute pooled estimates at each of a list of snapshot dates.
   * Returns the series with drift_vs_prev = mu[i] − mu[i-1] for trend
   * visualisation.
   */
  function poolOverTime(rows, snapshotDates, opts) {
    if (!Array.isArray(snapshotDates) || !snapshotDates.length) return [];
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

  var api = {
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
