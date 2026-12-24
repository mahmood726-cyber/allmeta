# Prelude: native R uses installed packages; webR (cloud) sources clubSandwich 0.7.1 code.
if (file.exists("/host/rh/load_cs.R")) { source("/host/cse/sandwich/bread.R"); source("/host/rh/load_cs.R"); WEBR <- TRUE
} else { suppressPackageStartupMessages({library(clubSandwich); library(nlme)}); WEBR <- FALSE }
options(width=200, digits=7)
sg <- function(x, d=6) format(signif(as.numeric(x), d))
if (!WEBR) { cat("R", as.character(getRversion()), "clubSandwich", as.character(packageVersion("clubSandwich")), "\n") }
# reference: clubSandwich with matrix_power cut-off lowered from 1e-12 to 1e-300
mp_patched <- function(x, p, symmetric = TRUE, tol = -300) { eig <- eigen(x, symmetric = symmetric); val_p <- with(eig, ifelse(values > 10^tol, values^p, 0)); with(eig, vectors %*% (val_p * t(vectors))) }
with_patch <- function(expr) { ns <- if ("clubSandwich" %in% loadedNamespaces()) asNamespace("clubSandwich") else globalenv()
  old <- get("matrix_power", ns); if (!identical(ns, globalenv())) unlockBinding("matrix_power", ns); assign("matrix_power", mp_patched, ns)
  on.exit(assign("matrix_power", old, ns)); force(expr) }
ct <- function(...) { r <- tryCatch(as.data.frame(coef_test(..., test = "Satterthwaite")), error = function(e) { cat("  ERROR (coef_test Satterthwaite):", conditionMessage(e), "\n"); NULL })
  if (!is.null(r)) r$p_saddle <- tryCatch(coef_test(..., test = "saddlepoint")$p_saddle, error = function(e) NA_real_)
  r }
suppressPackageStartupMessages(library(metafor)); options(lifecycle_verbosity = "quiet")
cat("\n##### cse08: impute_covariance_matrix / pattern_covariance_matrix (superseded, still exported), findCluster.rma.mv #####\n")
tr <- function(lbl, expr) { r <- tryCatch(withCallingHandlers(expr, warning = function(w) { cat("   [warning]", gsub("\n", " | ", conditionMessage(w)), "\n"); invokeRestart("muffleWarning") }), error = function(e) { cat(lbl, "-> ERROR:", conditionMessage(e), "\n"); NULL }); invisible(r) }
d <- data.frame(study = c("S3", "S3", "S1", "S1", "S1", "S2", "S10", "S10"), vi = c(0.04, 0.09, 0.01, 0.04, 0.16, 0.25, 0.01, 0.01), r = c(0.9, 0.9, 0.1, 0.1, 0.1, 0.5, 0.3, 0.3), ti = c(1, 2, 1, 2, 4, 1, 1, 3), sg = c("a", "b", "a", "a", "b", "a", "a", "a"))
cat("data (studies in order of appearance S3, S1, S2, S10; r is a per-study correlation stored on every row):\n"); print(d)

cat("\n== A. return_list default depends on whether `cluster` is sorted\n")
V1 <- tr("unsorted", impute_covariance_matrix(d$vi, d$study, r = 0.5)); cat("unsorted cluster ->", class(V1)[1], if (is.matrix(V1)) paste(dim(V1), collapse = "x") else length(V1), "\n")
ds <- d[order(d$study), ]; V2 <- tr("sorted", impute_covariance_matrix(ds$vi, ds$study, r = 0.5)); cat("sorted cluster   ->", class(V2)[1], if (is.list(V2)) paste("of", length(V2), "blocks named", paste(names(V2), collapse = ",")) else "", "\n")
dn <- data.frame(study = c(2, 2, 10, 10, 1), vi = 0.1); V3 <- impute_covariance_matrix(dn$vi, dn$study, r = 0.5); cat("numeric cluster c(2,2,10,10,1) ->", class(V3)[1], "\n")
cat("a factor whose level order follows the data (factor(study, levels = unique(study))) counts as sorted -> ", class(impute_covariance_matrix(d$vi, factor(d$study, levels = unique(d$study)), r = 0.5))[1], "\n")

cat("\n== B. `r` given as a vector: which element goes to which study?\n")
cat("r per row (length 8), as stored in the data: off-diagonal correlations actually used, by study:\n")
Vr <- tr("r per row", impute_covariance_matrix(d$vi, d$study, r = d$r, return_list = FALSE)); Cr <- cov2cor(Vr)
for (s in unique(d$study)) { i <- which(d$study == s); if (length(i) > 1) cat(sprintf("  %s: intended r = %s, used r = %s\n", s, d$r[i[1]], sg(Cr[i[1], i[2]], 3))) }
cat("r per study in order of appearance (S3 = 0.9, S1 = 0.1, S2 = 0.5, S10 = 0.3):\n"); ru <- d$r[!duplicated(d$study)]
Vr2 <- impute_covariance_matrix(d$vi, d$study, r = ru, return_list = FALSE); Cr2 <- cov2cor(Vr2)
for (s in unique(d$study)) { i <- which(d$study == s); if (length(i) > 1) cat(sprintf("  %s: intended r = %s, used r = %s\n", s, d$r[i[1]], sg(Cr2[i[1], i[2]], 3))) }
cat("(the function assigns r[j] to the j-th LEVEL of as.factor(cluster): alphabetical S1, S10, S2, S3; rep_len() truncates or recycles silently)\n")
cat("r of length 3 for 4 studies (recycled without a message): used r by sorted study =", sapply(impute_covariance_matrix(d$vi, d$study, r = c(0.1, 0.2, 0.3), return_list = TRUE), function(m) if (nrow(m) > 1) sg(cov2cor(m)[1, 2], 3) else "-"), "\n")

cat("\n== C. smooth_vi = TRUE with a missing vi\n")
dna <- d; dna$vi[4] <- NA; Vs <- impute_covariance_matrix(dna$vi, dna$study, r = 0.5, smooth_vi = TRUE, return_list = FALSE); Vn <- impute_covariance_matrix(dna$vi, dna$study, r = 0.5, smooth_vi = FALSE, return_list = FALSE)
cat("vi with NA in row 4 (study S1: 0.01, NA, 0.16). diag(V) smooth_vi = FALSE:", sg(diag(Vn), 3), "\n                                                    diag(V) smooth_vi = TRUE: ", sg(diag(Vs), 3), "\n")
cat("-> the missing variance is silently replaced by the mean of the other variances in the study (0.085); an rma.mv fit then uses the row:\n")
dna$yi <- c(0.1, 0.3, 0.2, 0.5, 0.4, 0.0, 0.2, 0.3); f1 <- tr("rma.mv", suppressWarnings(rma.mv(yi, V = Vs, random = ~ 1 | study, data = dna))); f2 <- tr("rma.mv", suppressWarnings(rma.mv(yi, V = Vn, random = ~ 1 | study, data = dna)))
cat("k with smooth_vi = TRUE:", if (!is.null(f1)) f1$k else NA, "| k with smooth_vi = FALSE:", if (!is.null(f2)) f2$k else NA, "\n")

cat("\n== D. negative r, check_PD, subgroup, ar1 + ti\n")
tr("r = -0.8, 3 effects", impute_covariance_matrix(d$vi, d$study, r = -0.8)); cat("r = -0.8, check_PD = FALSE: no warning; eigenvalues of the S1 block:", sg(eigen(impute_covariance_matrix(ds$vi, ds$study, r = -0.8, check_PD = FALSE)$S1)$values, 3), "\n")
tr("r = 1", impute_covariance_matrix(d$vi, d$study, r = 1)); cat("r = 1 (singular blocks): min eigenvalue of S1 block", sg(min(eigen(impute_covariance_matrix(ds$vi, ds$study, r = 1, check_PD = FALSE)$S1)$values), 3), "\n")
tr("r = 1.5", impute_covariance_matrix(d$vi, d$study, r = 1.5))
Vsg <- impute_covariance_matrix(d$vi, d$study, r = 0.5, subgroup = d$sg, return_list = FALSE); cat("subgroup: S1 rows (a, a, b) correlation matrix:\n"); print(round(cov2cor(Vsg)[3:5, 3:5], 3))
dsg <- d; dsg$sg[4] <- NA; Vsg2 <- tr("subgroup NA", impute_covariance_matrix(dsg$vi, dsg$study, r = 0.5, subgroup = dsg$sg, return_list = FALSE)); cat("subgroup with NA in row 4: V[4,4] =", Vsg2[4, 4], " (variance itself becomes NA); check_PD gave no warning\n")
Va <- impute_covariance_matrix(d$vi, d$study, ti = d$ti, ar1 = 0.8, return_list = FALSE); cat("ar1 = 0.8, ti = (1,2,4) in S1: correlations", sg(cov2cor(Va)[3, 4], 4), sg(cov2cor(Va)[3, 5], 4), sg(cov2cor(Va)[4, 5], 4), " expected 0.8, 0.512, 0.64\n")
Vb <- impute_covariance_matrix(d$vi, d$study, r = 0.3, ti = d$ti, ar1 = 0.8, return_list = FALSE); cat("r = 0.3 + ar1 = 0.8: S1 (1,2):", sg(cov2cor(Vb)[3, 4], 4), " expected", 0.3 + 0.7 * 0.8, "\n")
tr("ar1 without ti", impute_covariance_matrix(d$vi, d$study, ar1 = 0.8)); tr("neither r nor ar1", impute_covariance_matrix(d$vi, d$study))
Vneg <- tr("ar1 negative", impute_covariance_matrix(d$vi, d$study, ti = c(1, 2.5, 1, 2, 4, 1, 1, 3), ar1 = -0.5, return_list = FALSE)); cat("ar1 = -0.5 with a non-integer time gap (1.5): V[1,2] =", Vneg[1, 2], "\n")
dti <- d; dti$ti[5] <- NA; Vt <- tr("ti NA", impute_covariance_matrix(dti$vi, dti$study, ti = dti$ti, ar1 = 0.8, return_list = FALSE)); cat("ti NA in row 5: V[5,5] =", Vt[5, 5], "(variance itself)\n")

cat("\n== E. pattern_covariance_matrix\n")
pl <- c("x", "y", "x", "y", "z", "x", "x", "y"); rp <- matrix(c(1, 0.6, 0.6, 1), 2, dimnames = list(c("x", "y"), c("x", "y")))
old <- options(lifecycle_verbosity = "warning"); tr("deprecation message", pattern_covariance_matrix(d$vi, d$study, pattern_level = pl, r_pattern = rp, r = 0.2, return_list = FALSE)); options(old)
Vp <- pattern_covariance_matrix(d$vi, d$study, pattern_level = pl, r_pattern = rp, r = 0.2, return_list = FALSE); cat("S1 rows (x, y, z): correlations", sg(cov2cor(Vp)[3, 4], 3), sg(cov2cor(Vp)[3, 5], 3), sg(cov2cor(Vp)[4, 5], 3), " expected 0.6, 0.2, 0.2\n")
rp2 <- matrix(c(0.9, 0.6, 0.6, 0.8), 2, dimnames = list(c("x", "y"), c("x", "y"))); pl2 <- c("x", "x", "x", "y", "y", "x", "x", "x")
Vp2 <- pattern_covariance_matrix(d$vi, d$study, pattern_level = pl2, r_pattern = rp2, return_list = FALSE); cat("two effects of the same level (x, x) in S3 with r_pattern[x,x] = 0.9: correlation", sg(cov2cor(Vp2)[1, 2], 3), "\n")
rp3 <- rp2; rp3["x", "y"] <- 0.6; rp3["y", "x"] <- 0.1; Vp3 <- tr("asym", pattern_covariance_matrix(d$vi, d$study, pattern_level = pl2, r_pattern = rp3, return_list = FALSE)); cat("asymmetric r_pattern (x,y = 0.6; y,x = 0.1) accepted without a message; V symmetric:", isSymmetric(unname(Vp3)), "\n")
tr("pattern_level NA", pattern_covariance_matrix(d$vi, d$study, pattern_level = c(NA, pl[-1]), r_pattern = rp, r = 0.2))

cat("\n== F. findCluster.rma.mv\n")
dat <- metadat::dat.konstantopoulos2011; dat$lab <- factor(rep(1:8, length.out = nrow(dat))); dat$inner <- factor(ave(seq_along(dat$district), dat$district, FUN = seq_along))
fc <- function(lbl, f) { r <- tryCatch(findCluster.rma.mv(f), error = function(e) paste("ERROR:", conditionMessage(e))); cat(sprintf("%-70s -> %s\n", lbl, if (is.character(r)) r else paste(nlevels(r), "clusters; identical to district:", isTRUE(all.equal(as.character(r), as.character(dat$district))), "| identical to lab:", isTRUE(all.equal(as.character(r), as.character(dat$lab)))))) }
fc("~ 1 | district/school", rma.mv(yi, vi, random = ~ 1 | district/school, data = dat))
fc("list(~ 1 | district, ~ 1 | lab) crossed, lab has fewer levels", suppressWarnings(rma.mv(yi, vi, random = list(~ 1 | district, ~ 1 | lab), data = dat)))
fc("~ inner | district (struct = 'CS')", suppressWarnings(rma.mv(yi, vi, random = ~ inner | district, data = dat)))
dat$half <- factor(as.integer(dat$district) %% 2); dat$sch <- interaction(dat$district, dat$school, drop = TRUE)
fc("list(~ inner | district, ~ 1 | half): half is coarser and nests district", suppressWarnings(rma.mv(yi, vi, random = list(~ inner | district, ~ 1 | half), data = dat)))
fc("list(~ 1 | sch, ~ inner | district): outer has fewer levels than sch", suppressWarnings(rma.mv(yi, vi, random = list(~ 1 | sch, ~ inner | district), data = dat)))
fc("list(~ school | district, ~ 1 | lab): crossed with an inner|outer term", suppressWarnings(rma.mv(yi, vi, random = list(~ school | district, ~ 1 | lab), data = dat)))
f0 <- rma.mv(yi, vi, data = dat); fc("no random effects", f0)
f_x <- suppressWarnings(rma.mv(yi, vi, random = list(~ 1 | district, ~ 1 | lab), data = dat)); r <- tryCatch(as.data.frame(coef_test(f_x, vcov = "CR2", cluster = dat$district)), error = function(e) paste("ERROR:", conditionMessage(e))); cat("crossed model with cluster = district given by the user ->", if (is.character(r)) r else "returned a result", "\n")
cat("two terms with the SAME number of levels, one crossed (which.min picks the first):\n"); dat$lab11 <- factor(rep(1:11, length.out = nrow(dat)))
fc("list(~ 1 | lab11, ~ 1 | district) (both 11 levels, crossed)", suppressWarnings(rma.mv(yi, vi, random = list(~ 1 | lab11, ~ 1 | district), data = dat)))
