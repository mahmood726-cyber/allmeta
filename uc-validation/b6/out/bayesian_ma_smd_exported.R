## allmeta bayesian-ma -- R check of the numbers this page displayed
## Generated 2026-12-23T11:48:53.538Z from the inputs the page analysed (k = 9).
## Run: Rscript bayesian-ma-check.R   (needs metafor only for the Paule-Mandel tau^2)

## ---- comparison helpers -------------------------------------------------
## chk(): |R - page| <= min(tol * max(min(1, scale), |page|), 5e-4) with tol = 1e-6, so never looser than the
## page's displayed precision (3-4 decimals). scale is the size of the quantity's units in the data (default 1):
## with max(1, |page|) the tolerance was an ABSOLUTE 1e-6 below 1, so on data in tiny units (1e-8) a mean or
## CrI passed whatever the page showed; min(1, scale) only ever tightens it (review, lane minors).
## A quantity the page shows as undefined ("--") matches
## only an undefined R value of the same kind (NA/NaN with NA/NaN, Inf with the same signed Inf).
.res <- data.frame(quantity = character(0), ok = logical(0), stringsAsFactors = FALSE)
## half: half a unit of the digits the page shows for this quantity (default 5e-4 = 3 decimals); the cap
## is never looser than the display, also for values shown to 4 decimals or as exp(log value).
chk <- function(q, r, page, tol = 1e-6, half = 5e-4, scale = 1) {
  r <- as.numeric(r); page <- as.numeric(page)
  if (!is.finite(page) || !is.finite(r)) { ok <- (is.na(page) && is.na(r)) || identical(page, r); d <- NA_real_ }
  else { d <- abs(r - page); ok <- d <= min(tol * max(min(1, scale), abs(page)), half) }
  cat(sprintf("%-36s R = %-18.12g page = %-18.12g |diff| = %-9s %s\n", q, r, page,
              if (is.na(d)) "-" else sprintf("%.2e", d), if (ok) "ok" else "DIFFERS"))
  .res[nrow(.res) + 1, ] <<- list(q, ok); invisible(ok) }
finish <- function() { n <- nrow(.res); m <- sum(.res$ok)
  cat(if (n > 0 && m == n) sprintf("MATCH %d/%d\n", n, n) else sprintf("MISMATCH %d/%d agree\n", m, n)) }

label <- c("St1", "St2", "St3", "St4", "St5", "St6", "St7", "St8", "St9")
yi    <- c(-0.355169640940107, -0.347940022739099, -2.31756916016373, -1.88798225293685, -0.383964141169701, 0.172148669069591, 0.272052073852932, -0.424596271894261, 0.289556230080755)
sei   <- c(0.11430081163985539, 0.25390721946974387, 0.21403763753177335, 0.40077142604753274, 0.4532474802932985, 0.19212123776501625, 0.2454936370589525, 0.12191406161445324, 0.19045139578919998)
mu0 <- 0; tau0 <- 1   # normal prior on theta
tau_method <- "PM"   # "PM" plug-in Paule-Mandel, "0" fixed effect, "manual"
tau2_manual <- 0
threshold <- 0; rope <- 0.1
## values the page displayed (full precision)
page <- list(k = 9, tau2 = 0.7943301809629026, mu = -0.49027198181683707, lo = -1.0694042443254559, hi = 0.08886028069178165, pLess = 0.9514655862817046, pInside = 0.0704071672457377)

v <- sei^2; k <- length(yi)
tau2 <- if (tau_method == "0") 0 else if (tau_method == "manual") {
  if (is.finite(tau2_manual) && tau2_manual >= 0) tau2_manual else 0   # not reached: the page refuses an invalid manual entry
} else if (k < 2) 0 else {
  suppressPackageStartupMessages(library(metafor))
  ## upper end of the root search: the page doubles its bracket from 1 until Q(hi) <= k - 1 (shared/ma-core.js
  ## tau2PM). metafor's default tau2.max is the larger of 100 and 10 * mad(yi)^2 and it stops when the root lies
  ## above that (e.g. mad(yi) = 0 with one far study), so the page's bracket is passed to it as tau2.max.
  Qgen <- function(t2) { w <- 1 / (v + t2); sum(w * (yi - sum(w * yi) / sum(w))^2) }
  hi <- 1; n2 <- 0; while (Qgen(hi) > k - 1) { hi <- 2 * hi; n2 <- n2 + 1; if (n2 > 1100 || !is.finite(hi)) stop("PM tau2 could not be bracketed") }
  ## tight convergence so R reaches the PM root the page solves for (metafor's default tol stops ~1e-4 short)
  ## metafor's tol is ABSOLUTE in tau^2 units, so on data in tiny units it stops far from the root (tau^2 ~ 1e-16
  ## vs tol 1e-12). Fit on yi and sei divided by a power of 2 near the SEs: exact in floating point, and the PM
  ## tau^2 of the rescaled data is tau^2 / sc^2, so the root is found to the same relative accuracy at any scale.
  ## Q is unchanged by that rescaling, so the page's bracket hi becomes hi / sc^2 in the rescaled units.
  sc <- 2^round(log2(median(sei)))
  rma(yi / sc, sei = sei / sc, method = "PM", control = list(tol = 1e-12, maxiter = 10000, tau2.max = hi / sc^2))$tau2 * sc^2
}
prec <- 1 / tau0^2 + sum(1 / (v + tau2))
post_mu <- (mu0 / tau0^2 + sum(yi / (v + tau2))) / prec; post_sd <- sqrt(1 / prec)
z <- qnorm(0.975)
S <- max(abs(c(yi, sei)))   # the size of the data's units: mu and the CrI are on it, tau^2 on its square
cat("bayesian-ma R check:", k, "studies; tau^2 strategy", tau_method, "\n")
chk("k", k, page$k, 0)
chk("tau^2 (plug-in)", tau2, page$tau2, half = 5e-5, scale = S^2)   # shown to 4 decimals
chk("posterior mean", post_mu, page$mu, scale = S)
chk("95% CrI lower", post_mu - z * post_sd, page$lo, scale = S)
chk("95% CrI upper", post_mu + z * post_sd, page$hi, scale = S)
if (is.finite(threshold)) chk(sprintf("P(theta < %g)", threshold), pnorm((threshold - post_mu) / post_sd), page$pLess)
if (is.finite(rope) && rope >= 0) chk(sprintf("P(|theta| < %g)", rope), if ((-rope - post_mu) > 0) pnorm((post_mu + rope) / post_sd) - pnorm((post_mu - rope) / post_sd) else pnorm((rope - post_mu) / post_sd) - pnorm((-rope - post_mu) / post_sd), page$pInside)
cat("R:", R.version.string, if (tau_method == "PM" && k >= 2) paste("| metafor", packageVersion("metafor")) else "", "\n")
finish()
