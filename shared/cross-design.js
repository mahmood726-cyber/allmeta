/* shared/cross-design.js — Cross-design synthesis (RCT + observational).
 *
 * Three methods, in increasing assumption-strength:
 *
 *   1. NAIVE_POOL         — all studies pooled with standard RE weights.
 *                           Anti-conservative; reported for comparison only.
 *
 *   2. POWER_PRIOR        — observational studies enter at weight α ∈ [0, 1].
 *                           α=0 ignores them; α=1 = naive pool. Effective
 *                           weight w_eff = α / (v_i + τ²). Reference: Ibrahim &
 *                           Chen 2000 (Stat Sci); used in HTA decision models.
 *
 *   3. DESIGN_BIAS_RE     — hierarchical model with a design-specific bias
 *                           term. Each observational study j carries a bias
 *                           δ_j ~ N(δ_obs, σ²_bias), so y_j = μ + δ_j + ε_j.
 *                           Reference: Welton, Cooper, Ades, Lu, Sutton 2009
 *                           (Stat Med); Schmitz, Adams, Walsh 2013 (Res Synth
 *                           Methods). Implemented via DerSimonian-Laird /
 *                           method-of-moments estimation.
 *
 * Inputs:
 *   { yi, vi, design }   where design ∈ "rct" | "obs"
 *
 * Output (per method):
 *   { method, mu, sePost, ci_lo, ci_hi, tau2, k_rct, k_obs, deltaObs?,
 *     deltaSE?, biasVar? }
 */
(function (global) {
  "use strict";

  // ---- Common: DL τ² + IV pool helpers ---------------------------------

  // shared/ma-core.js (prediction interval): the page loads it first; in node it is required.
  function _core() {
    if (global.AlmMaCore) return global.AlmMaCore;
    if (typeof require === "function") { try { return require("./ma-core.js"); } catch (e) { return null; } }
    return null;
  }

  function _tau2_DL(yi, vi) {
    var k = yi.length;
    if (k < 2) return 0;
    var w = vi.map(function (v) { return 1 / v; });
    var sw = w.reduce(function (a, b) { return a + b; }, 0);
    var swy = 0;
    for (var i = 0; i < k; i++) swy += w[i] * yi[i];
    var muFE = swy / sw;
    var Q = 0;
    for (var j = 0; j < k; j++) Q += w[j] * (yi[j] - muFE) * (yi[j] - muFE);
    // sw - sum(w^2)/sw = sum_i w_i * (sum of the other weights) / sw: positive terms, no cancellation and no
    // absolute cutoff (denom <= 1e-12 set tau2 = 0 whenever the variances were large, e.g. vi = 1e14; round 2).
    var denom = 0, before = 0;
    var suffix = new Array(k + 1); suffix[k] = 0;
    for (var s2 = k - 1; s2 >= 0; s2--) suffix[s2] = suffix[s2 + 1] + w[s2];
    for (var n = 0; n < k; n++) { denom += w[n] * ((before + suffix[n + 1]) / sw); before += w[n]; }
    if (!(denom > 0)) return 0;
    return Math.max(0, (Q - (k - 1)) / denom);
  }

  function _ivPool(yi, vi, tau2) {
    var sw = 0, swy = 0;
    for (var i = 0; i < yi.length; i++) {
      var w = 1 / (vi[i] + tau2);
      sw += w; swy += w * yi[i];
    }
    // Guard: empty input or all-zero weights leave sw=0, which yields
    // mu = 0/0 = NaN and se = sqrt(1/0) = Infinity. Return a defined
    // sentinel rather than letting NaN/Infinity propagate silently.
    if (!(sw > 0)) return { mu: null, se: null, warning: "no poolable studies (empty input or all weights zero)" };
    return { mu: swy / sw, se: Math.sqrt(1 / sw) };
  }

  // The global isFinite() coerces: null, "", " " and true all pass it, and a missing effect or variance entered the
  // pool as 0 (or 1). Rows must carry real numbers (blank or non-numeric values are refused, naming the row).
  function _checkRows(rows) {
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r || typeof r.yi !== "number" || !isFinite(r.yi) || typeof r.vi !== "number" || isNaN(r.vi))
        throw new RangeError("cross-design row " + (i + 1) + ": yi and vi must be numbers (missing or non-numeric value)");
    }
  }

  // ---- Method 1: NAIVE pool --------------------------------------------

  function fit_naive(rows) {
    _checkRows(rows);
    var yi = rows.map(function (r) { return r.yi; });
    var vi = rows.map(function (r) { return r.vi; });
    var tau2 = _tau2_DL(yi, vi);
    var p = _ivPool(yi, vi, tau2);
    var Z975 = 1.959963984540054;
    var k_rct = rows.filter(function (r) { return r.design === "rct"; }).length;
    var k_obs = rows.filter(function (r) { return r.design === "obs"; }).length;
    if (p.mu === null) {
      return {
        method: "NAIVE_POOL",
        mu: null, sePost: null, ci_lo: null, ci_hi: null,
        tau2: tau2, k_rct: k_rct, k_obs: k_obs, warning: p.warning,
      };
    }
    // 95% prediction interval of the naive RE pool: mu +/- t_{k-1} sqrt(tau2 + SE^2) (Cochrane Handbook v6.5),
    // via shared/ma-core.js; null for k < 2 or when ma-core is not loaded.
    var core = _core();
    var pi = core ? core.predictionInterval({ mu: p.mu, se: p.se, tau2: tau2, k: yi.length }, 0.95) : null;
    return {
      method: "NAIVE_POOL",
      mu: p.mu, sePost: p.se,
      ci_lo: p.mu - Z975 * p.se, ci_hi: p.mu + Z975 * p.se,
      pi_lo: pi ? pi.lo : null, pi_hi: pi ? pi.hi : null,
      tau2: tau2, k_rct: k_rct, k_obs: k_obs,
    };
  }

  // ---- Method 2: POWER PRIOR -------------------------------------------
  //
  // Observational studies enter the likelihood at weight α.
  //   w_eff = (design === "obs" ? α : 1) / (v_i + τ²)
  // α=1 ⇒ naive pool. α=0 ⇒ RCT-only.

  // Moment (generalised Q) τ² with weights w_i = a_i / v_i (DerSimonian & Kacker
  // 2007; metafor rma(method = "GENQ", weights = a / v)):
  //   τ² = max(0, (Q_w − (Σw v − Σw² v / Σw)) / (Σw − Σw² / Σw)).
  // With every a_i = 1 this is exactly DL; a_i → 0 removes study i smoothly.
  function _tau2_weighted(yi, vi, ai) {
    var sw = 0, swy = 0, i;
    var w = new Array(yi.length);
    for (i = 0; i < yi.length; i++) {
      w[i] = ai[i] / vi[i];
      sw += w[i]; swy += w[i] * yi[i];
    }
    if (!(sw > 0)) return 0;
    var mu = swy / sw, Q = 0;
    for (i = 0; i < yi.length; i++) if (w[i] > 0) Q += w[i] * (yi[i] - mu) * (yi[i] - mu);
    // Both traces are sums of positive cross-products. Subtracting the dominant
    // weight (or imposing a cutoff relative to sw) loses valid heterogeneity.
    var denom = 0, expectedQ = 0, before = 0;
    var suffix = new Array(w.length + 1); suffix[w.length] = 0;
    for (i = w.length - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + w[i];
    for (i = 0; i < w.length; i++) {
      var term = w[i] * ((before + suffix[i + 1]) / sw);
      denom += term; expectedQ += term * vi[i]; before += w[i];
    }
    if (w.length < 2) return 0;
    if (!(denom > 0) || !isFinite(denom) || !isFinite(Q) || !isFinite(expectedQ)) {
      return null;
    }
    return Math.max(0, (Q - expectedQ) / denom);
  }

  function fit_powerPrior(rows, alpha) {
    _checkRows(rows);
    if (!isFinite(alpha) || alpha < 0 || alpha > 1) alpha = 0.5;
    // Observational studies are downweighted by α in τ² as well as in the
    // pool, so the fit tends to the RCT-only fit as α → 0 (α=0 drops them)
    // and equals the naive DL pool at α=1.
    var activeRows = alpha === 0 ? rows.filter(function (r) { return r.design === "rct"; }) : rows;
    var yi = activeRows.map(function (r) { return r.yi; });
    var vi = activeRows.map(function (r) { return r.vi; });
    var ai = activeRows.map(function (r) { return r.design === "obs" ? alpha : 1; });
    var tau2 = alpha === 1 || alpha === 0 ? _tau2_DL(yi, vi) : _tau2_weighted(yi, vi, ai);
    var sw = 0, swy = 0;
    for (var i = 0; tau2 !== null && i < activeRows.length; i++) {
      var mult = activeRows[i].design === "obs" ? alpha : 1;
      var w = mult / (vi[i] + tau2);
      sw += w; swy += w * yi[i];
    }
    var Z975 = 1.959963984540054;
    var k_rct = rows.filter(function (r) { return r.design === "rct"; }).length;
    var k_obs = rows.filter(function (r) { return r.design === "obs"; }).length;
    // Guard: sw=0 (empty input, or all-obs with alpha=0) → mu=NaN, se=Infinity.
    if (!(sw > 0)) {
      return {
        method: "POWER_PRIOR",
        mu: null, sePost: null, ci_lo: null, ci_hi: null,
        tau2: tau2, alpha: alpha, k_rct: k_rct, k_obs: k_obs,
        warning: tau2 === null ? "Power-prior heterogeneity could not be calculated at this numerical scale." :
          "no poolable studies (empty input or all weights zero; e.g. all-observational with alpha=0)",
      };
    }
    var mu = swy / sw, se = Math.sqrt(1 / sw);
    var out = {
      method: "POWER_PRIOR",
      mu: mu, sePost: se,
      ci_lo: mu - Z975 * se, ci_hi: mu + Z975 * se,
      tau2: tau2, alpha: alpha, k_rct: k_rct, k_obs: k_obs,
    };
    // The moment τ² is scale-free in the weights, so with fewer than two RCTs
    // the observational studies set τ² at any α > 0 and the fit does not tend
    // to the RCT-only fit as α → 0.
    if (alpha > 0 && alpha < 1 && k_rct < 2 && k_obs > 0) {
      out.warning = "Fewer than two RCTs: τ² comes from the observational studies at any α above 0.";
    }
    return out;
  }

  // ---- Method 3: DESIGN-BIAS RE (Welton 2009) --------------------------
  //
  // Model: y_j = μ + δ_j * I(obs) + ε_j  where
  //   ε_j ~ N(0, v_j + τ²)   (within-design heterogeneity)
  //   δ_j ~ N(δ_obs, σ²_bias)  (between-obs-study bias variability)
  //
  // Estimated by DerSimonian-Laird / method-of-moments throughout.
  // We estimate τ² from RCTs alone (the cleanest signal), σ²_bias by the
  // DerSimonian-Laird moment estimator on the obs studies (within-variance
  // v_j + τ²), and δ_obs as the obs pool at weights 1/(v_j + τ² + σ²_bias)
  // minus the RCT pool, with its standard error (deltaSE).

  function fit_designBias(rows, opts) {
    opts = opts || {};
    _checkRows(rows);
    var rcts = rows.filter(function (r) { return r.design === "rct"; });
    var obs  = rows.filter(function (r) { return r.design === "obs"; });
    if (rcts.length === 0) {
      // Fall back to naive pool (no RCT anchor to estimate bias against).
      return Object.assign(fit_naive(rows), {
        method: "DESIGN_BIAS_RE",
        warning: "No RCTs — bias not estimable; reverted to naive pool.",
      });
    }
    var yiR = rcts.map(function (r) { return r.yi; });
    var viR = rcts.map(function (r) { return r.vi; });
    var tau2 = _tau2_DL(yiR, viR);
    var poolR = _ivPool(yiR, viR, tau2);

    // No observational studies: there is no bias estimate (null, as R gives NA), not a bias of 0.
    var deltaObs = null, biasVar = 0, deltaSE = null;
    if (obs.length > 0) {
      // Observational studies around the RCT pool, each with variance v_j + τ² + σ²_bias.
      // σ²_bias: DerSimonian-Laird moment estimate on the obs studies at within-variance v_j + τ²
      // (metafor rma(y_obs, v_obs + tau2, method = "DL")$tau2). _tau2_DL has no absolute cutoff, so it
      // also works for data in large units (the old "denominator > 1e-12" test returned 0 there).
      var yiO = obs.map(function (r) { return r.yi; });
      var viO = obs.map(function (r) { return r.vi + tau2; });
      biasVar = _tau2_DL(yiO, viO);
      // δ_obs: the obs pool at the fitted variances minus the RCT pool, i.e. the design coefficient of
      // rma(yi, v + tau2 + biasVar * obs, mods = ~ obs, method = "FE"); the two pools are independent,
      // so SE² = 1/Σw_obs + SE(μ)².
      var poolO = _ivPool(yiO, viO, biasVar);
      if (poolO.mu !== null) {
        deltaObs = poolO.mu - poolR.mu;
        deltaSE = Math.sqrt(poolO.se * poolO.se + poolR.se * poolR.se);
      }
    }
    // Pool RCTs at DerSimonian-Laird / method-of-moments weights for the
    // final μ (the bias term doesn't
    // contribute to μ, only inflates the obs effective variance for the
    // shrinkage-weighted display).
    var mu = poolR.mu;
    var sePost = poolR.se;
    var Z975 = 1.959963984540054;
    var stability = _stability(obs, tau2, deltaObs, deltaSE, biasVar, poolR);
    return {
      method: "DESIGN_BIAS_RE",
      stability: stability,
      mu: mu, sePost: sePost,
      ci_lo: mu - Z975 * sePost, ci_hi: mu + Z975 * sePost,
      tau2: tau2, deltaObs: deltaObs, deltaSE: deltaSE, biasVar: biasVar,
      k_rct: rcts.length, k_obs: obs.length,
    };
  }


  // ---- Is the bias estimate trustworthy? ---------------------------------
  //
  // sigma2_bias and delta_obs are estimated from the observational studies alone. With few of them the moment estimate
  // of sigma2_bias rests on k_obs - 1 degrees of freedom (none with one study, where it is fixed at 0 by construction)
  // and one study can move both. The flag is raised when
  //   - k_obs < MIN_OBS (5), or
  //   - leaving out any single observational study moves delta_obs by more than its own standard error (deltaSE), or
  //   - leaving one out takes sigma2_bias between 0 and a positive value.
  // `loo` gives the leave-one-out ranges so the page can show them. No observational studies: nothing to flag.
  var MIN_OBS = 5;
  function _biasFromObs(obs, tau2, poolR) {
    var yiO = obs.map(function (r) { return r.yi; }), viO = obs.map(function (r) { return r.vi + tau2; });
    var bv = _tau2_DL(yiO, viO), pO = _ivPool(yiO, viO, bv);
    return { biasVar: bv, delta: pO.mu === null ? null : pO.mu - poolR.mu };
  }
  function _stability(obs, tau2, deltaObs, deltaSE, biasVar, poolR) {
    var k = obs.length, reasons = [];
    if (k === 0) return { k_obs: 0, unstable: false, level: "none", reasons: [], loo: null, min_obs: MIN_OBS };
    var level = "ok";
    if (k < 2) { level = "not-estimable"; reasons.push("one observational study: the bias variance cannot be estimated (it is set to 0) and the bias is that study alone"); }
    else if (k < MIN_OBS) { level = "unstable"; reasons.push("only " + k + " observational studies: the bias variance rests on " + (k - 1) + " degree" + (k === 2 ? "" : "s") + " of freedom"); }
    var loo = null;
    if (k >= 2) {
      var bvs = [], ds = [];
      for (var j = 0; j < k; j++) {
        var rest = obs.filter(function (_, i) { return i !== j; });
        var f = _biasFromObs(rest, tau2, poolR);
        bvs.push(f.biasVar); if (f.delta !== null) ds.push(f.delta);
      }
      loo = { biasVar: [Math.min.apply(null, bvs), Math.max.apply(null, bvs)],
              deltaObs: ds.length ? [Math.min.apply(null, ds), Math.max.apply(null, ds)] : null };
      if (deltaSE !== null && ds.some(function (d) { return Math.abs(d - deltaObs) > deltaSE; })) {
        if (level === "ok") level = "unstable";
        reasons.push("leaving out one observational study moves the bias by more than its standard error");
      }
      var zeroSet = bvs.concat([biasVar]);
      if (Math.min.apply(null, zeroSet) === 0 && Math.max.apply(null, zeroSet) > 0) {
        if (level === "ok") level = "unstable";
        reasons.push("leaving out one observational study switches the bias variance between 0 and a positive value");
      }
    }
    return { k_obs: k, unstable: level !== "ok", level: level, reasons: reasons, loo: loo, min_obs: MIN_OBS };
  }

  // ---- Method 3b: design bias with an informative prior on the bias -------
  //
  // With the bias estimated from the observational studies themselves, they cannot add information about mu (the
  // design-bias fit above returns the RCT pool). An informative prior on the bias breaks that circle:
  //   delta_obs ~ N(m, s^2)  (an outside value: meta-epidemiological, elicited, or a sensitivity value),
  //   y_j = mu + delta_obs + b_j + e_j,  b_j ~ N(0, sigma2_bias), e_j ~ N(0, v_j + tau2) for each observational study j
  // gives, with a flat prior on mu, the generalised-least-squares estimate that combines the RCT pool (mu_R, se_R) and the
  // bias-corrected observational pool (mu_O - m, se_O^2 + s^2):
  //   mu = (mu_R / se_R^2 + (mu_O - m) / (se_O^2 + s^2)) / (1 / se_R^2 + 1 / (se_O^2 + s^2)).
  // tau2 is the DL estimate on the RCTs; sigma2_bias is prior.sigma2 when given, else the DL moment estimate on the
  // observational studies (0 with one study). s -> infinity returns the RCT pool, s = 0 treats m as the known bias.
  function fit_designBiasPrior(rows, prior) {
    _checkRows(rows);
    var Z975 = 1.959963984540054;
    if (!prior || !isFinite(prior.mean) || !(prior.sd >= 0) || !isFinite(prior.sd)) {
      return { method: "DESIGN_BIAS_PRIOR", mu: null, sePost: null, ci_lo: null, ci_hi: null, warning: "the bias prior needs a mean and an SD >= 0" };
    }
    if (prior.sigma2 != null && !(prior.sigma2 >= 0 && isFinite(prior.sigma2))) {
      return { method: "DESIGN_BIAS_PRIOR", mu: null, sePost: null, ci_lo: null, ci_hi: null, warning: "the bias variance must be a number >= 0" };
    }
    var rcts = rows.filter(function (r) { return r.design === "rct"; });
    var obs = rows.filter(function (r) { return r.design === "obs"; });
    if (rcts.length === 0) return { method: "DESIGN_BIAS_PRIOR", mu: null, sePost: null, ci_lo: null, ci_hi: null, warning: "No RCTs: the bias has nothing to be measured against." };
    var yiR = rcts.map(function (r) { return r.yi; }), viR = rcts.map(function (r) { return r.vi; });
    var tau2 = _tau2_DL(yiR, viR), pR = _ivPool(yiR, viR, tau2);
    var base = { method: "DESIGN_BIAS_PRIOR", prior: { mean: prior.mean, sd: prior.sd, sigma2: prior.sigma2 == null ? null : prior.sigma2 }, tau2: tau2, k_rct: rcts.length, k_obs: obs.length };
    if (!obs.length) {
      var z0 = Object.assign(base, { mu: pR.mu, sePost: pR.se, ci_lo: pR.mu - Z975 * pR.se, ci_hi: pR.mu + Z975 * pR.se, obs_share: 0, biasVar: null });
      z0.warning = "No observational studies: the prior has nothing to act on; the RCT pool is returned.";
      return z0;
    }
    var yiO = obs.map(function (r) { return r.yi; }), viO = obs.map(function (r) { return r.vi + tau2; });
    var bv = prior.sigma2 != null ? prior.sigma2 : _tau2_DL(yiO, viO);
    var pO = _ivPool(yiO, viO, bv);
    var wR = 1 / (pR.se * pR.se), vO = pO.se * pO.se + prior.sd * prior.sd;
    var wO = vO > 0 ? 1 / vO : Infinity, muO = pO.mu - prior.mean;
    var mu, se, share;
    if (!isFinite(wO)) { mu = muO; se = 0; share = 1; }
    else { var sw = wR + wO; mu = (wR * pR.mu + wO * muO) / sw; se = Math.sqrt(1 / sw); share = wO / sw; }
    return Object.assign(base, { mu: mu, sePost: se, ci_lo: mu - Z975 * se, ci_hi: mu + Z975 * se, biasVar: bv, obs_share: share, mu_rct: pR.mu, se_rct: pR.se, mu_obs_corrected: muO, se_obs_corrected: Math.sqrt(vO) });
  }

  // ---- Combined report -------------------------------------------------

  function fitAll(rows, opts) {
    opts = opts || {};
    var alpha = isFinite(opts.alpha) ? opts.alpha : 0.5;
    var out = {
      naive: fit_naive(rows),
      powerPrior: fit_powerPrior(rows, alpha),
      designBias: fit_designBias(rows, opts),
    };
    if (opts.biasPrior) out.designBiasPrior = fit_designBiasPrior(rows, opts.biasPrior);
    return out;
  }

  var api = {
    fit_naive: fit_naive,
    fit_powerPrior: fit_powerPrior,
    fit_designBias: fit_designBias,
    fit_designBiasPrior: fit_designBiasPrior,
    MIN_OBS: MIN_OBS,
    fitAll: fitAll,
    _tau2_DL: _tau2_DL,
    _ivPool: _ivPool,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCrossDesign = api;
})(typeof window !== "undefined" ? window : globalThis);
