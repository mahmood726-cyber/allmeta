/* R script for the "Check in R" button of the at-a-glance panel. state = { res: window._almLastPubbias(), dash: window.__almGlance() }.
 * Compared on the same effect sizes and standard errors the page analysed, with metafor (REML). Each row uses the REML stopping rule of
 * the page's own calculation: the unadjusted row is solved to full precision, so R gets a tight threshold (res); Thompson-Sharp and
 * trim-and-fill follow rma()'s default (threshold 1e-5), so R runs them from a default fit (res0) - regtest() and trimfill() reuse the
 * control settings of the fit they are given.
 *   unadjusted estimate and Wald CI  rma(); asymmetry p-values  regtest lm (Egger), ranktest (Begg), regtest rma (Thompson-Sharp);
 *   trim-and-fill estimate  trimfill(); PET and PEESE  regtest(model = "lm", predictor = "sei" / "vi") intercept; the PET-PEESE branch
 *   (PEESE when the PET intercept test has p < 0.05); and the agreement verdict recomputed from those p-values.
 * Not compared: Peters (needs the 2x2 counts) and the selection model (checked separately against metafor selmodel). */
(function (global) {
  "use strict";
  function num(x) { return (typeof x === "number" && isFinite(x)) ? String(x) : "NA"; }
  function vec(a) { return "c(" + a.map(num).join(", ") + ")"; }
  function buildScript(st) {
    var r = st.res, d = st.dash, u = d.unadjusted, tf = d.adjustments.filter(function (a) { return a.id === "trimfill"; })[0], pet = d.adjustments.filter(function (a) { return a.id === "pet"; })[0], pe = d.adjustments.filter(function (a) { return a.id === "peese"; })[0];
    var cond = d.adjustments.filter(function (a) { return a.id === "conditional"; })[0], ctl = "control = list(threshold = 1e-10, maxiter = 1000)";
    var L = ["# Ahmadmeta publication-bias dashboard: R check of the numbers shown in 'At a glance'",
      "suppressPackageStartupMessages(library(metafor))", 'cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\\n")', global.AlmPageRCheck.PRELUDE,
      "yi <- " + vec(r.studies.map(function (s) { return s.te; })), "sei <- " + vec(r.studies.map(function (s) { return s.se; })),
      'res <- rma(yi, sei = sei, method = "REML", ' + ctl + ")", 'res0 <- rma(yi, sei = sei, method = "REML")  # default stopping rule, as the page uses for Thompson-Sharp and trim-and-fill', 'cat("\\n---- R vs page ----\\n")'];
    if (u) L.push('chk("unadjusted RE estimate", unname(coef(res)), ' + num(u.est) + ", 1e-6)", 'chk("unadjusted CI lower", res$ci.lb, ' + num(u.lo) + ", 1e-6)", 'chk("unadjusted CI upper", res$ci.ub, ' + num(u.hi) + ", 1e-6)");
    L.push('eg <- regtest(res, model = "lm", predictor = "sei", ret.fit = TRUE)');
    L.push('chk("Egger p", eg$pval, ' + num(r.egger_p) + ", 1e-6)", 'bg <- suppressWarnings(ranktest(res))', 'chk("Begg p (ties: approximate)", unname(bg$pval), ' + num(r.begg_p) + ", 1e-4)");
    if (typeof r.thompson_p === "number") L.push('ts <- regtest(res0, model = "rma", predictor = "sei")', 'chk("Thompson-Sharp p", unname(ts$pval), ' + num(r.thompson_p) + ", 1e-6)");
    if (tf) L.push("tf <- trimfill(res0)", 'chk("trim-and-fill estimate", unname(coef(tf)), ' + num(tf.est) + ", 1e-6)");
    if (pet) L.push('chk("PET estimate (effect at SE = 0)", unname(coef(eg$fit)[1]), ' + num(pet.est) + ", 1e-6)", 'petp <- unname(summary(eg$fit)$coefficients[1, "Pr(>|t|)"])');
    if (pe) L.push('pp <- regtest(res, model = "lm", predictor = "vi", ret.fit = TRUE)', 'chk("PEESE estimate", unname(coef(pp$fit)[1]), ' + num(pe.est) + ", 1e-6)");
    if (cond && pet && pe) {
      var want = cond.note.indexOf("PEESE") === 0 ? "PEESE" : "PET";
      L.push('branch <- if (petp < 0.05) "PEESE" else "PET"', 'okb <- identical(branch, ' + JSON.stringify(want) + ')', '.alm$n <- .alm$n + 1L; if (okb) .alm$ok <- .alm$ok + 1L',
        'cat(sprintf("%-26s R = %-14s page = %-14s %s\\n", "PET-PEESE branch", branch, ' + JSON.stringify(want) + ', if (okb) "ok" else "DIFFERS"))');
    }
    L.push('cat("Not compared: Peters (needs 2x2 counts) and the selection model (checked separately against metafor selmodel).\\n")', "verdict()");
    return L.join("\n") + "\n";
  }
  var api = { buildScript: buildScript };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmGlanceRCheck = api;
})(typeof window !== "undefined" ? window : globalThis);
