/* shared/cross-network-synthesis.js — combine RCT NMA + IPD + observational
 * data under a unified bias-corrected model.
 *
 * Three evidence streams enter:
 *
 *   1. RCT NMA          — anchor; design-bias = 0, no σ²_bias
 *   2. IPD trial-level  — same trials as RCT but per-arm or per-patient
 *                          summaries (smaller v_i); design-bias δ_IPD
 *                          (often 0; the IPD is the same evidence at
 *                          finer granularity), σ²_IPD captures the
 *                          patient-level heterogeneity not in the
 *                          aggregate
 *   3. Observational    — design-bias δ_obs (typically negative for
 *                          treatment effects: obs studies overestimate
 *                          benefit), σ²_bias captures heterogeneity in
 *                          how each obs study deviates from RCT truth
 *
 * Model per contrast c:
 *   y_c = μ_c + δ_design(c) + ε_c
 *   ε_c ~ N(0, v_c + τ²)
 *   δ_RCT = 0  (identifiability anchor)
 *   δ_IPD, δ_obs ~ estimable via method of moments on residuals
 *
 * Returns per-contrast μ̂_c (the RCT-anchored truth), the bias offsets,
 * and a bias-adjusted Wald CI (ci_lo/ci_hi) that propagates both the
 * δ-offset estimation uncertainty and the between-study bias variance.
 *
 * Extends the older cross-design.js to the NETWORK case — same logic
 * but per-contrast rather than per-treatment-vs-control.
 *
 * Reference: Welton, Cooper, Ades, Lu, Sutton 2009 (Stat Med); Sutton,
 * Higgins 2008 (Stat Med 27:625-650) on incorporating expert opinion +
 * non-RCT evidence; Efthimiou et al. "GetReal in network meta-analysis:
 * a review of the methodology", Res Synth Methods 2016;7:236-263; Efthimiou et al.
 * "Combining randomized and non-randomized evidence in NMA", Stat Med 2017;36:1210-1226.
 */
(function (global) {
  "use strict";

  // ---- Per-contrast DL τ² + IV pool helpers (independent contrasts) ----

  // shared/ma-core.js (prediction interval): the page loads it first; in node it is required.
  function _core() {
    if (global.AlmMaCore) return global.AlmMaCore;
    if (typeof require === "function") { try { return require("./ma-core.js"); } catch (e) { return null; } }
    return null;
  }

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
    // sw - sum(w^2)/sw = sum_i w_i * (sum of the other weights) / sw: positive terms, no cancellation and no
    // absolute cutoff (denom <= 1e-12 set tau2 = 0 whenever the variances were large, e.g. vi = 1e14; round 2).
    var denom = 0, before = 0;
    var suffix = new Array(k + 1); suffix[k] = 0;
    for (var s2 = k - 1; s2 >= 0; s2--) suffix[s2] = suffix[s2 + 1] + w[s2];
    for (var n = 0; n < k; n++) { denom += w[n] * ((before + suffix[n + 1]) / sw); before += w[n]; }
    if (!(denom > 0)) return 0;
    return Math.max(0, (Q - (k - 1)) / denom);
  }

  // ---- Main fit ---------------------------------------------------------
  //
  // Input rows: each contributes one effect estimate to one CONTRAST:
  //   { contrast: "A_vs_B", yi, vi, design: "rct" | "ipd" | "obs" }
  //
  // Returns:
  //   { contrasts: {
  //       "A_vs_B": {
  //         mu_anchor,                    — μ̂ from RCT only
  //         mu_synthesis,                 — bias-corrected combined μ̂
  //         se_synthesis, ci_lo, ci_hi,
  //         delta_ipd, delta_obs,         — design-bias offsets
  //         sigma2_ipd, sigma2_obs,       — between-study bias variance
  //         k_rct, k_ipd, k_obs,
  //         tau2_rct,                     — heterogeneity in the RCT anchor
  //       },
  //       …
  //     },
  //     warnings: [...]
  //   }

  function fit(rows, opts) {
    opts = opts || {};
    if (!Array.isArray(rows) || !rows.length) throw new Error("no rows");
    var Z975 = 1.959963984540054;

    // Group rows by contrast.
    var byContrast = Object.create(null);
    var contrastOrder = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      // typeof: the global isFinite() coerces, so a null/""/true effect was pooled as 0 or 1.
      if (!r.contrast || typeof r.yi !== "number" || !isFinite(r.yi) || typeof r.vi !== "number" || !isFinite(r.vi) || r.vi <= 0) continue;
      var design = (r.design || "rct").toLowerCase();
      if (design !== "rct" && design !== "ipd" && design !== "obs") continue;
      if (!byContrast[r.contrast]) {
        byContrast[r.contrast] = { rct: [], ipd: [], obs: [] };
        contrastOrder.push(r.contrast);
      }
      byContrast[r.contrast][design].push({ yi: r.yi, vi: r.vi });
    }

    var results = Object.create(null);
    var warnings = [];
    // Contrast labels are compared as written, so one comparison under two labels is pooled as two. Nothing can be
    // merged safely (a reversed label needs the sign of its rows reversed, which only the user can confirm), so the
    // pairs are named: labels that differ only in capitals, spaces or underscores, and labels that are each other's
    // reverse ("A_vs_B" and "B_vs_A"; also "A vs B", "A versus B", "A v B").
    (function () {
      function norm(x) { return String(x).toLowerCase().replace(/[\s_]+/g, " ").trim(); }
      function sides(x) { var m = /^(.+?)\s+(?:vs\.?|versus|v\.?)\s+(.+)$/.exec(norm(x)); return m ? [m[1].trim(), m[2].trim()] : null; }
      for (var a = 0; a < contrastOrder.length; a++) for (var b = a + 1; b < contrastOrder.length; b++) {
        var x = contrastOrder[a], y = contrastOrder[b], sx = sides(x), sy = sides(y);
        if (norm(x) === norm(y))
          warnings.push("\u201c" + x + "\u201d and \u201c" + y + "\u201d differ only in capitals, spaces or underscores and were pooled as two separate contrasts. If they are one comparison, write the label the same way on every row.");
        else if (sx && sy && sx[0] === sy[1] && sx[1] === sy[0])
          warnings.push("\u201c" + x + "\u201d and \u201c" + y + "\u201d look like one comparison written in both directions and were pooled as two separate contrasts. If they are one comparison, use one label and reverse the sign of the effects on the rows that were the other way round.");
      }
    })();
    for (var c = 0; c < contrastOrder.length; c++) {
      var cname = contrastOrder[c];
      var streams = byContrast[cname];
      var rcts = streams.rct, ipds = streams.ipd, obs = streams.obs;

      // (a) RCT anchor: REML / DL pool of just the RCTs.
      var tau2Rct = _tau2_DL(rcts);
      var anchor;
      if (rcts.length >= 1) {
        anchor = _ivPool(rcts, tau2Rct);
      } else {
        anchor = { mu: NaN, se: NaN, k: 0 };
        warnings.push(cname + ": no RCT anchor — synthesis falls back to naive pool (DerSimonian-Laird random effects, not bias-corrected)");
      }

      // (b) IPD bias offset (typically ~0 if IPD is the same trials, but
      //     can be non-zero if IPD includes additional subgroup detail).
      var deltaIpd = 0, sigma2Ipd = 0;
      if (ipds.length >= 1 && isFinite(anchor.mu)) {
        var resI = ipds.map(function (r) { return r.yi - anchor.mu; });
        var swI = 0, swyI = 0, sw2I = 0;
        for (var k = 0; k < ipds.length; k++) {
          var wI = 1 / (ipds[k].vi + tau2Rct);
          swI += wI; swyI += wI * resI[k]; sw2I += wI * wI;
        }
        deltaIpd = swyI / swI;
        if (ipds.length >= 2) {
          var Qi = 0;
          for (var kk = 0; kk < ipds.length; kk++) {
            var wii = 1 / (ipds[kk].vi + tau2Rct);
            Qi += wii * (resI[kk] - deltaIpd) * (resI[kk] - deltaIpd);
          }
          // No absolute cutoff on the denominator: with large variances (effects of order 1e8, so weights of order
          // 1e-16) "denom > 1e-12" set the bias variance to 0 whatever the data said. The same fix _tau2_DL has.
          var denomI = /* dl-scale:d8a42e8b59 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(ipds.map(function (r) { return 1 / (r.vi + tau2Rct); }), swI);
          sigma2Ipd = denomI > 0 ? Math.max(0, (Qi - (ipds.length - 1)) / denomI) : 0;
        }
      }

      // (c) Observational bias offset.
      var deltaObs = 0, sigma2Obs = 0;
      if (obs.length >= 1 && isFinite(anchor.mu)) {
        var resO = obs.map(function (r) { return r.yi - anchor.mu; });
        var swO = 0, swyO = 0, sw2O = 0;
        for (var m = 0; m < obs.length; m++) {
          var wO = 1 / (obs[m].vi + tau2Rct);
          swO += wO; swyO += wO * resO[m]; sw2O += wO * wO;
        }
        deltaObs = swyO / swO;
        if (obs.length >= 2) {
          var Qo = 0;
          for (var mm = 0; mm < obs.length; mm++) {
            var wmm = 1 / (obs[mm].vi + tau2Rct);
            Qo += wmm * (resO[mm] - deltaObs) * (resO[mm] - deltaObs);
          }
          var denomO = /* dl-scale:b97be3701c */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(obs.map(function (r) { return 1 / (r.vi + tau2Rct); }), swO);
          sigma2Obs = denomO > 0 ? Math.max(0, (Qo - (obs.length - 1)) / denomO) : 0;
        }
      }

      // (d) Bias-corrected synthesis: each stream contributes via its
      //     inverse-variance weight ADJUSTED for the design-bias variance.
      //     Effective variance for an obs-stream observation:
      //       v_eff_obs = v_i + tau2_rct + sigma2_obs
      //     Effective y after bias removal: y_i - δ_obs
      //     Similarly for IPD.
      var allYi = [], allVi = [];
      var wIpdTotal = 0, wObsTotal = 0;
      for (var rr = 0; rr < rcts.length; rr++) {
        allYi.push(rcts[rr].yi); allVi.push(rcts[rr].vi + tau2Rct);
      }
      // A single-study obs/ipd stream is just-identified: its residual is
      // fully absorbed into δ, so it would collapse onto the anchor and then
      // be re-pooled as spurious independent evidence — narrowing the CI
      // below the anchor. Give any k==1 obs/ipd stream ZERO weight in the μ
      // pool (mirrors cross-design.js excluding single-study non-RCT data).
      if (ipds.length >= 2) {
        for (var rr2 = 0; rr2 < ipds.length; rr2++) {
          var vEffI = ipds[rr2].vi + tau2Rct + sigma2Ipd;
          allYi.push(ipds[rr2].yi - deltaIpd); allVi.push(vEffI);
          wIpdTotal += 1 / vEffI;
        }
      }
      if (obs.length >= 2) {
        for (var rr3 = 0; rr3 < obs.length; rr3++) {
          var vEffO = obs[rr3].vi + tau2Rct + sigma2Obs;
          allYi.push(obs[rr3].yi - deltaObs); allVi.push(vEffO);
          wObsTotal += 1 / vEffO;
        }
      }
      var swA = 0, swyA = 0;
      for (var ii = 0; ii < allYi.length; ii++) {
        var wA = 1 / allVi[ii];
        swA += wA; swyA += wA * allYi[ii];
      }
      var muSyn, seSyn;
      if (allYi.length === 0) {
        muSyn = NaN; seSyn = NaN;
      } else {
        muSyn = swyA / swA;
        // Exact variance of μ_syn as a linear combination of the observed y.
        // δ̂_s = Σ u_j y_j / Σ u_j − μ̂_RCT (u_j = 1/(v_j+τ²)) re-uses the RCT
        // data, so the adjusted values y_j − δ̂_s are correlated with the RCTs
        // and with each other; pooling them as independent (even with a
        // separate 1/w var(δ) term) understated the SE below the anchor's
        // (lane audit6: default A_vs_B 0.071 vs anchor 0.083; R design-offset
        // meta-regression 0.0829). With b_j = 1/(v_j+τ²+σ²_s), B_s = Σ b_j:
        //   coef(RCT i) = w_i (1 + Σ_s B_s / W_R) / swA
        //   coef(s, j)  = (b_j − B_s u_j / U_s) / swA
        //   Var = Σ coef² · Var(y),  Var(y) = v+τ² (RCT), v+τ²+σ²_s (stream s).
        // σ²_s = 0 gives exactly the anchor's 1/W_R (the stream adds nothing).
        var WR = 0;
        for (var q = 0; q < rcts.length; q++) WR += 1 / (rcts[q].vi + tau2Rct);
        var streamsIn = [];
        if (ipds.length >= 2) streamsIn.push({ rows: ipds, s2: sigma2Ipd });
        if (obs.length >= 2) streamsIn.push({ rows: obs, s2: sigma2Obs });
        var sumB = 0;
        streamsIn.forEach(function (st) {
          st.U = 0; st.B = 0;
          st.rows.forEach(function (r) { st.U += 1 / (r.vi + tau2Rct); st.B += 1 / (r.vi + tau2Rct + st.s2); });
          sumB += st.B;
        });
        var varSyn = 0;
        for (var q2 = 0; q2 < rcts.length; q2++) {
          var vr = rcts[q2].vi + tau2Rct;
          var ar = (1 / vr) * (1 + sumB / WR) / swA;
          varSyn += ar * ar * vr;
        }
        streamsIn.forEach(function (st) {
          st.rows.forEach(function (r) {
            var vs = r.vi + tau2Rct + st.s2;
            var as = (1 / vs - st.B * (1 / (r.vi + tau2Rct)) / st.U) / swA;
            varSyn += as * as * vs;
          });
        });
        seSyn = Math.sqrt(varSyn);
      }
      // No RCT: no bias offset is estimable, so this is the plain random-effects pool of the rows as given (see the
      // warning). The variance formula above is for a pool that includes an anchor and would give 0 here.
      if (!rcts.length) {
        var naiveRows = ipds.concat(obs), naive = _ivPool(naiveRows, _tau2_DL(naiveRows));
        muSyn = naive.mu; seSyn = naive.se;
        deltaIpd = deltaObs = NaN;   // not estimated, not zero
      }

      // (e) OPTIONAL external bias prior (opts.biasPrior = { obs: {mean, sd}, ipd: {mean, sd} }). Without it the offset
      //     delta of a stream is estimated from the stream's own residuals about the RCT anchor, so the offset-corrected
      //     rows sit on the anchor and the stream changes only the uncertainty. With it, a stream's bias is taken from
      //     outside the data (a meta-epidemiological estimate, an expert elicitation, a sensitivity value):
      //       y_j = mu + b_s + u_j + e_j,   b_s ~ N(mean_s, sd_s^2) shared by every row of stream s,
      //       u_j ~ N(0, sigma2_s) (between-study bias variance, estimated as above), e_j ~ N(0, v_j + tau2).
      //     The generalised least squares estimate has a closed form (Sherman-Morrison on each stream's block):
      //       B_s = sum 1/D_j, D_j = v_j + tau2 + sigma2_s, S_s = sum (y_j - mean_s)/D_j,
      //       W = W_RCT + sum B_s/(1 + sd_s^2 B_s),  mu = (W_RCT mu_RCT + sum S_s/(1 + sd_s^2 B_s)) / W,  SE = 1/sqrt(W).
      //     sd_s = 0 takes the bias as known; sd_s -> infinity gives the stream no weight (the anchor).
      var priorUsed = null, bp = opts.biasPrior;
      if (bp && rcts.length >= 1) {
        var okP = function (p) { return p && isFinite(p.mean) && isFinite(p.sd) && p.sd >= 0; };
        var specs = [["ipd", ipds, sigma2Ipd], ["obs", obs, sigma2Obs]], WRp = 0, numR = 0;
        for (var qr = 0; qr < rcts.length; qr++) { var wq = 1 / (rcts[qr].vi + tau2Rct); WRp += wq; numR += wq * rcts[qr].yi; }
        var Wt = WRp, numT = numR, used = [], left = [];
        specs.forEach(function (sp) {
          var nm = sp[0], rr = sp[1], s2 = sp[2], pr = bp[nm];
          if (!rr.length) return;
          if (!okP(pr)) { left.push(nm); return; }
          var B = 0, Sy = 0;
          rr.forEach(function (r) { var D = r.vi + tau2Rct + s2; B += 1 / D; Sy += (r.yi - pr.mean) / D; });
          var f = 1 + pr.sd * pr.sd * B;
          Wt += B / f; numT += Sy / f; used.push(nm);
        });
        if (used.length) {
          muSyn = numT / Wt; seSyn = Math.sqrt(1 / Wt); priorUsed = used;
          left.forEach(function (nm) { warnings.push(cname + ": " + nm + " rows are not used: a bias prior was given for " + used.join(" and ") + " only; give a bias mean and SD for " + nm + " too, or clear the prior"); });
        }
      }

      // 95% prediction interval of the RCT anchor (a univariate DL random-effects pool): mu +/- t_{k-1}
      // sqrt(tau2 + SE^2) (Cochrane Handbook v6.5); null for k_rct < 2 or without shared/ma-core.js.
      var core = _core();
      var piA = core && isFinite(anchor.mu) ? core.predictionInterval({ mu: anchor.mu, se: anchor.se, tau2: tau2Rct, k: rcts.length }, 0.95) : null;
      results[cname] = {
        mu_anchor: anchor.mu, se_anchor: anchor.se, k_rct: rcts.length,
        pi_lo: piA ? piA.lo : null, pi_hi: piA ? piA.hi : null,
        mu_synthesis: muSyn, se_synthesis: seSyn,
        ci_lo: muSyn - Z975 * seSyn, ci_hi: muSyn + Z975 * seSyn,
        delta_ipd: deltaIpd, sigma2_ipd: sigma2Ipd, k_ipd: ipds.length,
        delta_obs: deltaObs, sigma2_obs: sigma2Obs, k_obs: obs.length,
        tau2_rct: tau2Rct,
        bias_prior_streams: priorUsed,
        bias_prior: priorUsed ? { obs: (opts.biasPrior.obs || null), ipd: (opts.biasPrior.ipd || null) } : null,
      };
    }

    return {
      ok: true,
      contrasts: results,
      warnings: warnings,
      n_contrasts: contrastOrder.length,
      n_rows: rows.length,
    };
  }

  var api = {
    fit: fit,
    _ivPool: _ivPool,
    _tau2_DL: _tau2_DL,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCrossNetwork = api;
})(typeof window !== "undefined" ? window : globalThis);
