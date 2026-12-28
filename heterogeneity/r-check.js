/* heterogeneity/r-check.js - R script for the "Check in R" panel of the heterogeneity page.
 * state = window.__almResults() (every number the page reports at full precision). R reference: metafor
 * rma() with the page's chosen tau-squared estimator (z interval; test = "adhoc" for the modified
 * Hartung-Knapp interval; test = "t" for the prediction interval), leave1out(), and confint() on the
 * Paule-Mandel fit for the Q-profile tau-squared and I-squared intervals. Tolerances are stated per line.
 */
(function (global) {
  'use strict';
  function num(x) { return (typeof x === 'number' && isFinite(x)) ? String(x) : 'NA'; }
  function vec(a) { return 'c(' + a.map(num).join(', ') + ')'; }
  var M = { pm: 'PM', eb: 'PM', reml: 'REML', dl: 'DL', ml: 'ML', sj: 'SJ', he: 'HE', hs: 'HS' };
  function buildScript(r) {
    var S = r.studies, method = M[r.tau2_estimator] || 'PM', ctl = 'control = list(threshold = 1e-10, maxiter = 1000)';
    var L = [
      '# allmeta heterogeneity: R check of the analysis currently on the page',
      '# R reference: metafor::rma (' + method + ', z interval), rma(test = "adhoc"), predict(rma(test = "t")), leave1out, confint (Q-profile).',
      '# Run: Rscript --vanilla <this file>',
      'suppressPackageStartupMessages(library(metafor))',
      'cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\\n")',
      global.AlmPageRCheck.PRELUDE,
      'yi <- ' + vec(S.map(function (s) { return s.est; })), 'vi <- ' + vec(S.map(function (s) { return s.v; })), 'k <- length(yi)',
      '## exact definitions in base R, so the page is held to the definition and not to an iteration stopping rule',
      'Qf <- function(t2, y = yi, v = vi) { w <- 1 / (v + t2); mu <- sum(w * y) / sum(w); sum(w * (y - mu)^2) }',
      'w0 <- 1 / vi; s2 <- (k - 1) / (sum(w0) - sum(w0^2) / sum(w0))   # typical within-study variance (Higgins & Thompson 2002)',
      'root <- function(target, y = yi, v = vi) { if (Qf(0, y, v) <= target) return(0); hi <- 1; while (Qf(hi, y, v) > target) hi <- hi * 2; uniroot(function(t) Qf(t, y, v) - target, c(0, hi), tol = 1e-14)$root }',
      'mf <- rma(yi, vi, method = "' + method + '", test = "z", ' + ctl + ')   # metafor with its default stopping rule',
      method === 'PM' ? 'tau2 <- root(k - 1)   # Paule-Mandel: Q(tau2) = k - 1 solved to 1e-14' : 'tau2 <- mf$tau2',
      'fit <- rma(yi, vi, tau2 = tau2, test = "z"); print(fit)',
      'cat("\\n---- R vs page ----\\n")',
      'chk("pooled estimate", as.numeric(fit$b), ' + num(r.mu) + ', 1e-8)', 'chk("SE", fit$se, ' + num(r.se) + ', 1e-8)',
      'chk("95% CI lower (z)", fit$ci.lb, ' + num(r.ci_lb) + ', 1e-8)', 'chk("95% CI upper (z)", fit$ci.ub, ' + num(r.ci_ub) + ', 1e-8)',
      'chk("tau2 (' + method + ')", tau2, ' + num(r.tau2) + ', 1e-8)',
      'chk("Q", fit$QE, ' + num(r.Q) + ', 1e-8)', 'chk("Q df", k - 1, ' + num(r.Q_df) + ', 0)', 'chk("Q p value", fit$QEp, ' + num(r.Q_p) + ', 1e-8)',
      'chk("I2 (Q-based, %)", if (fit$QE > 0) max(0, 100 * (fit$QE - (k - 1)) / fit$QE) else 0, ' + num(r.I2_Q) + ', 1e-6)',
      'chk("I2 (model-based, %)", 100 * tau2 / (tau2 + s2), ' + num(r.I2_model) + ', 1e-6)',
      'fa <- rma(yi, vi, tau2 = tau2, test = "adhoc")',
      'chk("HK modified CI lower", fa$ci.lb, ' + num(r.ci_lb_hksj) + ', 1e-8)', 'chk("HK modified CI upper", fa$ci.ub, ' + num(r.ci_ub_hksj) + ', 1e-8)',
      'ft <- rma(yi, vi, tau2 = tau2, test = "t"); pr <- predict(ft)',
      'chk("prediction lower", pr$pi.lb, ' + num(r.pi_lb) + ', 1e-8)', 'chk("prediction upper", pr$pi.ub, ' + num(r.pi_ub) + ', 1e-8)',
      'cat("\\n---- metafor with its default stopping rule (informational, looser tolerance) ----\\n")',
      'chk("metafor tau2 (' + method + ')", mf$tau2, ' + num(r.tau2) + ', 1e-4)', 'chk("metafor pooled estimate", as.numeric(mf$b), ' + num(r.mu) + ', 1e-5)'
    ];
    ['pm', 'reml', 'dl'].forEach(function (e) {
      if (typeof r['tau2_' + e] === 'number') L.push((e === 'pm' ? 'chk("tau2 by PM (exact)", root(k - 1), ' + num(r.tau2_pm) + ', 1e-8)' : 'chk("tau2 by ' + M[e] + '", rma(yi, vi, method = "' + M[e] + '", ' + ctl + ')$tau2, ' + num(r['tau2_' + e]) + ', 1e-6)'));
    });
    if (typeof r.tau2_ci_lb === 'number') L.push(
      'qlo <- root(qchisq(0.975, k - 1)); qhi <- root(qchisq(0.025, k - 1))   # Q-profile limits (Viechtbauer 2007), exact',
      'chk("tau2 Q-profile lower", qlo, ' + num(r.tau2_ci_lb) + ', 1e-6)', 'chk("tau2 Q-profile upper", qhi, ' + num(r.tau2_ci_ub) + ', 1e-6)',
      'chk("I2 Q-profile lower", 100 * qlo / (qlo + s2), ' + num(r.I2_ci_lb) + ', 1e-4)', 'chk("I2 Q-profile upper", 100 * qhi / (qhi + s2), ' + num(r.I2_ci_ub) + ', 1e-4)',
      'cp <- confint(rma(yi, vi, method = "PM", ' + ctl + '), control = list(tau2.max = max(1, 2 * qhi)))$random   # include the exact upper limit in the search bracket',
      'chk("metafor tau2 Q-prof. lower", cp["tau^2", "ci.lb"], ' + num(r.tau2_ci_lb) + ', 1e-4)', 'chk("metafor tau2 Q-prof. upper", cp["tau^2", "ci.ub"], ' + num(r.tau2_ci_ub) + ', 1e-4)');
    if (method !== 'DL' && r.loo && r.loo.length === S.length) L.push(
      '## leave-one-out: tau2 re-estimated without each study' + (method === 'PM' ? ' (Paule-Mandel solved exactly)' : ' (metafor leave1out)'),
      method === 'PM' ? 'loo <- sapply(seq_len(k), function(i) { y <- yi[-i]; v <- vi[-i]; t2 <- root(k - 2, y, v); w <- 1 / (v + t2); sum(w * y) / sum(w) })' : 'loo <- leave1out(mf)$estimate',
      'chk("leave-one-out: largest shift", max(abs(loo - as.numeric(fit$b))), ' + num(Math.max.apply(null, r.loo.map(function (x) { return Math.abs(x.mu - r.mu); }))) + ', 1e-7)',
      'pg <- ' + vec(r.loo.map(function (x) { return x.mu; })),
      'for (i in seq_len(k)) chk(paste0("leave out ", i), loo[i], pg[i], 1e-7)');
    else L.push('cat("Leave-one-out not compared: with DL the page switches to Paule-Mandel below 10 studies, metafor does not.\\n")');
    L.push('verdict()');
    return L.join('\n') + '\n';
  }
  var api = { buildScript: buildScript };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmHetRCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
