# [B2] meta-regression review: metafor references for the single-moderator page on six datasets.
# rma(yi, vi, mods = ~x, method = "PM", test = "adhoc", control = list(tol = 1e-12)), the model the page
# fits, plus the null-model tau2 (R2), QE and its p-value, predict() at mean(x) (PI), and the regplot
# point sizes (cex), which metafor scales from sqrt(weights(res)) onto plim = c(0.5, 3).
# Run from the worktree root:
#   Rscript hub/shared/tests/r/b2-meta-regression-review.R > hub/shared/tests/fixtures/b2-meta-regression-review-reference.json
suppressMessages(library(metafor)); library(jsonlite)
mk <- function(name, yi, vi, x, lab) list(name = name, yi = as.numeric(yi), vi = as.numeric(vi), x = as.numeric(x), lab = as.character(lab))
b <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
r <- dat.raudenbush1985
bd <- dat.bangertdrowns2004; bd <- bd[!is.na(bd$length), ]
m <- escalc("ZCOR", ri = ri, ni = ni, data = dat.molloy2014)
sets <- list(
  mk("dat.bcg ~ ablat", b$yi, b$vi, b$ablat, paste(b$author, b$year)),
  mk("dat.bcg ~ year", b$yi, b$vi, b$year, paste(b$author, b$year)),
  mk("dat.raudenbush1985 ~ weeks", r$yi, r$vi, r$weeks, r$author),
  mk("dat.bangertdrowns2004 ~ length", bd$yi, bd$vi, bd$length, bd$author),
  mk("dat.molloy2014 ~ meanage", m$yi, m$vi, m$meanage, m$authors),
  mk("k=3 toy", c(.1, .5, .2), c(.01, .02, .015), c(1, 2, 4), c("a", "b", "c")))
fits <- lapply(sets, function(s) {
  res <- rma(s$yi, s$vi, mods = ~ s$x, method = "PM", test = "adhoc", control = list(tol = 1e-12))
  res0 <- rma(s$yi, s$vi, method = "PM", control = list(tol = 1e-12))
  p <- predict(res, newmods = mean(s$x))
  wi <- sqrt(weights(res)); cex <- (wi - min(wi)) / (max(wi) - min(wi)) * (3 - 0.5) + 0.5
  c(s, list(beta = as.numeric(res$beta), se = res$se, ci.lb = res$ci.lb, ci.ub = res$ci.ub, tval = res$zval,
    pval = res$pval, tau2 = res$tau2, tau2null = res0$tau2, R2 = res$R2, QE = res$QE, QEp = res$QEp,
    pred = as.numeric(p$pred), pi.lb = as.numeric(p$pi.lb), pi.ub = as.numeric(p$pi.ub), regplot_cex = cex))
})
cat(toJSON(list(provenance = list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
  call = 'rma(yi, vi, mods = ~x, method = "PM", test = "adhoc", control = list(tol = 1e-12))'), fits = fits),
  auto_unbox = TRUE, digits = NA), "\n")
