/* correlation-ma/hs-core.js — Hunter–Schmidt (psychometric) meta-analysis of correlations.
 *
 * Bare-bones and individual-correction (measurement error in x and y) meta-analysis, written to
 * reproduce psychmeta::ma_r(ma_method = "ic", correct_rr_x = FALSE, correct_rr_y = FALSE) with its
 * defaults: small-sample bias correction of r (correct_bias = TRUE), sample-size weights
 * (wt_type = "sample_size"), sampling-error variance from the mean r (error_type = "mean"),
 * unbiased weighted variances (var_unbiased = TRUE), t-based 95% confidence and 80% credibility
 * intervals on k − 1 df (conf_method = cred_method = "t").
 *
 *   r_i'    = r_i / ((2n_i − 2)/(2n_i − 1))                      bias-corrected r
 *   r̄       = Σ n_i r_i' / Σ n_i
 *   v_e,i   = (1 − r̄²)² / (n_i − 1),  var_e = Σ n_i v_e,i / Σ n_i
 *   var_r   = [Σ n_i (r_i' − r̄)² / Σ n_i] · k/(k − 1),  var_res = var_r − var_e
 *   A_i     = √(r_xx,i · r_yy,i),  ρ_i = r_i'/A_i,  w_i = n_i A_i²,  v_e,i(ρ) = v_e,i / A_i²
 *   ρ̄, var_r_c, var_e_c, var_ρ = var_r_c − var_e_c as above with weights w_i
 *   CI  = mean ± t(0.975, k − 1) · SD/√k;   CR = mean ± t(0.90, k − 1) · SD_res (or SD_ρ; 0 if var < 0)
 *
 * Browser: window.AlmCorrHS. Node: module.exports.
 */
(function (global) {
  "use strict";

  function qt(p, df) {
    var c = global.AlmMaCore;
    if (!c && typeof require === "function") c = require("../shared/ma-core.js");
    return c._qt(p, df);
  }
  function wmean(x, w) { var s = 0, sw = 0; for (var i = 0; i < x.length; i++) { s += x[i] * w[i]; sw += w[i]; } return s / sw; }
  function wvar(x, w) {
    var m = wmean(x, w), s = 0, sw = 0, k = x.length;
    for (var i = 0; i < k; i++) { s += (x[i] - m) * (x[i] - m) * w[i]; sw += w[i]; }
    return k === 1 ? 0 : (s / sw) * k / (k - 1);
  }
  function sdOrZero(v) { return v > 0 ? Math.sqrt(v) : 0; }

  // Parse the reliabilities box: one line per study, "label, rxx, ryy" (label as in the data box).
  // Returns { map: {label: {rxx, ryy}}, rejected: [{line, text, reason}] }.
  function parseReliabilities(text) {
    var map = Object.create(null), rejected = [], seen = Object.create(null);
    String(text || "").split(/\r?\n/).forEach(function (line, i) {
      var t = line.trim(); if (!t || t.charAt(0) === "#") return;
      var p = t.split(/\s*,\s*/);
      if (p.length < 3) { rejected.push({ line: i + 1, text: t, reason: "needs label, rxx, ryy" }); return; }
      var label = p.slice(0, p.length - 2).join(", "), a = p[p.length - 2], b = p[p.length - 1];
      var rxx = a.trim() ? Number(a) : NaN, ryy = b.trim() ? Number(b) : NaN;
      if (!(rxx > 0 && rxx <= 1) || !(ryy > 0 && ryy <= 1)) { rejected.push({ line: i + 1, text: t, reason: "reliabilities must be numbers above 0 and at most 1 (use 1 for a measure not corrected)" }); return; }
      if (Object.prototype.hasOwnProperty.call(seen, label)) { rejected.push({ line: i + 1, text: t, reason: "label already given on line " + seen[label] }); return; }
      seen[label] = i + 1; map[label] = { rxx: rxx, ryy: ryy };
    });
    return { map: map, rejected: rejected };
  }

  // studies: [{label, r, n, rxx?, ryy?}]. Without rxx/ryy on every study only bare-bones is returned.
  function analyse(studies, opts) {
    opts = opts || {};
    if (!Array.isArray(studies) || studies.length < 2) return { refused: true, reason: "Enter at least 2 studies (label, r, n)." };
    var k = studies.length, r = [], n = [];
    for (var i = 0; i < k; i++) {
      var s = studies[i];
      if (!(isFinite(s.r) && s.r > -1 && s.r < 1 && isFinite(s.n) && s.n > 3)) return { refused: true, reason: "Study " + s.label + " has an r or n outside the accepted range." };
      r.push(s.r / ((2 * s.n - 2) / (2 * s.n - 1))); n.push(s.n);
    }
    var df = k - 1, tci = qt(0.975, df), tcr = qt(0.9, df);
    var mean_r = wmean(r, n);
    var ve = n.map(function (ni) { return Math.pow(1 - mean_r * mean_r, 2) / (ni - 1); });
    var var_r = wvar(r, n), var_e = wmean(ve, n), var_res = var_r - var_e;
    var sd_r = Math.sqrt(var_r), se_r = sd_r / Math.sqrt(k), sd_res = sdOrZero(var_res);
    var bb = {
      k: k, N: n.reduce(function (a, b) { return a + b; }, 0), mean_r: mean_r, var_r: var_r, var_e: var_e, var_res: var_res,
      sd_r: sd_r, se_r: se_r, sd_e: Math.sqrt(var_e), sd_res: sd_res,
      ci_lo: mean_r - tci * se_r, ci_hi: mean_r + tci * se_r, cr_lo: mean_r - tcr * sd_res, cr_hi: mean_r + tcr * sd_res,
      pct_var_e: var_r > 0 ? 100 * var_e / var_r : null,
    };
    var out = { refused: false, k: k, barebones: bb, corrected: null, missing: [] };
    var missing = studies.filter(function (s) { return !(s.rxx > 0 && s.rxx <= 1 && s.ryy > 0 && s.ryy <= 1); }).map(function (s) { return s.label; });
    out.missing = missing;
    if (missing.length) return out;
    var A = studies.map(function (s) { return Math.sqrt(s.rxx * s.ryy); });
    var rho = r.map(function (ri, j) { return ri / A[j]; });
    // As in psychmeta, an individually corrected r beyond ±1 is kept (sampling error can push it there);
    // it is counted so the page can ask the user to check those reliabilities.
    var beyond = rho.filter(function (x) { return !(x > -1 && x < 1); }).length;
    var w = n.map(function (ni, j) { return ni * A[j] * A[j]; });
    var vc = ve.map(function (v, j) { return v / (A[j] * A[j]); });
    var mean_rho = wmean(rho, w), var_r_c = wvar(rho, w), var_e_c = wmean(vc, w), var_rho = var_r_c - var_e_c;
    var sd_r_c = Math.sqrt(var_r_c), se_r_c = sd_r_c / Math.sqrt(k), sd_rho = sdOrZero(var_rho);
    out.corrected = {
      refused: false, n_beyond_1: beyond, mean_rho: mean_rho, var_r_c: var_r_c, var_e_c: var_e_c, var_rho: var_rho,
      sd_r_c: sd_r_c, se_r_c: se_r_c, sd_e_c: Math.sqrt(var_e_c), sd_rho: sd_rho,
      ci_lo: mean_rho - tci * se_r_c, ci_hi: mean_rho + tci * se_r_c, cr_lo: mean_rho - tcr * sd_rho, cr_hi: mean_rho + tcr * sd_rho,
      pct_var_e: var_r_c > 0 ? 100 * var_e_c / var_r_c : null,
      studies: studies.map(function (s, j) { return { label: s.label, r: s.r, n: s.n, rxx: s.rxx, ryy: s.ryy, A: A[j], rho: rho[j], weight: w[j] }; }),
    };
    return out;
  }

  function rStr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"'; }
  function rNum(x) { return String(+x); }
  // A runnable psychmeta script reproducing the analysis.
  function rScript(studies) {
    var corr = studies.every(function (s) { return s.rxx > 0 && s.ryy > 0; });
    var cols = [
      "  label = c(" + studies.map(function (s) { return rStr(s.label); }).join(", ") + ")",
      "  r = c(" + studies.map(function (s) { return rNum(s.r); }).join(", ") + ")",
      "  n = c(" + studies.map(function (s) { return rNum(s.n); }).join(", ") + ")",
    ];
    if (corr) {
      cols.push("  rxx = c(" + studies.map(function (s) { return rNum(s.rxx); }).join(", ") + ")");
      cols.push("  ryy = c(" + studies.map(function (s) { return rNum(s.ryy); }).join(", ") + ")");
    }
    cols.push("  stringsAsFactors = FALSE)");
    var L = [
      "# Hunter-Schmidt meta-analysis exported from Ahmadmeta correlation-ma.",
      "# Requires psychmeta: install.packages(\"psychmeta\")",
      "suppressPackageStartupMessages(library(psychmeta))",
      "dat <- data.frame(",
      cols.join(",\n"),
    ];
    if (corr) {
      L.push("ma <- ma_r(rxyi = r, n = n, rxx = rxx, ryy = ryy, data = dat, ma_method = \"ic\",");
      L.push("  correct_rr_x = FALSE, correct_rr_y = FALSE)");
      L.push("print(ma$meta_tables[[1]]$barebones)");
      L.push("print(ma$meta_tables[[1]]$individual_correction$true_score)");
    } else {
      L.push("ma <- ma_r(rxyi = r, n = n, data = dat, ma_method = \"bb\")");
      L.push("print(ma$meta_tables[[1]]$barebones)");
    }
    return L.join("\n") + "\n";
  }

  var api = { analyse: analyse, parseReliabilities: parseReliabilities, rScript: rScript };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCorrHS = api;
})(typeof window !== "undefined" ? window : globalThis);
