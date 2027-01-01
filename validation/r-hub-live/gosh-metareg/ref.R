# Live R reference: metafor::rma(yi, sei, mods = ~ x, method = "DL", test = "z") for the single moderated fit; residual I2 from the
# fixed-effect moderated Q_E; the GOSH summary = the same DL fit over EVERY subset of at least max(minK, 3) studies
# (the loop metafor::gosh() runs), slope median / mean / sd (n-1) / share positive.
suppressPackageStartupMessages({library(metafor); library(jsonlite)})
C <- fromJSON("validation/r-hub-live/gosh-metareg/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s metafor %s\n", getRversion(), packageVersion("metafor")), file = stderr())
out <- list()
for (d in C$data) {
  te <- unlist(d$te); se <- unlist(d$se); x <- unlist(d$mod); k <- length(te)
  f <- rma(te, sei = se, mods = ~ x, method = "DL", test = "z"); fe <- rma(te, sei = se, mods = ~ x, method = "FE")
  df <- k - 2
  out[[paste0("fit|", d$name)]] <- list(b0 = unname(coef(f)[1]), b1 = unname(coef(f)[2]), seB1 = f$se[2], tau2 = f$tau2,
                                       I2 = if (df > 0 && fe$QE > df) 100 * (fe$QE - df) / fe$QE else 0)
  for (mk in unlist(C$minK)) {
    need <- max(mk, 3); sl <- numeric(0)
    for (m in 1:(2^k - 1)) {
      idx <- which(bitwAnd(m, 2^(0:(k - 1))) > 0)
      if (length(idx) < need) next
      if (!(diff(range(x[idx])) > 1e-9 * max(abs(x[idx])))) next
      r <- tryCatch(suppressWarnings(rma(te[idx], sei = se[idx], mods = ~ x[idx], method = "DL")), error = function(e) NULL)
      if (!is.null(r)) sl <- c(sl, unname(coef(r)[2]))
    }
    out[[paste0("gosh|", d$name, "|minK", mk)]] <- list(n = length(sl), median = median(sl), mean = mean(sl), sd = sd(sl), pos = mean(sl > 0))
  }
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
