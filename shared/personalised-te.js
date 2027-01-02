/* shared/personalised-te.js — personalised treatment-effect synthesis via
 * empirical Bayes shrinkage of subgroup estimates.
 *
 * Standard meta-analysis returns a single pooled effect. Patients differ;
 * effects can differ across subgroups (defined by sex, age, baseline
 * severity, biomarker, …). When subgroup-specific effects are reported,
 * naively trusting a single subgroup's estimate is noisy; ignoring the
 * subgroup is biased. Empirical Bayes shrinkage gives each subgroup a
 * posterior estimate that's pulled toward the overall pooled effect with
 * weight 1 - w, w = σ²_between / (σ²_between + se²): the less precise the
 * subgroup relative to σ²_between, the more it is shrunk (not in inverse
 * proportion to its precision).
 *
 * Two layers of estimation:
 *
 *   1. Within each subgroup, pool the subgroup-specific effects across
 *      studies via inverse-variance (with PM τ²_subgroup; PM/REML not DL
 *      because subgroup k is small — DL is severely biased for k=1–3).
 *
 *   2. Across subgroups, treat each subgroup's pooled estimate ŷ_s as an
 *      observation of the true subgroup effect θ_s ~ N(μ, σ²_between).
 *      The James-Stein / empirical Bayes posterior is
 *        θ̂_s = ŵ_s · ŷ_s + (1 - ŵ_s) · μ̂
 *      where ŵ_s = σ²_between / (σ²_between + se²(ŷ_s)).
 *
 * The reported SE / 95% interval of θ̂_s is metafor::blup's: w·se² + (1−w)²·Var(μ̂),
 * conditional on the estimated σ²_between (it does not add σ² uncertainty).
 *
 * Personalised prediction: for a new patient with subgroup label s,
 * return θ̂_s with its posterior SE. For an unobserved subgroup (no
 * studies report it) the true effect is a new draw θ_new ~ N(μ, σ²_between),
 * so return μ̂ with the 95% PREDICTION interval
 *   μ̂ ± t_{k−1, 0.975} · sqrt(σ²_between + SE(μ̂)²),  k = number of subgroups
 * (Cochrane Handbook v6.5.1 §10.10.4.3, which uses k − 1 df).
 * This equals metafor predict() of rma(method="PM", test="t") on the subgroup
 * pools; a default test="z" fit would use qnorm instead. Higgins, Thompson &
 * Spiegelhalter 2009 (JRSS A 172:137-159) and Riley et al. 2011 use t with
 * k − 2 df (metafor predtype="Riley"), which is wider. Not estimable when
 * k < 2. The confidence interval of μ̂ is still returned as ci_lo/ci_hi.
 *
 * Reference: Brand R, Kragh Andersen P 1992 (Stat Med 11:1879-1894) on
 * empirical Bayes for clinical trials; Henderson NC, Louis TA, Wang C,
 * Varadhan R 2016 (BMC Med Res Methodol 16:128) on shrinkage in HTE
 * estimation. Modern unified framing: Kent DM et al. 2020
 * "The Predictive Approaches to Treatment effect Heterogeneity (PATH)
 * Statement" (Ann Intern Med 172:35-45).
 *
 * Input rows: { study, subgroup, yi, vi }
 *
 * Output:
 *   { overall: { mu, se, ci_lo, ci_hi, tau2 },
 *     subgroups: {
 *       [name]: { yi_pooled, se_pooled,            // raw subgroup pool
 *                 theta_shrunk, se_shrunk,          // EB posterior
 *                 ci_lo, ci_hi, shrinkage_weight,   // 0..1; 1 = no shrink
 *                 k }
 *     },
 *     sigma2_between }
 */
(function (global) {
  "use strict";

  function _ivPool(rows, tau2) {
    var sw = 0, swy = 0;
    for (var i = 0; i < rows.length; i++) {
      var w = 1 / (rows[i].vi + tau2);
      sw += w; swy += w * rows[i].yi;
    }
    return { mu: swy / sw, se: Math.sqrt(1 / sw), k: rows.length };
  }

  function _tau2_DL(rows) {
    var k = rows.length;
    if (k < 2) return 0;
    var w = rows.map(function (r) { return 1 / r.vi; });
    var sw = w.reduce(function (a, b) { return a + b; }, 0);
    var swy = 0;
    for (var i = 0; i < k; i++) swy += w[i] * rows[i].yi;
    var muFE = swy / sw;
    var Q = 0;
    for (var j = 0; j < k; j++) Q += w[j] * (rows[j].yi - muFE) * (rows[j].yi - muFE);
    var sw2 = w.reduce(function (a, b) { return a + b * b; }, 0);
    var denom = /* dl-scale:28a6ed699a */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, sw);
    if (!(denom > 0)) return 0; // Positive cross-products remain valid when one weight dominates.
    return Math.max(0, ((w).length < 2 || !(denom > 0) ? 0 : (Q - (k - 1)) / denom));
  }

  // Resolve the R-verified ma-core module in either browser (global.AlmMaCore)
  // or Node (require) scope; null if unreachable.
  function _maCore() {
    if (typeof global !== "undefined" && global && global.AlmMaCore) return global.AlmMaCore;
    if (typeof window !== "undefined" && window.AlmMaCore) return window.AlmMaCore;
    if (typeof require !== "undefined") { try { return require("./ma-core"); } catch (e) { /* ignore */ } }
    return null;
  }

  // Paule-Mandel τ². House convention is REML/PM for small k: subgroup pools
  // typically have k=1–3, where the DL estimator is severely biased. Reuses
  // ma-core.tau2PM (validated vs metafor); falls back to DL only if ma-core is
  // unreachable in scope.
  // Which estimator _tau2_PM actually used ("PM", or "DL" when ma-core is not loaded);
  // fit() reports it so a silent fallback is visible.
  function _tau2Method() {
    var mc = _maCore();
    return (mc && typeof mc.tau2PM === "function") ? "PM" : "DL";
  }

  function _tau2_PM(rows) {
    if (rows.length < 2) return 0;
    var mc = _maCore();
    if (mc && typeof mc.tau2PM === "function") {
      var yi = rows.map(function (r) { return r.yi; });
      var vi = rows.map(function (r) { return r.vi; });
      return mc.tau2PM(yi, vi);
    }
    return _tau2_DL(rows);
  }

  function fit(rowsIn, opts) {
    opts = opts || {};
    var Z975 = 1.959963984540054;
    // A label is any non-blank value (0 is a valid study or subgroup code); yi/vi must be numbers or numeric
    // strings: null, "", "  ", booleans and arrays are NOT read as 0 (the global isFinite() coerces them).
    function _label(v) { return (v === null || v === undefined) ? "" : String(v).trim(); }
    function _num(v) {
      if (typeof v === "number") return v;
      if (typeof v === "string" && v.trim() !== "") return Number(v);
      return NaN;
    }
    var rows = [], excluded = [];
    for (var r0 = 0; r0 < (rowsIn || []).length; r0++) {
      var rr = rowsIn[r0];
      if (!rr) continue;
      var st = _label(rr.study), sgl = _label(rr.subgroup), yv = _num(rr.yi), vv = _num(rr.vi);
      if (st && sgl && isFinite(yv) && isFinite(vv) && vv > 0) rows.push({ study: st, subgroup: sgl, yi: yv, vi: vv });
      // A row that was left out is named, with the reason: a missing effect ("NA") used to vanish and k fell by one with no word.
      else excluded.push({ row: r0 + 1, study: st || null, reason: !st ? "no study name" : !sgl ? "no subgroup" : !isFinite(yv) ? "missing or non-numeric effect" : "missing, non-numeric or non-positive variance" });
    }
    if (rows.length < 2) return { ok: false, error: "need ≥ 2 valid rows" };

    // Group by subgroup.
    var byGroup = Object.create(null);
    var groupOrder = [];
    for (var i = 0; i < rows.length; i++) {
      var g = rows[i].subgroup;
      if (!byGroup[g]) { byGroup[g] = []; groupOrder.push(g); }
      byGroup[g].push(rows[i]);
    }

    // (1) Per-subgroup random-effects pool (PM τ² within each subgroup;
    //     PM/REML not DL because subgroup k is small — see _tau2_PM).
    var subgroupPools = Object.create(null);
    for (var s = 0; s < groupOrder.length; s++) {
      var g2 = groupOrder[s];
      var grp = byGroup[g2];
      var tau2g = _tau2_PM(grp);
      var p = _ivPool(grp, tau2g);
      subgroupPools[g2] = {
        yi_pooled: p.mu, se_pooled: p.se, k: grp.length, tau2_within: tau2g,
      };
    }

    // (2) Across-subgroup pooled overall (treat each subgroup pool as one
    //     observation). Then estimate σ²_between via method of moments.
    var sgRows = groupOrder.map(function (g3) {
      return { yi: subgroupPools[g3].yi_pooled,
               vi: subgroupPools[g3].se_pooled * subgroupPools[g3].se_pooled };
    });
    var sigma2_between = _tau2_PM(sgRows);
    var overall = _ivPool(sgRows, sigma2_between);

    // (3) Empirical Bayes shrinkage per subgroup.
    var subgroupResults = Object.create(null);
    for (var s2 = 0; s2 < groupOrder.length; s2++) {
      var name = groupOrder[s2];
      var pool = subgroupPools[name];
      var seSq = pool.se_pooled * pool.se_pooled;
      // No absolute cutoffs: 1e-12 here (and as a floor on the variance below) changed the estimator with the
      // units, e.g. variances of 1e-16 gave w = 0 and SE 1e-6 where metafor::blup gives w = 0.5 and SE 8.66e-9
      // (Codex second opinion on #781).
      var w = (sigma2_between + seSq) > 0
        ? sigma2_between / (sigma2_between + seSq)
        : 0;
      var thetaShrunk = w * pool.yi_pooled + (1 - w) * overall.mu;
      // Variance of the BLUP given the estimated σ²_between (= metafor::blup se):
      //   Var = w·se² + (1−w)²·Var(μ̂). It treats σ²_between as known. (The former term
      //   w·se² + (1−w)·Var(μ̂) + w(1−w)(ŷ−μ̂)², labelled "Morris 1983", is the variance of a
      //   two-component mixture, not Morris's EB variance; it has no published source.)
      var v_post = w * seSq + (1 - w) * (1 - w) * overall.se * overall.se;
      var seShrunk = Math.sqrt(Math.max(0, v_post));
      subgroupResults[name] = {
        yi_pooled: pool.yi_pooled, se_pooled: pool.se_pooled,
        theta_shrunk: thetaShrunk, se_shrunk: seShrunk,
        ci_lo: thetaShrunk - Z975 * seShrunk,
        ci_hi: thetaShrunk + Z975 * seShrunk,
        shrinkage_weight: w, k: pool.k, tau2_within: pool.tau2_within,
      };
    }

    // A fit is reported only when every number in it is finite: inputs near the double maximum (yi 1e308, vi
    // 1e-10) gave ok:true with non-finite estimates, shown as "—" and exported as null (Codex second opinion).
    var nums = [overall.mu, overall.se, sigma2_between];
    for (var g4 in subgroupResults) { var sr = subgroupResults[g4]; nums.push(sr.theta_shrunk, sr.se_shrunk, sr.ci_lo, sr.ci_hi, sr.shrinkage_weight); }
    if (!nums.every(isFinite)) return { ok: false, error: "the estimates exceed the representable numeric range (rescale the effects, e.g. change units)" };
    // 95% prediction interval for the true effect in a new subgroup: mu +/- t_{G-1} sqrt(sigma2_between + SE^2),
    // G = number of subgroups pooled (Cochrane Handbook v6.5); null for G < 2 or without ma-core.
    var mcPi = _maCore();
    var piO = mcPi && typeof mcPi.predictionInterval === "function"
      ? mcPi.predictionInterval({ mu: overall.mu, se: overall.se, tau2: sigma2_between, k: sgRows.length }, 0.95) : null;
    return {
      ok: true,
      excluded: excluded,
      warnings: excluded.length ? [excluded.length + " row(s) were left out: " + excluded.slice(0, 6).map(function (x) { return (x.study || "row " + x.row) + " (" + x.reason + ")"; }).join("; ") + (excluded.length > 6 ? "; and " + (excluded.length - 6) + " more" : "") + "."] : [],
      overall: {
        mu: overall.mu, se: overall.se,
        ci_lo: overall.mu - Z975 * overall.se,
        ci_hi: overall.mu + Z975 * overall.se,
        pi_lo: piO ? piO.lo : null, pi_hi: piO ? piO.hi : null, k: sgRows.length,
        tau2: sigma2_between,
      },
      subgroups: subgroupResults,
      sigma2_between: sigma2_between,
      tau2_method: _tau2Method(),
      n_subgroups: groupOrder.length,
      n_rows: rows.length,
    };
  }

  // Student-t quantile from the R-checked ma-core (exact t-CDF inverted by bisection); null if ma-core is not loaded.
  function _qt(p, df) {
    var mc = _maCore();
    return (mc && typeof mc._qt === "function") ? mc._qt(p, df) : null;
  }

  /**
   * Predict the treatment effect for a patient described by a subgroup
   * label. Returns { estimate, se, ci_lo, ci_hi, basis, shrinkage_weight, interval }.
   *   basis = "subgroup-shrunk"  — used the EB posterior (BLUP) for that subgroup;
   *                                interval "blup" = ci_lo/ci_hi (metafor::blup).
   *   basis = "overall-fallback" — subgroup not observed: estimate μ̂, interval "prediction":
   *                                pi_lo/pi_hi = μ̂ ± t_{k−1} · se_pred, se_pred = sqrt(σ²_between + SE(μ̂)²),
   *                                pi_df = k − 1 (k subgroups); null when k < 2. ci_lo/ci_hi stay the
   *                                confidence interval of μ̂ (not an interval for a new subgroup).
   */
  function predict(fitResult, subgroupLabel) {
    if (!fitResult || !fitResult.ok) return null;
    var Z = 1.959963984540054;
    var sg = fitResult.subgroups[subgroupLabel];
    if (sg) {
      return {
        estimate: sg.theta_shrunk, se: sg.se_shrunk,
        ci_lo: sg.ci_lo, ci_hi: sg.ci_hi,
        basis: "subgroup-shrunk", shrinkage_weight: sg.shrinkage_weight,
        interval: "blup",
      };
    }
    var o = fitResult.overall;
    var k = fitResult.n_subgroups;
    var sePred = Math.sqrt(fitResult.sigma2_between + o.se * o.se);
    var df = k - 1, q = df >= 1 ? _qt(0.975, df) : null;
    if (!(typeof q === "number" && isFinite(q))) q = null;
    return {
      estimate: o.mu, se: o.se,
      ci_lo: o.ci_lo, ci_hi: o.ci_hi,
      basis: "overall-fallback", shrinkage_weight: 0,
      interval: "prediction", se_pred: sePred,
      pi_df: df >= 1 ? df : null, pi_q: q,
      pi_lo: q === null ? null : o.mu - q * sePred,
      pi_hi: q === null ? null : o.mu + q * sePred,
    };
  }

  var api = {
    fit: fit, predict: predict,
    _ivPool: _ivPool, _tau2_DL: _tau2_DL, _tau2_PM: _tau2_PM, _qt: _qt,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmPersonalisedTE = api;
})(typeof window !== "undefined" ? window : globalThis);
