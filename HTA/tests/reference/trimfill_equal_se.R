# Synthetic data only. Run from the repository root with Rscript.
suppressPackageStartupMessages(library(metafor))
cat(R.version.string, " / metafor ", as.character(packageVersion("metafor")), "\n", sep = "")
y <- c(-0.37, -0.55, -0.53, -0.40, 1.12, 0.12, -0.39, 0.65)
se <- rep(0.07, length(y))
for (method in c("FE", "DL", "REML")) {
  for (scale in c(0.5, 1, 2)) {
    fit <- rma(y, sei = se * scale, method = method)
    refusal <- tryCatch({ trimfill(fit); FALSE }, error = function(e) TRUE)
    stopifnot(refusal)
  }
  fit <- rma(y, sei = se, method = method)
  for (side in c("left", "right")) {
    tf <- trimfill(fit, side = side)
    expected <- if (side == "left") -0.04375 else 0.0285714285714286
    stopifnot(tf$k0 == if (side == "left") 0 else 1,
              abs(as.numeric(coef(tf)) - expected) < 1e-10)
    cat(method, side, "k0", tf$k0, "estimate", format(coef(tf), digits = 16), "\n")
  }
}
# The near-equal case is rank deficient at lm's default tolerance too.
near <- se * (1 + seq_along(se) * 1e-9)
stopifnot(lm(y ~ near)$rank == 1L)
wide <- c(0.1, 0.2, 0.3, 0.14, 0.17, 0.22, 0.35, 0.12)
ywide <- c(0.1, 0.5, 0.9, 0.3, 0.2, 0.7, 1.1, 0.4)
expected <- c(FE = 0.2588821028597043, DL = 0.3383741751813613, REML = 0.3407535477879718)
for (method in names(expected)) {
  tf <- trimfill(rma(ywide, sei = wide, method = method))
  stopifnot(tf$side == "left", tf$k0 == if (method == "FE") 3 else 2,
            abs(as.numeric(coef(tf)) - expected[[method]]) < 1e-6)
  cat(method, "unequal SEs: k0", tf$k0, "estimate", format(coef(tf), digits = 16), "\n")
}
cat("All equal-SE refusals, explicit-side estimates and unequal-SE checks passed.\n")
