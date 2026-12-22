/* pubbias-tests/pubbias-rcheck.js - R script for the "Check in R" panel of the publication-bias page.
 * state = window._almLastPubbias() (full-precision results of the last run; null when the run was refused).
 * R reference, on the same effect sizes and standard errors the page analysed:
 *   Egger          metafor::regtest(rma(REML), model = "lm", predictor = "sei")
 *   Begg-Mazumdar  metafor::ranktest(rma(REML))
 *   trim-and-fill  metafor::trimfill(rma(REML))
 *   Thompson-Sharp metafor::regtest(rma(REML), model = "rma", predictor = "sei")
 * Not compared here: Peters and Harbord (meta::metabias needs the 2x2 counts, not just the effect sizes), the selection
 * model (the page labels it experimental), and the extra panels below the table.
 */
(function (global) {
  'use strict';
  function num(x) { return (typeof x === 'number' && isFinite(x)) ? String(x) : 'NA'; }
  function vec(a) { return 'c(' + a.map(num).join(', ') + ')'; }
  function buildScript(r) {
    var ctl = 'control = list(threshold = 1e-10, maxiter = 1000)', L = [
      '# allmeta publication bias: R check of the analysis currently on the page',
      '# R reference: metafor regtest (lm and rma), ranktest, trimfill. Run: Rscript --vanilla <this file>',
      'suppressPackageStartupMessages(library(metafor))',
      'cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\\n")',
      global.AlmPageRCheck.PRELUDE,
      'yi <- ' + vec(r.studies.map(function (s) { return s.te; })), 'sei <- ' + vec(r.studies.map(function (s) { return s.se; })),
      'res <- rma(yi, sei = sei, method = "REML", ' + ctl + ')', 'print(res)',
      'cat("\\n---- R vs page ----\\n")',
      'eg <- regtest(res, model = "lm", predictor = "sei", ret.fit = TRUE)',
      'chk("Egger t", eg$zval, ' + num(r.egger_t) + ', 1e-6)', 'chk("Egger p", eg$pval, ' + num(r.egger_p) + ', 1e-6)',
      '# metafor fits yi on sei (weights 1/vi); dividing by sei, Egger\'s intercept (z on precision) is the slope on sei',
      'chk("Egger intercept", unname(coef(eg$fit)[2]), ' + num(r.egger_b0) + ', 1e-6)', 'chk("Egger SE of intercept", unname(summary(eg$fit)$coefficients[2, "Std. Error"]), ' + num(r.egger_se_b0) + ', 1e-6)',
      'bg <- suppressWarnings(ranktest(res))',
      'chk("Begg Kendall tau", unname(bg$tau), ' + num(r.begg_tau) + ', 1e-6)', 'chk("Begg p (ties: approximate)", unname(bg$pval), ' + num(r.begg_p) + ', 1e-4)',
      'tf <- trimfill(res)', 'chk("trim-and-fill imputed k0", tf$k0, ' + num(r.tf_k0) + ', 0)', 'chk("trim-and-fill adjusted estimate", unname(coef(tf)), ' + num(r.tf_est) + ', 1e-6)', 'chk("trim-and-fill adjusted SE", unname(tf$se), ' + num(r.tf_se) + ', 1e-6)'
    ];
    if (typeof r.thompson_z === 'number') L.push('ts <- regtest(res, model = "rma", predictor = "sei")', 'chk("Thompson-Sharp z", unname(ts$zval), ' + num(r.thompson_z) + ', 1e-6)', 'chk("Thompson-Sharp p", unname(ts$pval), ' + num(r.thompson_p) + ', 1e-6)');
    else L.push('cat("Thompson-Sharp was refused on the page for these data, so it is not compared.\\n")');
    L.push('cat("Not compared: Peters and Harbord (need 2x2 counts), selection model (experimental on the page).\\n")', 'verdict()');
    return L.join('\n') + '\n';
  }
  var api = { buildScript: buildScript };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmPubbiasRCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
