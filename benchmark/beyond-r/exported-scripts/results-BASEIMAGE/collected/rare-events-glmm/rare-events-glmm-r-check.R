# allmeta rare-events-glmm: R check of the analysis currently on the page
# Generated 2026-12-23T21:34:04.702Z from the page's current inputs.
# R reference: metafor::rma.glmm (paper 30 validates metafor 5.2.1 with lme4). Run: Rscript --vanilla <this file>
# Model on the page: UM.FS  (page: browser fit of rma.glmm UM.FS (fixed study effects, 7-point adaptive quadrature))
suppressPackageStartupMessages(library(metafor))
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "
")
## ---- comparison helpers (base R) ----
.alm <- new.env(); .alm$n <- 0L; .alm$ok <- 0L
chk <- function(name, r, page, dec) {
  tol <- 0.5 * 10^(-dec); d <- abs(r - page)
  ok <- isTRUE(is.finite(d) && d <= tol)
  .alm$n <- .alm$n + 1L; if (ok) .alm$ok <- .alm$ok + 1L
  cat(sprintf("%-24s R = %-14s page = %-14s |diff| = %-10s tol = %-8s %s\n", name,
      formatC(r, digits = 8, format = "g"), formatC(page, digits = 8, format = "g"),
      formatC(d, digits = 3, format = "g"), format(tol), if (ok) "ok" else "DIFFERS"))
}
verdict <- function() {
  if (.alm$n == 0L) cat("NO CHECKS (nothing on the page to compare)\n")
  else if (.alm$ok == .alm$n) cat(sprintf("MATCH %d/%d\n", .alm$ok, .alm$n))
  else cat(sprintf("MISMATCH %d/%d agree\n", .alm$ok, .alm$n))
}
## ---- the page's current inputs ----
label <- c("Trial 1", "Trial 2", "Trial 3", "Trial 4", "Trial 5", "Trial 6", "Trial 7", "Trial 8")
ai <- c(0, 2, 0, 1, 3, 0, 2, 1); n1i <- c(250, 500, 180, 320, 600, 95, 450, 210)   # treatment events, total
ci <- c(1, 5, 3, 4, 7, 2, 6, 3); n2i <- c(248, 510, 182, 325, 605, 98, 445, 215)   # control events, total
model <- "UM.FS"
need <- if (model == "CM.EL") "BiasedUrn" else "lme4"
have <- requireNamespace(need, quietly = TRUE)
if (!have) cat("PACKAGE NOT AVAILABLE: '", need, "' is needed by rma.glmm(model = '", model, "') and is not installed in this R", 
      " (BiasedUrn is not in the allmeta WebR bundle). The GLMM row was NOT checked; run the downloaded script in desktop R.
", sep = "")
## glmer-based models (UM.FS, CM.AL): metafor's defaults stop lme4's inner (PIRLS) iterations at tolPwrss = 1e-7, so the default fit
## is not the converged likelihood maximum (dat.nielweise2007: log OR -1.23692 by default, -1.236493 converged; tau^2 0.31979 vs 0.31951).
## The fit below is tight (bobyqa, tolPwrss = 1e-10, rhoend = 1e-10), as the UM.RS script of this page already does.
ctl <- if (model %in% c("UM.FS", "CM.AL")) list(glmerCtrl = list(optimizer = "bobyqa", tolPwrss = 1e-10, optCtrl = list(rhoend = 1e-10, maxfun = 1e5))) else list()
gl <- if (have) tryCatch(rma.glmm(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, model = model, control = ctl),
  error = function(e) { cat("R could not fit rma.glmm(model = '", model, "'): ", conditionMessage(e), "
", sep = ""); NULL }) else NULL
if (!is.null(gl)) print(gl)
## ---- the numbers the page displays (full precision) ----
page <- list(OR = 0.290539785341735, OR_lo = 0.13803069631849949, OR_hi = 0.6115550317274463, theta = -1.2360147573628428, tau2 = 0, k = 8, zero = 3)
page_iv <- list(OR = 0.33248365771828414, OR_lo = 0.1645064620358451, OR_hi = 0.6719820077684355, tau2 = 0)
cat("
---- R vs page: GLMM (", model, ") ----
", sep = "")
if (is.null(gl) && !have) {
  cat("GLMM row NOT CHECKED: package '", need, "' is not available in this R, so the 6 displayed GLMM values were not compared.
", sep = "")
} else if (is.null(gl)) {
  pv <- c("OR (GLMM)" = page$OR, "95% CI lower" = page$OR_lo, "95% CI upper" = page$OR_hi, "log-OR" = page$theta, "tau^2" = page$tau2, "k studies (model)" = page$k)
  dv <- c(3, 3, 3, 4, 4, 0)
  for (i in seq_along(pv)) chk(names(pv)[i], NA_real_, pv[[i]], dv[i])
  cat("   (the GLMM quantities above could not be checked in this R and count as not agreeing)
")
} else {
  chk("OR (GLMM)", exp(as.numeric(gl$b)), page$OR, 3)
  chk("95% CI lower", exp(gl$ci.lb), page$OR_lo, 3)
  chk("95% CI upper", exp(gl$ci.ub), page$OR_hi, 3)
  chk("log-OR", as.numeric(gl$b), page$theta, 4)
  chk("tau^2", gl$tau2, page$tau2, 4)
  chk("k studies (model)", gl$k, page$k, 0)
}
chk("0-event studies", sum(ai == 0 | ci == 0), page$zero, 0)
cat("---- R vs page: IV pool + 0.5 CC (DL) ----
")
iv <- rma(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, method = "DL", add = 1/2, to = "only0", drop00 = FALSE)
chk("IV OR", exp(as.numeric(iv$b)), page_iv$OR, 3)
chk("IV 95% CI lower", exp(iv$ci.lb), page_iv$OR_lo, 3)
chk("IV 95% CI upper", exp(iv$ci.ub), page_iv$OR_hi, 3)
chk("IV tau^2", iv$tau2, page_iv$tau2, 4)
if (have) verdict() else if (.alm$ok == .alm$n) cat(sprintf("PARTIAL %d/%d agree (0-event count and IV row only); the GLMM row was NOT CHECKED: package '%s' is not available in this R
", .alm$ok, .alm$n, need)) else cat(sprintf("MISMATCH %d/%d agree; and the GLMM row was NOT CHECKED: package '%s' is not available in this R
", .alm$ok, .alm$n, need))
