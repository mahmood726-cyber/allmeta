# Lane C (source audit) candidate defects: reproduction script. Run with:  Rscript <this file>
# Results go to _dtabench/results/cloud_candidates_<pkg>.csv (repo root is found from the script
# path, or set DTABENCH_ROOT). Every candidate block is wrapped in tryCatch and prints one line:
#   CANDIDATE <id>: REPRODUCED | NOT REPRODUCED | ERROR | SKIPPED   package=<..> reference=<..> note
# ERROR   = the snippet itself failed (package call or snippet bug); nothing is claimed.
# SKIPPED = a prerequisite (package, INLA, earlier shared fit) is missing.
.lc <- new.env()
.lc$rows <- list()
.lc$root <- (function() {
  r <- Sys.getenv("DTABENCH_ROOT", "")
  if (nzchar(r)) return(normalizePath(r))
  a <- commandArgs(FALSE); f <- sub("^--file=", "", a[grep("^--file=", a)])
  if (length(f) == 1 && file.exists(f)) return(normalizePath(file.path(dirname(f), "..", "..")))
  normalizePath(".")
})()
.fmt <- function(x) {
  if (is.null(x)) return("NULL")
  if (is.numeric(x)) return(paste(signif(x, 6), collapse = " "))
  paste(as.character(x), collapse = " ")
}
report <- function(id, status, pkg = NA, ref = NA, note = "") {
  note <- gsub("[\r\n]+", " ", note)
  cat(sprintf("CANDIDATE %s: %s   package=[%s] reference=[%s] %s\n", id, status, .fmt(pkg), .fmt(ref), note))
  .lc$rows[[length(.lc$rows) + 1]] <- data.frame(id = id, status = status, package_value = .fmt(pkg),
    reference_value = .fmt(ref), note = note, stringsAsFactors = FALSE)
  invisible(NULL)
}
cand <- function(id, expr) {
  tryCatch(expr, error = function(e) report(id, "ERROR", NA, NA, paste("snippet error:", conditionMessage(e))))
  invisible(NULL)
}
verdict <- function(cond) if (isTRUE(cond)) "REPRODUCED" else "NOT REPRODUCED"
write_results <- function(pkg) {
  out <- file.path(.lc$root, "_dtabench", "results")
  dir.create(out, recursive = TRUE, showWarnings = FALSE)
  f <- file.path(out, sprintf("cloud_candidates_%s.csv", pkg))
  df <- if (length(.lc$rows)) do.call(rbind, .lc$rows) else
    data.frame(id = character(), status = character(), package_value = character(), reference_value = character(), note = character())
  write.csv(df, f, row.names = FALSE)
  cat("results written to", f, "\n")
  print(table(df$status))
}

# ---------------------------------------------------------------------------------------------
# meta4diag 2.1.1 candidates (lane C source audit). Line numbers refer to meta4diag_2.1.1/R/<file>.
# Part 1 needs only meta4diag (hand-made objects passed to AUC, static checks).
# Part 2 needs INLA; every block there reports SKIPPED if INLA cannot be loaded.
# ---------------------------------------------------------------------------------------------
ids_all <- sprintf("C-m4d-%d", 1:10)
if (!requireNamespace("meta4diag", quietly = TRUE)) {
  for (i in ids_all) report(i, "SKIPPED", NA, NA, "package meta4diag not installed")
} else {
cat("meta4diag version", as.character(packageVersion("meta4diag")), "\n")
have_inla <- requireNamespace("INLA", quietly = TRUE) &&
  isTRUE(tryCatch({ suppressWarnings(suppressMessages(library(INLA))); TRUE }, error = function(e) FALSE))
if (!have_inla) message("INLA is not installed or cannot be loaded: all blocks that fit a model are SKIPPED.")
suppressWarnings(suppressMessages(library(meta4diag)))
auc_m4d <- getFromNamespace("AUC.meta4diag", "meta4diag")
skip_inla <- function(id) report(id, "SKIPPED", NA, NA, "INLA not available")

# hand-made object with exactly the fields AUC.meta4diag reads (AUC.R:10-22, 142-146), no samples
mock <- function(mu, nu, v1, v2, rho, model.type) {
  nf <- list(c("Se", "Sp"), c("Se", "1-Sp"), c("1-Se", "Sp"), c("1-Se", "1-Sp"))[[model.type]]
  se <- matrix(c(mu, nu, mu, nu), 2, 2, dimnames = list(paste0("mean(logit.", nf, ")"), c("mean", "0.5quant")))
  hy <- matrix(rep(c(v1, v2, rho), 2), 3, 2, dimnames = list(c("var_phi", "var_psi", "rho"), c("mean", "0.5quant")))
  structure(list(data = data.frame(tp = 1:3, m = "a"), names.fitted = nf,
                 summary.expected.logit.accuracy = se, summary.hyperpar = hy,
                 misc = list(link = "logit", linkfunc = function(x) log(x / (1 - x)),
                             inv.linkfunc = function(x) exp(x) / (1 + exp(x)),          # as runModel.R:160
                             quantiles = c(0.025, 0.5, 0.975), modality.name = "m", covariates.flag = FALSE,
                             modality.flag = FALSE, model.type = model.type, sample.flag = FALSE)),
            class = "meta4diag")
}
trap <- function(x, y) sum(diff(x) * (y[-1] + y[-length(y)]) / 2)

# simulated data: logit Se ~ N(mu, v1), logit Sp ~ N(nu, v2), correlation rho
sim_dta <- function(I, mu, nu, v1, v2, rho, seed, n1 = 120, n0 = 180) {
  set.seed(seed)
  z1 <- rnorm(I); z2 <- rho * z1 + sqrt(1 - rho^2) * rnorm(I)
  se <- plogis(mu + sqrt(v1) * z1); sp <- plogis(nu + sqrt(v2) * z2)
  TP <- rbinom(I, n1, se); TN <- rbinom(I, n0, sp)
  data.frame(studynames = paste0("s", 1:I), TP = TP, FN = n1 - TP, FP = n0 - TN, TN = TN, stringsAsFactors = FALSE)
}

# ---- C-m4d-1: AUC() = 1 - AUC for model.type 3 and 4 -------------------------------------------
# AUC.R integrates inv.g(fitted 1) over inv.g(fitted 2) (AUC.R:66, 138, 187, 242, 316, 375). For
# model.type 3 and 4 fitted 1 is 1-Se, so the result is the area under 1-Se = 1 - AUC. The same data
# described with model.type 1 and 3 must give the same AUC.
cand("C-m4d-1", {
  mu <- qlogis(0.8); nu <- qlogis(0.9); v1 <- 0.6; v2 <- 0.4; rho <- -0.4
  ref <- integrate(function(s) plogis(mu + rho * sqrt(v1 / v2) * (qlogis(s) - nu)), 0, 1, rel.tol = 1e-9)$value
  a1 <- auc_m4d(mock(mu, nu, v1, v2, rho, 1), sroc.type = 1)
  a2 <- auc_m4d(mock(mu, -nu, v1, v2, -rho, 2), sroc.type = 1)      # same bivariate normal, written for (Se, 1-Sp)
  a3 <- auc_m4d(mock(-mu, nu, v1, v2, -rho, 3), sroc.type = 1)      # (1-Se, Sp)
  a4 <- auc_m4d(mock(-mu, -nu, v1, v2, rho, 4), sroc.type = 1)      # (1-Se, 1-Sp)
  note <- sprintf("hand-made objects, same bivariate normal expressed in the four parametrisations; AUC() for model.type 1,2,3,4 = %s; reference AUC %.5f by integrate().", .fmt(c(a1, a2, a3, a4)), ref)
  ok <- abs(a1 - ref) < 0.005 && abs(a3 - (1 - ref)) < 0.005 && abs(a4 - (1 - ref)) < 0.005
  if (have_inla) {
    d <- sim_dta(20, qlogis(0.8), qlogis(0.9), 0.5, 0.4, -0.4, 5101)
    f1 <- meta4diag(d, model.type = 1); f3 <- meta4diag(d, model.type = 3); f4 <- meta4diag(d, model.type = 4)
    b <- c(auc_m4d(f1), auc_m4d(f3), auc_m4d(f4))
    note <- paste(note, sprintf("INLA fits of one simulated data set (20 studies): AUC() with model.type 1, 3, 4 = %s.", .fmt(b)))
    ok <- ok && abs(b[1] + b[2] - 1) < 0.03 && abs(b[1] - b[2]) > 0.3
  } else note <- paste(note, "INLA not available: fitted-model part not run.")
  report("C-m4d-1", verdict(ok), pkg = c(a3, a4), ref = c(ref, ref), note = note)
})

# ---- C-m4d-9: AUC area cut off when exp() overflows --------------------------------------------
# inv.linkfunc is exp(x)/(1+exp(x)) (runModel.R:160) = NaN for x > 709.78. AUC.R:182-186 drops the
# NaN points, which removes the part of the curve where Se = 1, so the area is too small. Happens for
# steep SROC lines (sroc.type 4 has slope 1/rho * sqrt(var1/var2)).
cand("C-m4d-9", {
  mu <- 1.4; nu <- 2.2; v1 <- 0.6; v2 <- 0.4; rho <- -0.005
  a <- auc_m4d(mock(mu, nu, v1, v2, rho, 1), sroc.type = 4)
  gx <- seq(-10, 10, by = 0.01)
  ref <- trap(plogis(gx), plogis(mu + 1 / rho * sqrt(v1 / v2) * (gx - nu)))
  nn <- sum(is.nan(exp(mu + 1 / rho * sqrt(v1 / v2) * (gx - nu)) / (1 + exp(mu + 1 / rho * sqrt(v1 / v2) * (gx - nu)))))
  report("C-m4d-9", verdict(abs(a - ref) > 0.02), pkg = a, ref = ref,
         note = sprintf("hand-made object, rho = -0.005, sroc.type = 4; reference = same trapezoid rule with plogis(); %d of %d grid points are NaN in the package's inverse link", nn, length(gx)))
})

# ---- C-m4d-4: wishart.par is not passed on ------------------------------------------------------
# meta4diag() has the argument wishart.par (meta4diag.R:4) but calls makePriors() without it
# (meta4diag.R:67-68), so the inverse-Wishart prior always has the default parameters c(4,1,1,0).
cand("C-m4d-4", {
  src <- paste(deparse(body(meta4diag::meta4diag)), collapse = "\n")
  used_in_body <- grepl("wishart.par", src, fixed = TRUE)
  has_formal <- "wishart.par" %in% names(formals(meta4diag::meta4diag))
  note <- sprintf("static: wishart.par is a formal argument: %s; it occurs in the function body: %s.", has_formal, used_in_body)
  ok <- has_formal && !used_in_body; pk <- NA
  if (have_inla) {
    d <- sim_dta(15, 1.2, 2, 0.5, 0.4, -0.3, 5104)
    fa <- meta4diag(d, var.prior = "invwishart")
    fb <- meta4diag(d, var.prior = "invwishart", wishart.par = c(30, 20, 20, 0.5))
    pk <- fb$misc$wishart.par
    same <- isTRUE(all.equal(fa$summary.hyperpar, fb$summary.hyperpar, tolerance = 1e-6))
    note <- paste(note, sprintf("INLA: posterior of the variance parameters identical for default and wishart.par = c(30,20,20,0.5): %s (posterior median var1 %s vs %s).",
                                same, .fmt(fa$summary.hyperpar[1, "0.5quant"]), .fmt(fb$summary.hyperpar[1, "0.5quant"])))
    ok <- ok && same
  } else note <- paste(note, "INLA not available: fit comparison not run.")
  report("C-m4d-4", verdict(ok), pkg = pk, ref = c(30, 20, 20, 0.5), note = note)
})

if (!have_inla) { for (i in c(2, 3, 10, 5, 6, 7, 8)) skip_inla(sprintf("C-m4d-%d", i)) } else {

# ---- C-m4d-2: posterior samples of precisions used as variances --------------------------------
# makeObject.R:473-479 stores inla.posterior.sample()$hyperpar (precisions) under the row names
# var_phi / var_psi; AUC.R:253-254 and 328-329 use those rows as variances, while the point estimate
# uses summary.hyperpar (variances). True variances here: 0.25 and 0.16 (precisions 4 and 6.25).
cand("C-m4d-2", {
  d <- sim_dta(30, 1.2, 2, 0.25, 0.16, -0.5, 5102, n1 = 400, n0 = 400)
  f <- meta4diag(d, nsample = 2000, seed = 1L)
  sm <- apply(f$samples.hyperpar[1:2, ], 1, median)
  vs <- f$summary.hyperpar[1:2, "0.5quant"]
  ok <- all(abs(log(sm * vs)) < 0.35) && all(abs(log(sm / vs)) > 1)
  au <- tryCatch({ a <- auc_m4d(f, sroc.type = 2); paste(names(a), signif(a, 4), sep = "=", collapse = " ") }, error = function(e) paste("AUC error:", conditionMessage(e)))
  report("C-m4d-2", verdict(ok), pkg = sm, ref = vs,
         note = sprintf("median of samples.hyperpar rows 'var_phi','var_psi' vs posterior median variances from summary.hyperpar; product sample*variance = %s (1 means the samples are precisions). AUC(sroc.type=2) point estimate (variances) and summary of the sampled AUCs (precisions used as variances): %s",
                        .fmt(sm * vs), au))
})

# ---- C-m4d-3: modality level that is a prefix of another level ---------------------------------
# runModel.R:73-74 picks the fixed effects for a level with agrep(paste("mu.", level), varnames,
# max.distance = 0), a substring match: for levels "CT" and "CTA" the summary for "CT" is the linear
# combination mu.CT + mu.CTA. Truth: Se 0.60 (CT), 0.90 (CTA).
cand("C-m4d-3", {
  dA <- sim_dta(12, qlogis(0.6), qlogis(0.9), 0.1, 0.1, 0, 5103); dA$test <- "CT"
  dB <- sim_dta(12, qlogis(0.9), qlogis(0.8), 0.1, 0.1, 0, 5113); dB$test <- "CTA"
  d <- rbind(dA, dB); d$studynames <- paste0("s", 1:24)
  f <- meta4diag(d, modality = "test")
  ex <- f$summary.expected.logit.accuracy; fx <- f$summary.fixed
  i1 <- which(rownames(ex) == "mean(logit.Se.CT)"); if (length(i1) != 1) i1 <- 1
  pk <- ex[i1, "mean"]; ref <- fx["mu.CT", "mean"]; wrong <- fx["mu.CT", "mean"] + fx["mu.CTA", "mean"]
  d2 <- d; d2$test <- ifelse(d$test == "CT", "CT", "MR")           # control: no level is a prefix of another
  f2 <- meta4diag(d2, modality = "test")
  ex2 <- f2$summary.expected.logit.accuracy; i2 <- which(rownames(ex2) == "mean(logit.Se.CT)"); if (length(i2) != 1) i2 <- 1
  ctl <- ex2[i2, "mean"] - f2$summary.fixed["mu.CT", "mean"]
  report("C-m4d-3", verdict(abs(pk - wrong) < 0.05 && abs(pk - ref) > 0.5), pkg = c(pk, plogis(pk)), ref = c(ref, plogis(ref)),
         note = sprintf("row '%s' of summary.expected.logit.accuracy (logit, then back-transformed) vs the fixed effect mu.CT; mu.CT + mu.CTA = %.4f. Raw pooled Se of the CT studies: %.3f. Control with levels CT/MR: difference %.2g",
                        rownames(ex)[i1], wrong, sum(dA$TP) / sum(dA$TP + dA$FN), ctl))
})

# ---- C-m4d-10: modality level names that contain "mu" or "nu" ----------------------------------
# makeObject.R:487-488 finds the rows of the fixed-effect samples with agrep("mu", ...) and
# agrep("nu", ...). With levels "manual" and "auto" the names are mu.manual, mu.auto, nu.manual,
# nu.auto; "nu" also matches mu.manual, so (makeObject.R:559-560) the Sp samples of level 1 are the
# Se samples of level 1 and the Sp samples of level 2 are those of level 1. Truth: manual Se 0.60,
# Sp 0.95; auto Se 0.85, Sp 0.70.
cand("C-m4d-10", {
  dA <- sim_dta(12, qlogis(0.60), qlogis(0.95), 0.1, 0.1, 0, 5110); dA$reader <- "manual"
  dB <- sim_dta(12, qlogis(0.85), qlogis(0.70), 0.1, 0.1, 0, 5120); dB$reader <- "auto"
  d <- rbind(dA, dB); d$studynames <- paste0("s", 1:24)
  f <- meta4diag(d, modality = "reader", nsample = 1000, seed = 1L)
  fx <- f$summary.fixed
  pk <- c(median(f$samples.overall.Sp[[1]]), median(f$samples.overall.Sp[[2]]))
  ref <- plogis(c(fx["nu.manual", "0.5quant"], fx["nu.auto", "0.5quant"]))
  alt <- plogis(c(fx["mu.manual", "0.5quant"], fx["nu.manual", "0.5quant"]))
  report("C-m4d-10", verdict(max(abs(pk - alt)) < 0.03 && max(abs(pk - ref)) > 0.1), pkg = pk, ref = ref,
         note = sprintf("median of samples.overall.Sp for levels manual, auto vs inverse logit of the fixed effects nu.manual, nu.auto. Package values match (Se manual, Sp manual) = %s. Fixed-effect names: %s",
                        .fmt(alt), paste(rownames(fx), collapse = ",")))
})

# ---- C-m4d-5: nsample = TRUE -------------------------------------------------------------------
# makeObject.R:431-438 announces 5000 samples and sets misc$nsample = 5000 but leaves nsample = TRUE,
# which is then used as n in inla.posterior.sample(n = nsample, ...) (makeObject.R:457): one sample.
cand("C-m4d-5", {
  d <- sim_dta(15, 1.2, 2, 0.5, 0.4, -0.3, 5105)
  r <- tryCatch({ f <- suppressMessages(meta4diag(d, nsample = TRUE)); f }, error = function(e) e)
  if (inherits(r, "error")) {
    report("C-m4d-5", "REPRODUCED", pkg = paste("error:", conditionMessage(r)), ref = 5000, note = "meta4diag(nsample = TRUE) fails; the message in the code promises 5000 samples")
  } else {
    n <- NCOL(r$samples.fixed)
    au <- tryCatch(.fmt(auc_m4d(r)), error = function(e) paste("error:", conditionMessage(e)))
    report("C-m4d-5", verdict(n != 5000), pkg = n, ref = 5000,
           note = sprintf("number of posterior samples stored; misc$nsample = %s; AUC() on this object: %s", .fmt(r$misc$nsample), au))
  }
})

# ---- C-m4d-6: more than one covariate ----------------------------------------------------------
# makeData.R:47 `is.null(covariates) || covariates==FALSE` (and makeObject.R:733) has a length-2
# condition when two covariates are given: an error since R 4.3.0.
cand("C-m4d-6", {
  d <- sim_dta(15, 1.2, 2, 0.5, 0.4, -0.3, 5106); set.seed(1); d$x1 <- rnorm(15); d$x2 <- rnorm(15)
  r2 <- tryCatch({ meta4diag(d, covariates = c("x1", "x2")); "ran" }, error = function(e) paste("error:", conditionMessage(e)))
  r1 <- tryCatch({ meta4diag(d, covariates = "x1"); "ran" }, error = function(e) paste("error:", conditionMessage(e)))
  report("C-m4d-6", verdict(grepl("^error", r2) && r1 == "ran"), pkg = r2, ref = "a fit with two covariates",
         note = sprintf("%s; control with one covariate: %s", R.version.string, r1))
})

# ---- C-m4d-7: options(warn) overwritten --------------------------------------------------------
# makePriors.R:13 sets options(warn = -1) and :465 sets options(warn = 0) (also makeObject.R:455, 458):
# the user's setting is lost, and after an error inside makePriors all warnings stay switched off.
cand("C-m4d-7", {
  old <- getOption("warn")
  mp <- getFromNamespace("makePriors", "meta4diag")
  options(warn = 1); invisible(mp()); after_ok <- getOption("warn")
  options(warn = 1); invisible(tryCatch(mp(var.prior = "nonsense"), error = function(e) NULL)); after_err <- getOption("warn")
  options(warn = old)
  report("C-m4d-7", verdict(after_ok != 1 && after_err == -1), pkg = c(after_ok, after_err), ref = c(1, 1),
         note = "getOption('warn') after makePriors() and after makePriors(var.prior='nonsense') (which stops); it was 1 before each call")
})
options(warn = 0)

# ---- C-m4d-8: covariate names are case sensitive although column names are lowercased -----------
# makeData.R:16-17 lowercases the column names; modality is lowercased too (makeData.R:98) but
# covariates is not, so covariates = "Year" for a column called "Year" is rejected (makeData.R:65).
cand("C-m4d-8", {
  d <- sim_dta(15, 1.2, 2, 0.5, 0.4, -0.3, 5108); d$Year <- 2001:2015; d$Type <- rep(c("a", "b"), length.out = 15)
  md <- getFromNamespace("makeData", "meta4diag")
  rU <- tryCatch({ md(d, covariates = "Year"); "accepted" }, error = function(e) paste("error:", conditionMessage(e)))
  rL <- tryCatch({ md(d, covariates = "year"); "accepted" }, error = function(e) paste("error:", conditionMessage(e)))
  rM <- tryCatch({ md(d, modality = "Type"); "accepted" }, error = function(e) paste("error:", conditionMessage(e)))
  report("C-m4d-8", verdict(grepl("^error", rU) && rL == "accepted"), pkg = rU, ref = "accepted",
         note = sprintf("makeData(covariates = 'Year') with a column 'Year'; covariates = 'year': %s; modality = 'Type' (column 'Type'): %s", rL, rM))
})
}
}
write_results("meta4diag")
