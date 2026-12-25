# allmeta inspect-sr: R check of the robustness re-pool table currently on the page
# Generated 2026-12-23T21:31:56.940Z from the page's current trials.
# R reference: metafor::rma(method = "PM") for k >= 2 (I^2 = metafor's tau^2-based I^2); for k = 1 the
# page's closed form (estimate +/- qnorm(0.975) x SE, I^2 = 0) in base R. Run: Rscript --vanilla <this file>
suppressPackageStartupMessages(library(metafor))
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")
## ---- comparison helpers (base R) ----
.alm <- new.env(); .alm$n <- 0L; .alm$ok <- 0L
chk <- function(name, r, page, dec) {
  tol <- 0.5 * 10^(-dec); d <- abs(r - page)
  ok <- isTRUE(is.finite(d) && d <= tol)
  .alm$n <- .alm$n + 1L; if (ok) .alm$ok <- .alm$ok + 1L
  cat(sprintf("%-34s R = %-14s page = %-14s |diff| = %-10s tol = %-8s %s\n", name,
      formatC(r, digits = 8, format = "g"), formatC(page, digits = 8, format = "g"),
      formatC(d, digits = 3, format = "g"), format(tol), if (ok) "ok" else "DIFFERS"))
}
verdict <- function() {
  if (.alm$n == 0L) cat("NO CHECKS (nothing on the page to compare)\n")
  else if (.alm$ok == .alm$n) cat(sprintf("MATCH %d/%d\n", .alm$ok, .alm$n))
  else cat(sprintf("MISMATCH %d/%d agree\n", .alm$ok, .alm$n))
}
## ---- the page's current trials: effect and SE as entered (NA = not entered), and the overall
## ---- judgement the page uses for each trial (reviewer's, else the suggested one; "unset" = none) ----
label   <- c("Trial A", "Trial 2", "Trial 3")
est     <- c(-0.35, -0.1, -0.52)
se      <- c(0.12, 0.2, 0.25)
overall <- c("unset", "unset", "unset")
exp_scale <- FALSE   # the page's display scale (TRUE = exponentiated)
tx <- if (exp_scale) exp else identity
## ---- INSPECT-SR handling rule as the page applies it: serious-concern trials excluded; trials without
## ---- an overall judgement only in the first row; sensitivity row = no-concern trials only ----
sets <- list(
  "All trials (as published)" = rep(TRUE, length(est)),
  "Exclude serious concerns" = overall %in% c("no", "some"),
  "No-concern trials only" = overall == "no")
ok <- is.finite(est) & is.finite(se) & se > 0   # trials the page pools (an entered effect and SE > 0)
pool <- function(y, s) {
  if (length(y) == 0) return(NULL)
  if (length(y) == 1) { z <- qnorm(0.975); return(list(k = 1, mu = y, lo = y - z * s, hi = y + z * s, I2 = 0)) }
  f <- rma(yi = y, sei = s, method = "PM")
  list(k = f$k, mu = as.numeric(f$b), lo = f$ci.lb, hi = f$ci.ub, I2 = f$I2)
}
## ---- the numbers the page displays (pooled estimate and CI on the display scale) ----
page <- list(
  list(k = 3, mu = -0.3180382293762575, lo = -0.5045370775340371, hi = -0.13153938121847783, I2 = 0),
  list(k = 0, mu = NA, lo = NA, hi = NA, I2 = NA),
  list(k = 0, mu = NA, lo = NA, hi = NA, I2 = NA)
)
cat("\n---- R vs page ----\n")
for (i in seq_along(sets)) {
  nm <- names(sets)[i]; sel <- sets[[i]] & ok
  r <- pool(est[sel], se[sel]); pg <- page[[i]]
  cat(sprintf("%s: %s\n", nm, if (any(sel)) paste(label[sel], collapse = ", ") else "(no trial with an effect)"))
  chk(paste0("  k"), sum(sel), pg$k, 0)
  if (is.null(r)) { cat("  page shows no estimate for an empty set; nothing else to compare\n"); next }
  if (r$k >= 2) cat(sprintf("  PM tau^2 = %.6g\n", rma(yi = est[sel], sei = se[sel], method = "PM")$tau2))
  chk("  pooled (PM)", tx(r$mu), pg$mu, 3)
  chk("  95% CI lower", tx(r$lo), pg$lo, 3)
  chk("  95% CI upper", tx(r$hi), pg$hi, 3)
  if (r$k >= 2) chk("  I^2 (%)", r$I2, pg$I2, 0) else cat("  I^2: not estimable with one trial (page shows none)\n")
}
verdict()
