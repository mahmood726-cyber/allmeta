# allmeta fragility: R check of the analysis currently on the page
# Generated 2026-12-23T21:30:58.391Z from the page's current inputs.
# R reference: metafor::rma(method = "DL") for the pooled estimate and
# fragility::frag.ma(method = "DL", defaults) for FI / FQ / direction / path
# (paper 33 validates fragility 2.0 with metafor 5.2-1). Run: Rscript --vanilla <this file>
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
## ---- the page's current inputs (treatment = group 1, control = group 0) ----
label <- c("Study A", "Study B", "Study C", "Study D", "Study E")
e1 <- c(8, 5, 11, 3, 7); n1 <- c(100, 90, 120, 60, 110)   # treatment events, total
e0 <- c(18, 14, 21, 9, 16); n0 <- c(100, 95, 118, 62, 108)   # control events, total
measure <- "OR"
## zero cells: add 1/2 to studies with a zero cell, keep double-zero studies (frag.ma defaults)
fit <- rma(measure = measure, ai = e1, n1i = n1, ci = e0, n2i = n0, method = "DL", add = 1/2, to = "only0", drop00 = FALSE)
print(fit)
tx <- if (measure == "RD") identity else exp
## ---- the numbers the page displays ----
page <- list(est = 0.39511705687545323, lo = 0.2579565395678606, hi = 0.6052084932425229, sig = TRUE, FI = 17, FQ = 0.017653167185877467, dir = "significance altered to non-significance")
page_path <- as.character(c("3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:treatment:+1", "3:control:-1", "3:control:-1", "3:control:-1"))
cat("
---- R vs page ----
")
chk(paste("pooled", measure, "(DL)"), tx(as.numeric(fit$b)), page$est, 3)
chk("95% CI lower", tx(fit$ci.lb), page$lo, 3)
chk("95% CI upper", tx(fit$ci.ub), page$hi, 3)
r_sig <- (fit$ci.lb > 0) || (fit$ci.ub < 0)
chk("significant at 5% (1 = yes)", as.numeric(r_sig), as.numeric(page$sig), 0)
if (requireNamespace("fragility", quietly = TRUE)) {
  cat("fragility", as.character(packageVersion("fragility")), "
")
  dat <- data.frame(e0 = e0, n0 = n0, e1 = e1, n1 = n1)
  fm <- fragility::frag.ma(e0 = e0, n0 = n0, e1 = e1, n1 = n1, data = dat, measure = measure, method = "DL")
  print(fm)
  ## significant and non-significant results alike (frag.ma mod.dir = "both"); no FI on either side counts as agreement
  {
    if (is.na(fm$FI) && is.na(page$FI)) { chk("fragility index (none on both)", 0, 0, 0); chk("fragility quotient (none on both)", 0, 0, 5) } else {
    chk("fragility index", fm$FI, page$FI, 0)
    chk("fragility quotient", fm$FQ, page$FQ, 5) }
    same_dir <- identical(fm$dir, page$dir)
    chk("direction (1 = same text)", as.numeric(same_dir), 1, 0)
    if (!same_dir) cat("   R dir:", fm$dir, "| page dir:", page$dir, "
")
    r_path <- character(0)
    if (length(fm$sid.iter) && !is.na(fm$FI)) r_path <- paste0(fm$sid.iter, ":", ifelse(fm$g0.mod.iter != 0, "control", "treatment"), ":",
      ifelse(ifelse(fm$g0.mod.iter != 0, fm$g0.mod.iter, fm$g1.mod.iter) > 0, "+1", "-1"))
    same_path <- identical(r_path, page_path)
    chk("modification path (1 = identical)", as.numeric(same_path), 1, 0)
    if (!same_path) { cat("   R path:   ", r_path, "
"); cat("   page path:", page_path, "
") }
  }
  verdict()
} else {
  cat("PACKAGE NOT AVAILABLE: 'fragility' is not installed in this R (it is not in the allmeta WebR bundle).
")
  cat("FI, FQ, direction and the modification path were NOT checked. Download the R script and run it in
")
  cat("desktop R after install.packages(\"fragility\") for the full check.
")
  if (.alm$ok == .alm$n) cat(sprintf("MATCH %d/%d (partial: pooled estimate only; FI/FQ NOT checked, package fragility unavailable)
", .alm$ok, .alm$n))
  else cat(sprintf("MISMATCH %d/%d agree (partial: package fragility unavailable)
", .alm$ok, .alm$n))
}
