/* correlation-ma/dep-core.js — correlations nested in studies with independent sampling errors.
 * Correlations from the same participants are not supported: sampling covariances are not modelled. Fits the three-level model of metafor
 *     rma.mv(yi, vi, random = ~ 1 | study/es, method = "REML")          (yi = Fisher z, vi = 1/(n−3))
 * with shared/multilevel-reml.js (AlmMultilevelREML: GLS mean, REML variance components), and adds what
 * rma.mv and predict() report: Wald z or t(k−1) test and CI, prediction interval, QE, and the multilevel
 * I² split (Cheung 2014; between-study and within-study shares of the total variance, using the typical
 * sampling variance (k−1)/tr(P)). Results go back to r with tanh.
 *
 * parseStudyIds(text)     "label, study" lines -> { map, rejected }
 * fitYV(rows, {test})     rows [{y, v, cluster}] on any scale; test "z" (default) or "t"
 * analyse(studies, opts)  studies [{label, r, n, study}]; also returns the ordinary random-effects result
 *                         that treats every correlation as independent (REML), for comparison
 * rScript(studies, res)   the same analysis as an R script (metafor)
 * Browser: window.AlmCorrDep. Node: module.exports.
 */
(function (global) {
  "use strict";
  function ML() { return global.AlmMultilevelREML || (typeof require === "function" ? require("../shared/multilevel-reml.js") : null); }
  function MC() { return global.AlmMaCore || (typeof require === "function" ? require("../shared/ma-core.js") : null); }
  function TL() { return global.AlmTail || (typeof require === "function" ? require("../shared/upper-tail.js") : null); }
  var Z975 = 1.959963984540054;

  function parseStudyIds(text) {
    var map = Object.create(null), rejected = [], seen = Object.create(null);
    String(text || "").split(/\r?\n/).forEach(function (line, i) {
      var t = line.trim(); if (!t || t.charAt(0) === "#") return;
      var cut = t.lastIndexOf(",");
      if (cut < 0) { rejected.push({ line: i + 1, text: t, reason: "needs label, study" }); return; }
      var label = t.slice(0, cut).trim(), study = t.slice(cut + 1).trim();
      if (!label) { rejected.push({ line: i + 1, text: t, reason: "missing label" }); return; }
      if (!study) { rejected.push({ line: i + 1, text: t, reason: "missing study" }); return; }
      if (Object.prototype.hasOwnProperty.call(seen, label)) { rejected.push({ line: i + 1, text: t, reason: "label already given on line " + seen[label] }); return; }
      seen[label] = i + 1; map[label] = study;
    });
    return { map: map, rejected: rejected };
  }

  function fitYV(rows, opts) {
    var test = opts && opts.test === "t" ? "t" : "z", k = rows.length;
    var f = ML().fit(rows), T = TL(), df = k - 1;
    var sb = f.sigma2Between, sw = f.sigma2Within, stat = f.mu / f.se;
    var crit = test === "t" ? MC()._qt(0.975, df) : Z975;
    var p = test === "t" ? 2 * T.ptUpper(Math.abs(stat), df) : 2 * T.pnormUpper(Math.abs(stat));
    var sp = Math.sqrt(f.se * f.se + sb + sw);
    var swt = 0, cross = 0, swy = 0;
    rows.forEach(function (r) { var w = 1 / r.v; cross += w * swt; swt += w; swy += w * r.y; });
    var muFE = swy / swt, QE = 0;
    rows.forEach(function (r) { QE += (r.y - muFE) * (r.y - muFE) / r.v; });
    var typical = df / (2 * (cross / swt)), tot = sb + sw + typical;
    return {
      test: test, k: k, clusters: f.nClusters, mu: f.mu, se: f.se, stat: stat, p: p, df: test === "t" ? df : null,
      ci_lb: f.mu - crit * f.se, ci_ub: f.mu + crit * f.se, pi_lb: f.mu - crit * sp, pi_ub: f.mu + crit * sp,
      sigma2: [sb, sw], logLik: f.logLik, QE: QE, QEdf: df, QEp: T.pchisqUpper(QE, df),
      I2: [100 * sb / tot, 100 * sw / tot], typical_v: typical
    };
  }

  function analyse(studies, opts) {
    var test = opts && opts.test === "t" ? "t" : "z";
    var ids = Object.create(null), nC = 0;
    studies.forEach(function (s) { if (!Object.prototype.hasOwnProperty.call(ids, s.study)) { ids[s.study] = 0; nC++; } ids[s.study]++; });
    if (studies.length < 3) return { refused: true, reason: "Needs at least 3 correlations." };
    if (nC < 2) return { refused: true, reason: "All correlations are from one study: the between-study variance cannot be estimated. Give at least 2 studies." };
    if (nC === studies.length) return { refused: true, reason: "Every study gives one correlation, so there is no dependence to model: use the pooled result above." };
    var rows = studies.map(function (s) { return { y: Math.atanh(s.r), v: 1 / (s.n - 3), cluster: String(s.study) }; });
    var m = fitYV(rows, { test: test });
    var tr = function (x) { return Math.tanh(x); };
    m.r = tr(m.mu); m.r_lo = tr(m.ci_lb); m.r_hi = tr(m.ci_ub); m.r_pi_lo = tr(m.pi_lb); m.r_pi_hi = tr(m.pi_ub);
    var naive = MC().pool(rows.map(function (x) { return x.y; }), rows.map(function (x) { return x.v; }), { method: "REML" });
    // metafor test="t" changes the critical value, without HKSJ variance scaling.
    if (test === "t") {
      var naiveCrit = MC()._qt(0.975, rows.length - 1);
      naive.ciLo = naive.mu - naiveCrit * naive.se;
      naive.ciHi = naive.mu + naiveCrit * naive.se;
    }
    m.naive = { mu: naive.mu, se: naive.se, r: tr(naive.mu), r_lo: tr(naive.ciLo), r_hi: tr(naive.ciHi), tau2: naive.tau2 };
    m.perStudy = Object.keys(ids).map(function (k) { return { study: k, count: ids[k] }; });
    return m;
  }

  function rStr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"'; }
  function rScript(studies, res) {
    return [
      "# Dependent correlations (three-level model) exported from Ahmadmeta correlation-ma (Fisher z scale).",
      "# Assumes independent sampling errors (diagonal sampling covariance).",
      "# Correlations from the same participants are not supported; study random effects do not model sampling covariance.",
      "suppressPackageStartupMessages(library(metafor))",
      "dat <- data.frame(",
      "  label = c(" + studies.map(function (s) { return rStr(s.label); }).join(", ") + "),",
      "  study = c(" + studies.map(function (s) { return rStr(s.study); }).join(", ") + "),",
      "  r = c(" + studies.map(function (s) { return String(s.r); }).join(", ") + "),",
      "  n = c(" + studies.map(function (s) { return String(s.n); }).join(", ") + "),",
      "  stringsAsFactors = FALSE)",
      "dat <- escalc(measure = \"ZCOR\", ri = r, ni = n, data = dat)",
      "dat$es <- seq_len(nrow(dat))",
      "res <- rma.mv(yi, vi, random = ~ 1 | study/es, data = dat, method = \"REML\", test = \"" + res.test + "\")",
      "# Check both zero-variance boundaries and restart the unrestricted model near each.",
      "# Multiple starts reduce local-optimum risk; they do not prove global optimality.",
      "fit_candidate <- function(...) rma.mv(yi, vi, random = ~ 1 | study/es, data = dat, method = \"REML\", test = \"" + res.test + "\", ...)",
      "boundaries <- list(fit_candidate(sigma2 = c(0, NA)), fit_candidate(sigma2 = c(NA, 0)), fit_candidate(sigma2 = c(0, 0)))",
      "starts <- lapply(boundaries[1:2], function(b) fit_candidate(control = list(sigma2.init = pmax(b$sigma2, 1e-8))))",
      "candidates <- c(boundaries, list(res), starts)",
      "res <- candidates[[which.max(vapply(candidates, function(m) as.numeric(logLik(m)), numeric(1)))]]",
      "print(res)",
      "predict(res, transf = transf.ztor)   # pooled r, CI and prediction interval",
      "# Multilevel I^2 (Cheung 2014): between-study and within-study shares",
      "W <- diag(1 / dat$vi); X <- model.matrix(res); P <- W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W",
      "round(100 * res$sigma2 / (sum(res$sigma2) + (res$k - res$p) / sum(diag(P))), 2)",
      "# Treating every correlation as independent, for comparison:",
      "rma(yi, vi, data = dat, method = \"REML\", test = \"" + res.test + "\")",
      ""
    ].join("\n");
  }

  var api = { parseStudyIds: parseStudyIds, fitYV: fitYV, analyse: analyse, rScript: rScript };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCorrDep = api;
})(typeof window !== "undefined" ? window : globalThis);
