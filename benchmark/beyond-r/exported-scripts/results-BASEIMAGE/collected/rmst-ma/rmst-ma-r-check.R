# allmeta rmst-ma: R check of the analysis currently on the page
# Generated 2026-12-23T21:34:47.805Z from the page's current inputs.
# R reference: metafor::rma(yi = RMST difference, sei = SE) (paper 37 validates metafor 5.2.1).
# 95% prediction interval written in base R: mu +/- qt(0.975, k-1) * sqrt(tau2 + se^2)
# (Cochrane Handbook v6.5), as the page computes it. Run: Rscript --vanilla <this file>
suppressPackageStartupMessages(library(metafor))
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")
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
label <- c("Trial A", "Trial B", "Trial C", "Trial D", "Trial E", "Trial F")
yi    <- c(1.2, 0.8, 2.1, 0.5, 1.5, 1)
sei   <- c(0.4, 0.5, 0.6, 0.45, 0.55, 0.3)
method <- "REML"   # page model: REML
# metafor stops its tau^2 iterations at an ABSOLUTE change (threshold 1e-5, tol 1e-7). For data in small
# units (SE around 0.001) that stops far from the estimate, so the limits are set relative to the data.
ctl <- list(threshold = 1e-10 * min(sei)^2, tol = 1e-10 * min(sei)^2, maxiter = 1000)
fit <- rma(yi = yi, sei = sei, method = method, control = ctl)
k <- length(yi)
print(fit)
## ---- the numbers the page displays (full precision) ----
page <- list(mu = 1.0830471800438108, se = 0.17572834736859427, ciLo = 0.7386259481386221, ciHi = 1.4274684119489995, tau2 = 0, I2 = 0, piLo = 0.6313230822917204, piHi = 1.5347712777959013)
page_weight <- c(19.30028254306083, 12.352180827558936, 8.577903352471482, 15.249605959949301, 10.2084139070735, 34.31161340988593)
cat("\n---- R vs page ----\n")
chk("pooled RMST difference", as.numeric(fit$b), page$mu, 3)
chk("SE", fit$se, page$se, 3)
chk("95% CI lower", fit$ci.lb, page$ciLo, 3)
chk("95% CI upper", fit$ci.ub, page$ciHi, 3)
chk("tau^2", fit$tau2, page$tau2, 4)
chk("I^2 (%)", fit$I2, page$I2, 1)
if (method != "FE") {
  pint <- as.numeric(fit$b) + c(-1, 1) * qt(0.975, k - 1) * sqrt(fit$tau2 + fit$se^2)
  chk("95% PI lower", pint[1], page$piLo, 3)
  chk("95% PI upper", pint[2], page$piHi, 3)
}
w <- weights(fit)
for (i in seq_len(k)) chk(paste0("weight % ", label[i]), w[[i]], page_weight[i], 1)
verdict()
