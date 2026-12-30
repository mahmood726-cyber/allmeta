# P68: generate the pre-registered inputs (PREREG 3.1 / 3.2). Deterministic, seed 20261201.
# Rscript --vanilla R/gen_inputs.R [--check]   (--check: regenerate into a temp dir and compare with the manifest)
args <- commandArgs(trailingOnly = TRUE)
root <- normalizePath(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))), ".."))
check <- "--check" %in% args
outdir <- if (check) file.path(tempdir(), "p68_inputs") else file.path(root, "inputs")
dir.create(outdir, showWarnings = FALSE, recursive = TRUE)

wfit <- function(y, x, se) lm(y ~ x, weights = 1 / se^2)
fmt <- function(y, se) sprintf("%.17g, %.17g", y, se)
cfg <- list()
put <- function(id, lines, alpha = "0.10", tf = "L0", kind = "grid", extra = list()) {
  writeLines(lines, file.path(outdir, paste0(id, ".txt")), useBytes = TRUE)
  cfg[[length(cfg) + 1]] <<- c(list(id = id, kind = kind, alpha = alpha, tf = tf), extra)
}

set.seed(20261201)
base <- list()
for (k in c(3, 5, 10, 30)) for (P in c("moderate", "wide")) {
  se <- if (P == "moderate") runif(k, 0.05, 0.25) else exp(runif(k, log(0.02), log(0.80)))
  e <- rnorm(k, 0, se)
  y0 <- 1.5 * se + e
  f <- wfit(y0, se, se)
  a0 <- unname(coef(f)[1]); s0 <- unname(summary(f)$coefficients[1, "Std. Error"])
  base[[paste(k, P)]] <- list(k = k, P = P, se = se, u = y0 - a0, s0 = s0)
}
for (b in base) for (R in c("weak", "below", "above", "strong", "opposite")) for (S in c("+", "-")) for (alpha in c(0.05, 0.10)) {
  k <- b$k; se <- b$se; w <- 1 / se^2
  pR <- switch(R, weak = 0.40, below = 0.8 * alpha, above = 1.25 * alpha, strong = 0.001, opposite = NA)
  b0 <- if (R == "opposite") -qt(0.80, k - 2) * b$s0 else qt(1 - pR, k - 2) * b$s0
  m0 <- sum(w * (b$u + b0)) / sum(w)
  c <- max(0, (0.05 - m0) / (sum(w * se) / sum(w)))
  y <- b$u + b0 + c * se
  if (S == "-") y <- -y
  id <- sprintf("G_k%02d_%s_%s_%s_a%03d", k, substr(b$P, 1, 3), R, ifelse(S == "+", "pos", "neg"), round(alpha * 100))
  put(id, fmt(y, se), alpha = sprintf("%.2f", alpha), tf = if (alpha == 0.10) "L0" else "R0",
      extra = list(k = k, P = b$P, regime = R, sign = S, target_p = ifelse(is.na(pR), "", format(pR))))
}
# worked examples
demo <- matrix(c(0.18,0.12, 0.22,0.08, 0.30,0.14, 0.27,0.09, 0.15,0.07, 0.45,0.18, 0.10,0.06, 0.35,0.16, 0.22,0.10, 0.40,0.20), ncol = 2, byrow = TRUE)
put("W_demo", sprintf("%s, %s", format(demo[, 1]), format(demo[, 2])) |> trimws(), kind = "worked")
tiny <- read.csv(file.path(root, "app/pet-peese/tests/fixtures/petpeese-tiny.csv"))
put("W_tiny", sprintf("%s, %s", tiny$yi, tiny$sei), kind = "worked")
# boundary set (block D)
put("D1", c("0.2, 0.1", "0.3, 0.2"), kind = "boundary")
put("D2", c("0.10, 0.10", "0.1, 0", "0.25, 0.15", "0.2, -0.1", "0.05, 0.08", "abc, 0.1", "0.30, 0.20", "0.12, 0.12"), kind = "boundary")
put("D3", fmt(c(0.1, 0.2, 0.15, 0.3, 0.05), rep(0.1, 5)), kind = "boundary")
put("D4", fmt(c(0.1, 0.2, 0.15, 0.3, 0.05), 0.1 * (1 + (1:5) * 1e-9)), kind = "boundary")
put("D5", fmt(c(0.1, 0.2, 0.15, 0.3, 0.05), 0.1 * (1 + (1:5) * 1e-4)), kind = "boundary")
se6 <- c(0.05, 0.1, 0.15, 0.2, 0.3); put("D6", fmt(0.1 + 2 * se6, se6), kind = "boundary")
put("D7", c("0,20 0,10", "0,10 0,05", "0,30 0,15", "0,25 0,12", "0,05 0,08"), kind = "boundary")
put("D8", c("0.10, 0.10", "0.25, 0.15", "0.05, 0.08", "0.30, 0.20", "0.12, 0.12"), alpha = "0", kind = "boundary")
put("D9", c("0.10, 0.10", "0.25, 0.15", "0.05, 0.08", "0.30, 0.20", "0.12, 0.12"), alpha = "5", kind = "boundary")

cols <- c("id", "kind", "alpha", "tf", "k", "P", "regime", "sign", "target_p")
tab <- do.call(rbind, lapply(cfg, function(x) { v <- sapply(cols, function(c) if (is.null(x[[c]])) "" else as.character(x[[c]])); as.data.frame(as.list(v)) }))
write.csv(tab, file.path(outdir, "configs.csv"), row.names = FALSE)
files <- c("configs.csv", paste0(tab$id, ".txt"))
sha <- unname(tools::sha256sum(file.path(outdir, files)))
man <- data.frame(file = files, sha256 = sha)
mf <- file.path(root, "expected/inputs_manifest.csv")
if (check) {
  old <- read.csv(mf)
  ok <- identical(old$file, man$file) && identical(old$sha256, man$sha256)
  cat(if (ok) "[ok]" else "[FAIL]", "inputs regenerate identically:", nrow(man), "files\n")
  if (!ok) quit(status = 1)
} else {
  write.csv(man, mf, row.names = FALSE)
  cat("wrote", nrow(tab), "configurations (", sum(tab$kind == "grid"), "grid,", sum(tab$kind == "worked"), "worked,",
      sum(tab$kind == "boundary"), "boundary )\n")
}
