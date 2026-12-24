## Part 2: reproduce register rows D1-D8 (diagmeta 0.5-1)
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
suppressPackageStartupMessages(library(diagmeta))
PK <- "diagmeta"
srcd <- function(f, pat) { L <- readLines(file.path(SRC, "diagmeta/R", f)); i <- grep(pat, L, fixed = TRUE)[1]; sprintf("%s:%d", f, i) }
data(Schneider2017, package = "diagmeta")
S <- Schneider2017
cat("rows", nrow(S), "studies", length(unique(S$study_id)), "\n")
fit0 <- diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = S, silent = TRUE)
print(fit0)

## D1 NA in one count
S1 <- S; S1$tpos[3] <- NA
e1 <- try_(diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = S1))
rec("D1", PK, "code", "a single NA count aborts the fit with '0 (non-NA) cases'", if (is_err(e1)) "reproduced" else "not reproduced", as.character(unclass(e1))[1], "fit with the row dropped or a clear error", "set tpos[3] <- NA in Schneider2017", "")

## D2 w vs wa
rec("D2", PK, "code", "warning handler in saveIterate refers to `w` where the argument is `wa`", "partly", srcd("diagmeta.R", "warning(w$message)"), "warning(wa$message)",
    "line reference in source; handler is `warning = function(wa)` in the g-iteration branch", "wrong object is used (reproduced by reading). Not triggered by any data here. The register says it would fail with object w not found; that is not so: `w` (the weight vector) is in scope from diagmeta(), so the failure would be a different error (see package_value, evaluated with a numeric w in scope)")
## check the scoping claim exactly
L <- readLines(file.path(SRC, "diagmeta/R/diagmeta.R"))
wdef <- grep("^  *w <-|^  w <-", L)[1]
cat("first assignment of w at diagmeta.R line", wdef, "; saveIterate defined at line", grep("saveIterate <- function", L)[1], "\n")
test_w <- tryCatch({ w <- c(1, 2); (function(wa) w$message)(simpleWarning("x")) }, error = function(e) conditionMessage(e))
cat("what `w$message` does when w is the weight vector:", test_w, "\n")
REG$package_value[REG$id == "D2"] <- paste(test_w, "(evaluated with a numeric w in scope)")

## D3 lambda bounds
for (lam in c(0.9, 1.5, 0.99)) { r <- try_(suppressWarnings(diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = S, lambda = lam))); cat("lambda", lam, ":", if (is_err(r)) unclass(r) else paste("optcut", r$optcut), "\n") }
r9 <- try_(suppressWarnings(diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = S, lambda = 0.9)))
r15 <- try_(suppressWarnings(diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = S, lambda = 1.5)))
o9 <- if (is_err(r9)) as.character(unclass(r9)) else r9$optcut; o15 <- if (is_err(r15)) as.character(unclass(r15)) else r15$optcut
## independent: for the logistic pair the weighted-cutoff fixed point can be solved directly: lambda*F1(x) = (1-lambda)*(1-F0(x))... derive weights: maximise lambda*Sens+(1-lambda)*Spec
d <- fit0$dist
obj <- function(x, lam) lam * (1 - plogis((x - d$mean1) / d$sd1)) + (1 - lam) * plogis((x - d$mean0) / d$sd0)
ref9 <- optimize(function(x) -obj(x, 0.9), c(d$mean0 - 5 * d$sd0, d$mean1 + 5 * d$sd1))$minimum
rec("D3", PK, "code", "lambda has no upper bound: 1.5 accepted and returns NA; valid lambda=0.9 also returned NA",
    if (is.na(o15) || is_err(r15)) "reproduced" else "not reproduced", c(lambda1.5 = o15, lambda0.9 = o9), c(lambda0.9_direct_optimum = ref9),
    "maximised lambda*Sens + (1-lambda)*Spec under the fitted logistic distributions with optimize() (my own derivation of the objective from the docs: 'lambda * sensitivity + (1 - lambda) * specificity')",
    paste("chknumeric(lambda, min = 0, length = 1) has no max:", srcd("diagmeta.R", "chknumeric(lambda, min = 0, length = 1)"), "; if lambda=0.9 is NA here, see value; the register says it was NA"))

## D4 message text
rec("D4", PK, "code", "non-convergence message recommends distribution = 'normal' (argument is distr)", "by reading", srcd("diagmeta.R", "Consider using argument distribution"), "distr = \"normal\"", "grep source", "formals(diagmeta) has no 'distribution' argument: " %+% paste("distribution" %in% names(formals(diagmeta))))

## D5 ipd2diag
set.seed(5)
ipd <- data.frame(studlab = rep(c("A", "B", "C"), each = 40), value = c(rnorm(40, 10, 3), rnorm(40, 20, 4), rnorm(40, 30, 5)), status = rep(c(0, 1), 60))
ipd$value[ipd$status == 1] <- ipd$value[ipd$status == 1] + 5
dd <- ipd2diag(ipd$studlab, ipd$value, ipd$status)
empty <- with(dd, (TP + FP == 0) | (FN + TN == 0))
rec("D5", PK, "code", "ipd2diag applies every observed value as a cutoff to every study; many rows have an empty test-positive or test-negative group",
    "reproduced", paste(sum(empty), "of", nrow(dd), "rows with an empty positive or negative group"), "cutoffs restricted to each study's own range (or at least dropped when degenerate)", "constructed three studies with disjoint value ranges; counted degenerate rows (the register's 119/183 refers to its own test data)", paste("code:", srcd("IPD2diag.R", "cutoffs <- unique(value)")))

## D6 within-study variance
N0 <- S$fpos + S$tneg; N1 <- S$tpos + S$fneg; inc <- 0.5
w0 <- (S$tneg + inc) * (S$fpos + inc) / (N0 + 2 * inc); w1 <- (S$tpos + inc) * (S$fneg + inc) / (N1 + 2 * inc)
k <- length(unique(paste(S$author, S$year)))
v_pkg <- fit0$var.nondiseased; v_chk <- k / sum(w0); v_rowmean <- length(w0) / sum(w0)
rec("D6", PK, "code", "within-study variance is k/sum(weights) with k studies but the sum over all study-cutoff rows: ~5x smaller than a mean of per-row variances",
    "partly", c(package = v_pkg, k_over_sumw = v_chk, rows_over_sumw = v_rowmean, ratio = v_rowmean / v_pkg), c(k = k, rows = length(w0)),
    "recomputed k/sum(w0.iv) (= package value) and rows/sum(w0.iv) (harmonic-type mean of per-row variances). Whether k/sum(w) is intended could not be checked against the paper (not available here); this is a query, as the register says",
    paste("code:", srcd("diagmeta.R", "var.nondiseased <- k / sum(w0.iv)")))

## D7 V unused
Lc <- readLines(file.path(SRC, "diagmeta/R/diagmeta.R")); uses <- grep("\\bV\\b", Lc)
rec("D7", PK, "code", "V <- cov(varcor) takes the covariance of a covariance matrix and is never used", if (length(uses) == 1) "reproduced" else "partly", paste("lines mentioning V:", paste(uses, collapse = ",")), "one assignment, no use",
    "grep of \\bV\\b in diagmeta.R", srcd("diagmeta.R", "V <- cov(slme1$varcor$Study)"))

## D8a intervals omit between-study variances
rec("D8a", PK, "methodology", "intervals for sens, spec and the curve leave out the between-study variances", "by reading", srcd("diagmeta-internal.R", "se.y <- sqrt(var.alpha + x^2 * var.beta + 2 * x * cov.alpha.beta + var.group)"), "se including random-effect variances (a prediction interval)",
    "ciRegr uses fixed-effect covariance plus var.group only; no Psi terms. Interpretation: it is a confidence interval for the mean curve, not a prediction interval; whether that omission is a defect depends on intent", "label as methodology")
## D8b AUC interval
rec("D8b", PK, "methodology", "AUC 'interval' is the area under the pointwise bands, not an interval for the AUC", "by reading", srcd("diagmeta.R", "AUCSens.lower <- trapz(Spec, lowerSens)"), "interval from the sampling distribution of the AUC (delta method / simulation)",
    "trapz of the lower and upper pointwise bands", paste("values: AUC", round(fit0$AUC, 4), "[", round(fit0$AUCSens.lower, 4), ",", round(fit0$AUCSens.upper, 4), "]"))
## D8c optcut interval
rec("D8c", PK, "methodology", "logistic model gives no interval for the optimal cutoff", if (is.na(fit0$lower.optcut)) "reproduced" else "not reproduced", c(optcut = fit0$optcut, lower = fit0$lower.optcut, upper = fit0$upper.optcut), "finite limits",
    "printed fit; var.optcut <- NA for logistic", srcd("diagmeta.R", "var.optcut <- NA"))
## D8d 0.5 everywhere
tab <- data.frame(TP = 10, FN = 5, FP = 4, TN = 21)
sens_raw <- 10 / 15; sens_pkg <- 1 - (5 + 0.5) / (15 + 1)
rec("D8d", PK, "methodology", "0.5 added to every cell regardless of zeros", "reproduced", c(pkg_Sens = sens_pkg, raw_Sens = sens_raw), c("incr=0.5 default applies to every row"),
    "formula Sens = 1-(FN+incr)/(N1+2*incr) used for all rows including those with no zero cell", paste("code:", srcd("diagmeta.R", "Sens = 1 - (FN + incr) / (N1 + 2 * incr)"), "- the user can set incr=0, but the default always corrects"))
write.csv(REG, file.path(BENCH, "results", "register_repro_diagmeta.csv"), row.names = FALSE)
cat("DONE diagmeta rows:", nrow(REG), "\n")
