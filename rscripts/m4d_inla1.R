## meta4diag 2.1.1 with a real INLA fit (only runs where INLA + meta4diag are installed)
cat(R.version.string, "\n"); print(.libPaths())
for (p in c("F:/claude-temp/dtabench/lib", "F:/claude-temp/dtabench/Rlib", "F:/claude-temp/dtabench/library", "F:/claude-temp/rlib", "F:/claude-temp/lib"))
  if (dir.exists(p)) .libPaths(c(.libPaths(), p))
cand <- unique(c(.libPaths(), Sys.glob("F:/claude-temp/*/lib"), Sys.glob("F:/claude-temp/*/*lib*"), Sys.glob("C:/Users/*/AppData/Local/R/win-library/*"), Sys.glob("C:/Program Files/R/R-*/library")))
hit <- cand[file.exists(file.path(cand, "INLA"))]; cat("library folders holding INLA:", hit, "\n"); cat("holding meta4diag:", cand[file.exists(file.path(cand, "meta4diag"))], "\n")
.libPaths(unique(c(.libPaths(), hit, cand[file.exists(file.path(cand, "meta4diag"))])))
ok <- tryCatch({ suppressWarnings(suppressMessages({library(INLA); library(meta4diag)})); TRUE }, error = function(e) { cat("LOAD ERROR:", conditionMessage(e), "\n"); FALSE })
if (!ok) { cat("INLA / meta4diag not available here: nothing run\n"); quit(save = "no") }
cat("meta4diag", as.character(packageVersion("meta4diag")), " INLA", as.character(packageVersion("INLA")), "\n")
set.seed(1)
sim <- function(k, se, sp) { n1 <- sample(60:150, k, TRUE); n0 <- sample(80:200, k, TRUE)
  s <- plogis(qlogis(se) + rnorm(k, 0, .3)); p <- plogis(qlogis(sp) + rnorm(k, 0, .3))
  TP <- rbinom(k, n1, s); TN <- rbinom(k, n0, p); data.frame(TP = TP, FN = n1 - TP, FP = n0 - TN, TN = TN) }
pooled <- function(d) round(c(Se = sum(d$TP)/sum(d$TP + d$FN), Sp = sum(d$TN)/sum(d$TN + d$FP)), 3)
tryc <- function(expr) tryCatch(expr, error = function(e) { cat("ERROR:", conditionMessage(e), "\n"); NULL })
show <- function(f) if (!is.null(f)) { print(round(f$summary.expected.logit.accuracy[, c("mean", "0.5quant")], 3)); print(round(f$summary.summarized.statistics[, c("mean", "0.5quant")], 3)) }

cat("\n== A. levels CT (Se .60, Sp .90) and PET/CT (Se .90, Sp .70)\n")
a <- sim(10, .60, .90); b <- sim(10, .90, .70); d <- rbind(cbind(a, test = "CT"), cbind(b, test = "PET/CT"))
cat("raw pooled CT:", pooled(a), "  raw pooled PET/CT:", pooled(b), "\n")
show(tryc(meta4diag(d, modality = "test")))
cat("same data, level renamed PETCT (control):\n"); d2 <- d; d2$test[d2$test == "PET/CT"] <- "PETCT"; show(tryc(meta4diag(d2, modality = "test")))

cat("\n== B. levels PET and PET-CT (register row 01)\n")
d3 <- d; d3$test <- rep(c("PET", "PET-CT"), each = 10); show(tryc(meta4diag(d3, modality = "test")))

cat("\n== C. one binary covariate; the same column under three names\n")
dd <- rbind(cbind(sim(10, .60, .90), z = 0), cbind(sim(10, .85, .80), z = 1)); dd <- dd[sample(20), ]
for (nm in c("z", "multicentre", "num_readers", "betablocker", "mu")) { d4 <- dd; names(d4)[5] <- nm
  cat("\ncovariate column called", nm, ":\n"); f <- tryc(meta4diag(d4, covariates = nm))
  if (!is.null(f)) { print(round(f$summary.fixed[, c("mean", "0.5quant")], 3)); s <- f$summary.expected.logit.accuracy[, "mean"]; cat("study-level expected logit Se (first 6):", round(s[1:6], 3), "\n   logit Sp (first 6):", round(s[21:26], 3), "\n   z =", d4[[nm]][1:6], "\n") } }

cat("\n== D. factor covariate with levels high/low/mid\n")
d5 <- dd; d5$z <- factor(sample(c("low", "mid", "high"), 20, TRUE)); f <- tryc(meta4diag(d5, covariates = "z")); if (!is.null(f)) print(round(f$summary.fixed[, c("mean", "0.5quant")], 3))
cat("\n== E. level names with a space\n"); d6 <- d; d6$test <- rep(c("CT", "CT angiography"), each = 10); invisible(tryc(meta4diag(d6, modality = "test")))
cat("\n== F. one study with no diseased participants (TP = FN = 0)\n"); d7 <- a; d7$TP[3] <- 0; d7$FN[3] <- 0
f <- tryc(meta4diag(d7)); show(f); cat("without that study:\n"); show(tryc(meta4diag(d7[-3, ])))
cat("\n== G. unsupported link\n"); f <- tryc(meta4diag(a, link = "loglog")); if (!is.null(f)) print(class(f))
cat("\n== H. NA in modality\n"); d8 <- d; d8$test[4] <- NA; invisible(tryc(meta4diag(d8, modality = "test")))
