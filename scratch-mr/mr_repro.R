# Reproduction of mr_packages_register.md rows in native R.
# Needs: MendelianRandomization 0.10.0, TwoSampleMR 0.7.16, MRPRESSO 1.0.
# Run:   Rscript mr_repro.R > mr_repro.out 2>&1
# Each row is isolated in tryCatch; lines starting "RESULT|" are machine-readable.
options(width = 200, warn = 1)
# MendelianRandomization: installed package, or (MR_SOURCE_DIR set) the package's own R files sourced
# from an unpacked CRAN source tree. The functions tested here are plain R; the compiled routines
# (cML, pIVW helpers) are not used by any row. iterpc (used by mr_hetpen only to list subsets) is
# replaced by combn() when it is not installed.
mr_src <- Sys.getenv("MR_SOURCE_DIR", "")
if (nzchar(mr_src)) {
  suppressPackageStartupMessages({ library(methods); library(stats); library(Matrix); library(ggplot2) })
  for (p in c("robustbase", "quantreg", "glmnet", "numDeriv", "iterpc")) suppressWarnings(suppressPackageStartupMessages(try(library(p, character.only = TRUE), silent = TRUE)))
  if (!exists("iterpc")) { iterpc <- function(n, r, labels) list(n = n, r = r); getall <- function(I) t(utils::combn(I$n, I$r)); cat("NOTE iterpc not installed: subsets listed with combn()\n") }
  rowSums <- Matrix::rowSums; t <- Matrix::t
  for (d0 in list.files(file.path(mr_src, "data"), full.names = TRUE)) try(load(d0, envir = globalenv()), silent = TRUE)  # example data used as class prototypes
  ff <- list.files(file.path(mr_src, "R"), full.names = TRUE)
  first <- c("1Data.R", "AllClasses.R", "AllGenerics.R", "ExtraFunctions.R"); ff <- c(ff[match(first, basename(ff))], ff[!basename(ff) %in% c(first, "RcppExports.R")])
  for (f0 in ff) { r0 <- try(suppressMessages(source(f0, local = FALSE)), silent = TRUE); if (inherits(r0, "try-error")) cat("NOTE could not source", basename(f0), ":", sub("\n.*", "", as.character(r0)), "\n") }
  MR <- globalenv(); cat("MendelianRandomization R files sourced from", mr_src, "(DESCRIPTION version", read.dcf(file.path(mr_src, "DESCRIPTION"))[1, "Version"], ")\n")
  packageVersion <- function(pkg, ...) if (identical(pkg, "MendelianRandomization")) paste(read.dcf(file.path(mr_src, "DESCRIPTION"))[1, "Version"], "(sourced R files)") else utils::packageVersion(pkg, ...)
} else {
  suppressPackageStartupMessages({ library(MendelianRandomization) })
  MR <- asNamespace("MendelianRandomization")
}
have_ts <- requireNamespace("TwoSampleMR", quietly = TRUE)
# TwoSampleMR not installed: TS_SOURCE_DIR may hold the package's R/mr.R and R/mr_mode.R (plain R estimators).
# Rows that need the rest of the package (TS-1, TS-4, TS-5, TS-7) are then reported as not run.
ts_src <- Sys.getenv("TS_SOURCE_DIR", ""); ts_src_mode <- !have_ts && nzchar(ts_src)
if (ts_src_mode) { TS_ENV <- new.env(parent = globalenv()); for (f0 in c("mr.R", "mr_mode.R")) sys.source(file.path(ts_src, "R", f0), envir = TS_ENV)
  `::` <- function(pkg, name) { pkg <- as.character(substitute(pkg)); name <- as.character(substitute(name)); if (pkg == "TwoSampleMR") get(name, envir = TS_ENV) else getExportedValue(pkg, name) }
  have_ts <- TRUE; cat("TwoSampleMR 0.7.16 R files mr.R and mr_mode.R sourced from", ts_src, "\n") }
have_pr <- requireNamespace("MRPRESSO", quietly = TRUE)
pr_src <- Sys.getenv("MRPRESSO_SOURCE", "")   # path to the package's single R file, when the package is not installed
if (!have_pr && nzchar(pr_src)) { MRPRESSO <- new.env(); sys.source(pr_src, envir = MRPRESSO); have_pr <- TRUE; cat("MRPRESSO 1.0 R file sourced from", pr_src, "\n") }
cat("R:", R.version.string, "\n")
cat("MendelianRandomization", as.character(packageVersion("MendelianRandomization")), "\n")
if (have_ts && !ts_src_mode) cat("TwoSampleMR", as.character(packageVersion("TwoSampleMR")), "\n")
if (have_pr && !nzchar(pr_src)) cat("MRPRESSO", as.character(packageVersion("MRPRESSO")), "\n")
res <- function(id, ...) cat("RESULT|", id, "|", paste0(..., collapse = ""), "\n", sep = "")
row <- function(id, expr) {
  cat("\n==================== ", id, " ====================\n", sep = "")
  tryCatch(withCallingHandlers(expr, warning = function(w) { cat("WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }),
           error = function(e) { cat("ERROR:", conditionMessage(e), "\n"); res(id, "ERROR ", conditionMessage(e)) })
}
f <- function(x, d = 4) paste(formatC(x, digits = d, format = "g"), collapse = ", ")
pdf(NULL)

mk <- function(seed, n, theta, het = 1, bxlo = 0.1, bxhi = 0.3, bxse = 0.01, byse = 0.02) {
  set.seed(seed); bx <- runif(n, bxlo, bxhi)
  list(bx = bx, bxse = rep(bxse, n), by = theta * bx + rnorm(n, 0, byse * het), byse = rep(byse, n))
}
inp <- function(d, ...) mr_input(bx = d$bx, bxse = d$bxse, by = d$by, byse = d$byse, ...)

# ---------------- MendelianRandomization ----------------
row("MR-1", {
  d <- mk(11, 20, -0.32, het = 1.5)
  a <- mr_conmix(inp(d))
  d2 <- d; d2$bx <- -d$bx; d2$by <- -d$by
  b <- tryCatch(mr_conmix(inp(d2)), error = function(e) e)
  cat("original : est", f(a@Estimate), "CI", f(a@CILower), "to", f(a@CIUpper), "grid", f(a@CIMin), "to", f(a@CIMax), "\n")
  if (inherits(b, "error")) { cat("all flipped: ERROR", conditionMessage(b), "\n"); res("MR-1", "flipped data gives error: ", conditionMessage(b)) } else {
    cat("all flipped: est", f(b@Estimate), "CI", f(b@CILower), "to", f(b@CIUpper), "grid", f(b@CIMin), "to", f(b@CIMax), "\n")
    res("MR-1", "orig est ", f(a@Estimate), " CI ", f(a@CILower), "..", f(a@CIUpper), " grid ", f(a@CIMin), "..", f(a@CIMax),
        " ; flipped est ", f(b@Estimate), " CI ", f(b@CILower), "..", f(b@CIUpper), " grid ", f(b@CIMin), "..", f(b@CIMax)) }
  d3 <- d; k <- seq(1, 20, 2); d3$bx[k] <- -d$bx[k]; d3$by[k] <- -d$by[k]
  m <- tryCatch(mr_conmix(inp(d3)), error = function(e) e)
  if (inherits(m, "error")) cat("half flipped: ERROR", conditionMessage(m), "\n") else
    cat("half flipped: est", f(m@Estimate), "CI", f(m@CILower), "to", f(m@CIUpper), "grid", f(m@CIMin), "to", f(m@CIMax), "\n")
  # extra: many seeds, how often does flipping change the answer or fail
  chg <- 0; err <- 0; ex <- ""
  for (s in 1:50) { d <- mk(100 + s, 15, 0.2, het = 1.5); a <- mr_conmix(inp(d)); d2 <- d; d2$bx <- -d$bx; d2$by <- -d$by
    b <- tryCatch(mr_conmix(inp(d2)), error = function(e) NULL)
    if (is.null(b)) err <- err + 1 else if (abs(a@Estimate - b@Estimate) > 0.011 || abs(min(a@CILower) - min(b@CILower)) > 0.011) { chg <- chg + 1
      if (!nzchar(ex)) ex <- sprintf("seed %d: original est %.3f CI %.3f to %.3f; flipped est %.3f CI %.3f to %.3f, flipped grid %.3f to %.3f", 100 + s, a@Estimate, min(a@CILower), max(a@CIUpper), b@Estimate, min(b@CILower), max(b@CIUpper), b@CIMin, b@CIMax) } }
  res("MR-1x", "50 data sets (true effect 0.2), all alleles flipped: ", chg, " changed result, ", err, " errors ('wrong sign in by'); first changed example ", ex)
})

row("MR-2", {
  found <- 0; tot <- 0; ex <- NULL
  for (s in 1:300) {
    d <- mk(2000 + s, 25, -0.10, het = 2.5); o <- mr_conmix(inp(d)); tot <- tot + 1
    ratio <- d$by / d$bx; rse <- abs(d$byse / d$bx); v <- o@Valid
    phi <- if (length(v) < 2) 1 else max(sqrt(sum((ratio[v] - weighted.mean(ratio[v], rse[v]^-2))^2 * rse[v]^-2) / (length(v) - 1)), 1)
    lo <- min(o@CILower); hi <- max(o@CIUpper)
    pcons <- pchisq(qchisq(o@Pvalue, 1, lower.tail = FALSE) / phi^4, 1, lower.tail = FALSE)
    if (lo < 0 && hi > 0 && o@Pvalue < 0.05 && length(o@CILower) == 1) { found <- found + 1
      if (is.null(ex)) ex <- sprintf("seed %d: est %.3f CI %.3f to %.3f, phi %.3f, p reported %.4g, p consistent with CI %.4g", 2000 + s, o@Estimate, lo, hi, phi, o@Pvalue, pcons) }
  }
  cat(ex, "\n"); res("MR-2", found, " of ", tot, " overdispersed data sets have a single CI containing 0 with p<0.05; example ", ex)
})

row("MR-3", {
  d <- mk(3, 10, 2); iv <- mr_ivw(inp(d)); h <- mr_hetpen(inp(d))
  res("MR-3", "IVW ", f(iv@Estimate), " ; hetpen est ", f(h@Estimate), " CI ", f(h@CILower), "..", f(h@CIUpper), " grid ", f(h@CIMin), "..", f(h@CIMax))
})

row("MR-4", {
  set.seed(4); n <- 12; rho <- 0.7^abs(outer(1:n, 1:n, "-")); L <- t(chol(rho))
  bx <- runif(n, 0.1, 0.3); bxse <- rep(0.01, n); byse <- rep(0.03, n); by <- 0.5 * bx + as.vector(L %*% rnorm(n)) * byse
  o <- mr_input(bx = bx, bxse = bxse, by = by, byse = byse, correlation = rho)
  iv <- mr_ivw(o); lo <- mr_loo(o); dd <- lo$data; last <- dd[nrow(dd), ]
  iv0 <- mr_ivw(mr_input(bx = bx, bxse = bxse, by = by, byse = byse))
  print(last)
  res("MR-4", "mr_ivw with correlation ", f(iv@Estimate), " CI ", f(iv@CILower), "..", f(iv@CIUpper),
      " ; mr_loo 'IVW estimate' row ", f(last$estimates), " CI ", f(last$CI_lower), "..", f(last$CI_upper),
      " ; mr_ivw without correlation ", f(iv0@Estimate), " CI ", f(iv0@CILower), "..", f(iv0@CIUpper))
})

row("MR-5", {
  d <- mk(5, 20, 0.3); a <- mr_allmethods(inp(d), method = "main", alpha = 0.2, iterations = 2000)
  v <- a@Values; print(v); z <- (v[, 5] - v[, 4]) / (2 * v[, 3])
  res("MR-5", "half-width/SE by row (", paste(v[, 1], collapse = "; "), "): ", f(z), " ; headings: ", paste(colnames(v), collapse = "|"))
})

row("MR-6", {
  d <- mk(6, 20, 0.3); set.seed(1); x <- runif(1)
  a <- mr_median(inp(d), seed = NA, iterations = 500)@StdError; b <- mr_median(inp(d), seed = NA, iterations = 500)@StdError
  m1 <- mr_mbe(inp(d), seed = NA, iterations = 500)@StdError; m2 <- mr_mbe(inp(d), seed = NA, iterations = 500)@StdError
  res("MR-6", "mr_median seed=NA twice: ", format(a, digits = 15), " ", format(b, digits = 15), " identical=", identical(a, b),
      " ; mr_mbe twice: ", format(m1, digits = 15), " ", format(m2, digits = 15), " identical=", identical(m1, m2))
})

row("MR-7", {
  d <- mk(7, 100, 0.5); o <- mr_maxlik(inp(d))
  ll <- MR$loglikelihood; st <- c(d$bx, sum(d$bx * d$by / d$byse^2) / sum(d$bx^2 / d$byse^2))
  nm <- optim(st, ll, x = d$bx, sigmax = d$bxse, y = d$by, sigmay = d$byse, control = list(maxit = 25000))
  bf <- optim(st, ll, x = d$bx, sigmax = d$bxse, y = d$by, sigmay = d$byse, method = "BFGS", control = list(maxit = 25000, reltol = 1e-14))
  cat("mr_maxlik est", f(o@Estimate, 6), "se", f(o@StdError, 6), "heter", f(o@Heter.Stat, 6), "\n")
  cat("Nelder-Mead: par", f(nm$par[101], 6), "value", f(nm$value, 8), "convergence code", nm$convergence, "\n")
  cat("BFGS       : par", f(bf$par[101], 6), "value", f(bf$value, 8), "convergence code", bf$convergence, "\n")
  msg <- sprintf("mr_maxlik %.5f (SE %.5f), heterogeneity stat %.3f; BFGS optimum %.5f; objective NM %.4f vs BFGS %.4f (x2 = %.3f vs %.3f); NM convergence code %d; gap %.2f SE",
                 o@Estimate, o@StdError, o@Heter.Stat[1], bf$par[101], nm$value, bf$value, 2 * nm$value, 2 * bf$value, nm$convergence, abs(o@Estimate - bf$par[101]) / o@StdError)
  if (have_ts) { t2 <- TwoSampleMR::mr_two_sample_ml(d$bx, d$by, d$bxse, d$byse, TwoSampleMR::default_parameters()); msg <- paste0(msg, sprintf("; TwoSampleMR mr_two_sample_ml %.5f Q %.3f", t2$b, t2$Q)) }
  res("MR-7", msg)
})

row("MR-8", { d <- mk(8, 10, 0.3); r <- mr_ivw(inp(d), correl = TRUE); res("MR-8", "no error; class ", class(r)[1]) })

row("MR-9", {
  set.seed(9); n <- 12; bx1 <- runif(n, .1, .3); bx2 <- runif(n, .1, .3); byse <- rep(.03, n); by <- .2 * bx1 + .1 * bx2 + rnorm(n, 0, .03)
  o <- mr_mvegger(mr_mvinput(bx = cbind(bx1, bx2), bxse = cbind(rep(.01, n), rep(.01, n)), by = by, byse = byse), distribution = "t-dist")
  tt <- o@Estimate / o@StdError.Est; hw <- (o@CIUpper.Est - o@CILower.Est) / 2 / o@StdError.Est; K <- 2
  res("MR-9", "n=12 K=2: reported p ", f(o@Pvalue.Est, 5), " ; p at df n-K=10 ", f(2 * pt(-abs(tt), n - K), 5), " ; p at df n-K-1=9 ", f(2 * pt(-abs(tt), n - K - 1), 5),
      " ; CI half-width/SE ", f(hw, 6), " ; qt(.975,10) ", f(qt(.975, 10), 6), " qt(.975,9) ", f(qt(.975, 9), 6))
})

row("MR-10", {
  out <- character(0)
  for (h in c(0.3, 0.6, 0.8, 1.2, 2)) { d <- mk(10, 30, h, het = 1); e <- mr_egger(inp(d)); i <- mr_ivw(inp(d))
    out <- c(out, sprintf("[z=%.2f egger p=%.3g (stable form %.3g); ivw z=%.1f p=%.3g]", e@Estimate / e@StdError.Est, e@Causal.pval, 2 * pnorm(-abs(e@Estimate / e@StdError.Est)), i@Estimate / i@StdError, i@Pvalue)) }
  res("MR-10", paste(out, collapse = " "), " ; 2*(1-pnorm(8.2))=", f(2 * (1 - pnorm(8.2))), " 2*(1-pnorm(8.3))=", f(2 * (1 - pnorm(8.3))), " 2*(1-pnorm(8.4))=", f(2 * (1 - pnorm(8.4))))
})

row("MR-11", {
  d <- mk(11, 10, 0.3)
  a <- mr_ivw(inp(d), model = "nonsense"); b <- mr_median(inp(list(bx = d$bx[1:2], bxse = d$bxse[1:2], by = d$by[1:2], byse = d$byse[1:2])))
  c1 <- mr_allmethods(inp(d), method = "nonsense"); e <- mr_egger(inp(d), distribution = "nonsense"); m <- mr_median(inp(d), weighting = "nonsense")
  res("MR-11", "is.null: mr_ivw(model=nonsense) ", is.null(a), "; mr_median(2 variants) ", is.null(b), "; mr_allmethods(method=nonsense) ", is.null(c1),
      "; mr_egger(distribution=nonsense) ", is.null(e), "; mr_median(weighting=nonsense) ", is.null(m))
})

# ---------------- weighted median convention ----------------
row("WM-1", {
  set.seed(21); n <- 15; bx <- runif(n, .05, .3); bxse <- runif(n, .01, .05); byse <- runif(n, .01, .04); by <- .4 * bx + rnorm(n, 0, byse) + c(rep(0, 10), rep(.05, 5))
  a <- mr_median(mr_input(bx = bx, bxse = bxse, by = by, byse = byse), iterations = 2000)
  w1 <- (bx / byse)^2; w2 <- 1 / (byse^2 / bx^2 + by^2 * bxse^2 / bx^4)
  own1 <- MR$weighted.median(by / bx, w1); own2 <- MR$weighted.median(by / bx, w2)
  msg <- sprintf("MendelianRandomization %.6f (own formula first-order weights %.6f); second-order weights %.6f", a@Estimate, own1, own2)
  if (have_ts) { t <- TwoSampleMR::mr_weighted_median(bx, by, bxse, byse, list(nboot = 2000)); msg <- paste0(msg, sprintf("; TwoSampleMR %.6f", t$b)) }
  cat("DATA bx", f(bx, 8), "\nDATA bxse", f(bxse, 8), "\nDATA by", f(by, 8), "\nDATA byse", f(byse, 8), "\n")
  res("WM-1", msg)
})

# ---------------- TwoSampleMR ----------------
if (have_ts) {
mkdat <- function(d, idx, idy = "o1", ex = "BMI", ou = "CHD", pre = "rs") data.frame(SNP = paste0(pre, idx, "_", seq_along(d$bx)), beta.exposure = d$bx, se.exposure = d$bxse,
  beta.outcome = d$by, se.outcome = d$byse, id.exposure = idx, id.outcome = idy, exposure = ex, outcome = ou, mr_keep = TRUE, stringsAsFactors = FALSE)

row("TS-1", {
  if (ts_src_mode) stop("NOT RUN: needs the installed package")
  if (!have_pr) stop("MRPRESSO not installed")
  dat <- rbind(mkdat(mk(31, 25, 0.2), "a"), mkdat(mk(32, 25, 0.8), "b"))
  set.seed(1); p <- suppressMessages(TwoSampleMR::run_mr_presso(dat, NbDistribution = 1000))
  pe <- sapply(p, function(z) z$`Main MR results`$`Causal Estimate`[1])
  m <- suppressMessages(TwoSampleMR::mr(dat, method_list = "mr_ivw"))
  res("TS-1", "run_mr_presso raw estimates for ids a,b: ", f(pe), " ; mr() IVW: ", f(m$b), " (true 0.2 and 0.8)")
})

row("TS-2", {
  set.seed(33); n <- 30; bx <- runif(n, .05, .4); bxse <- rep(.005, n); byse <- runif(n, .005, .06); by <- 0.02 + 0.25 * bx + rnorm(n, 0, byse)
  e <- TwoSampleMR::mr_egger_regression(bx, by, bxse, byse, TwoSampleMR::default_parameters())
  w <- 1 / byse^2; xw <- bx * w; yw <- by * w; bhat <- cov(xw, yw) / var(xw); ahat <- mean(by) - mean(bx) * bhat
  set.seed(1); b <- TwoSampleMR::mr_egger_regression_bootstrap(bx, by, bxse, byse, list(nboot = 5000))
  wl <- coef(lm(by ~ bx, weights = w))
  res("TS-2", "mr_egger_regression slope ", f(e$b), " intercept ", f(e$b_i), " ; lm weighted ", f(wl[2]), " ", f(wl[1]),
      " ; bootstrap formula on the data itself (no noise) slope ", f(bhat), " intercept ", f(ahat), " ; bootstrap function slope ", f(b$b), " intercept ", f(b$b_i))
})

row("TS-3", {
  set.seed(34); R <- 1000; rb <- 0; re <- 0; z0 <- 0
  for (r in 1:R) { n <- 20; bx <- runif(n, .05, .4); bxse <- rep(.01, n); byse <- runif(n, .01, .05); by <- rnorm(n, 0, byse)
    b <- TwoSampleMR::mr_egger_regression_bootstrap(bx, by, bxse, byse, list(nboot = 1000)); e <- TwoSampleMR::mr_egger_regression(bx, by, bxse, byse, TwoSampleMR::default_parameters())
    rb <- rb + (b$pval < 0.05); re <- re + (e$pval < 0.05); z0 <- z0 + (b$pval == 0) }
  res("TS-3", "null, 1000 replications, 20 variants: bootstrap rejects ", rb / R, " ; standard Egger rejects ", re / R, " ; bootstrap p exactly 0 in ", z0, " runs")
})

row("TS-4", {
  if (ts_src_mode) stop("NOT RUN: needs the installed package")
  set.seed(35); n <- 20; d <- mkdat(mk(35, n, 0.3), "a")
  d$samplesize.exposure <- 50000; d$samplesize.outcome <- 50000
  d$pval.exposure <- 2 * pnorm(-abs(d$beta.exposure / d$se.exposure)); d$pval.outcome <- 2 * pnorm(-abs(d$beta.outcome / d$se.outcome))
  x <- d[1:3, ]; x$SNP <- paste0("excl", 1:3); x$mr_keep <- FALSE; x$pval.exposure <- 0.5; x$pval.outcome <- 1e-300
  all <- rbind(d, x)
  a <- suppressMessages(TwoSampleMR::directionality_test(all)); b <- suppressMessages(TwoSampleMR::directionality_test(d))
  res("TS-4", "kept SNPs only: correct direction ", a0 <- b$correct_causal_direction, " p ", f(b$steiger_pval), " ; with 3 mr_keep=FALSE rows present: correct direction ", a$correct_causal_direction, " p ", f(a$steiger_pval))
  cat("get_r_from_pn(0, 50000):", tryCatch(f(TwoSampleMR::get_r_from_pn(0, 50000)), error = function(e) conditionMessage(e)), "\n")
  res("TS-4x", "get_r_from_pn(p=0,n=50000) = ", tryCatch(f(TwoSampleMR::get_r_from_pn(0, 50000)), error = function(e) conditionMessage(e)),
      " ; p=1e-320: ", tryCatch(f(TwoSampleMR::get_r_from_pn(1e-320, 50000)), error = function(e) conditionMessage(e)))
})

row("TS-5", {
  if (ts_src_mode) stop("NOT RUN: needs the installed package")
  ok <- TwoSampleMR::mr_steiger2(c(.1, .12, .08), c(.02, .03, .01), rep(1e4, 3), rep(1e4, 3))
  cat("complete data: r2_exp", f(ok$r2_exp), "steiger p", f(ok$steiger_test), "\n")
  na <- tryCatch(TwoSampleMR::mr_steiger2(c(.1, .12, NA), c(.02, .03, .01), rep(1e4, 3), rep(1e4, 3)), error = function(e) e)
  if (inherits(na, "error")) res("TS-5", "one NA: ERROR ", conditionMessage(na)) else res("TS-5", "one NA: r2_exp ", f(na$r2_exp), " steiger p ", f(na$steiger_test), " direction ", na$correct_causal_direction)
})

row("TS-6", {
  d <- mk(36, 10, 0.3); bx <- c(d$bx, NA); by <- c(d$by, 0.1); bxse <- c(d$bxse, .01); byse <- c(d$byse, .02); P <- TwoSampleMR::default_parameters()
  i <- TwoSampleMR::mr_ivw(bx, by, bxse, byse, P); e <- TwoSampleMR::mr_egger_regression(bx, by, bxse, byse, P); w <- TwoSampleMR::mr_weighted_median(bx, by, bxse, byse, P)
  i0 <- TwoSampleMR::mr_ivw(d$bx, d$by, d$bxse, d$byse, P)
  res("TS-6", "10 complete + 1 NA row: mr_ivw nsnp ", i$nsnp, " Q_df ", i$Q_df, " Q_pval ", f(i$Q_pval), " (complete only: nsnp ", i0$nsnp, " Q_df ", i0$Q_df, " Q_pval ", f(i0$Q_pval), ") ; egger nsnp ", e$nsnp, " Q_df ", e$Q_df, " ; weighted median b ", f(w$b))
})

row("TS-7", {
  if (ts_src_mode) stop("NOT RUN: needs the installed package")
  set.seed(37); n <- 8; snp <- paste0("rs", 1:n); bx <- runif(n, .1, .3); by <- .3 * bx + rnorm(n, 0, .02)
  ex <- data.frame(SNP = snp, beta = bx, se = .01, effect_allele = "A", other_allele = "G", eaf = .3, Phenotype = "X")
  ou <- data.frame(SNP = snp, beta = by, se = .02, effect_allele = "A", other_allele = "G", eaf = .3, Phenotype = "Y")
  ou <- rbind(ou, ou[1, ], ou[1, ])
  e <- suppressWarnings(suppressMessages(TwoSampleMR::format_data(ex, type = "exposure"))); o <- suppressWarnings(suppressMessages(TwoSampleMR::format_data(ou, type = "outcome")))
  cat("outcome rows after format_data:", nrow(o), "\n")
  if (nrow(o) == n) { o <- rbind(o, o[1, ], o[1, ]); cat("format_data removed duplicates; duplicates re-added by hand after formatting\n") }
  h <- suppressMessages(TwoSampleMR::harmonise_data(e, o, action = 1)); m <- suppressMessages(TwoSampleMR::mr(h, method_list = "mr_ivw"))
  res("TS-7", "8 distinct SNPs, rs1 present 3 times in outcome (rows after format_data: ", nrow(o), "): harmonise_data rows ", nrow(h), " mr_keep ", sum(h$mr_keep), " ; mr() nsnp ", m$nsnp)
})

row("TS-8", {
  d <- mk(38, 12, 0.3, het = 2); set.seed(1)
  m <- suppressMessages(TwoSampleMR::mr_mode(mkdat(d, "a"), parameters = TwoSampleMR::default_parameters()))
  print(m)
  z <- m$b / m$se; hw <- (m$ci_upp - m$ci_low) / 2 / m$se
  res("TS-8", "n=12: half-width/SE ", f(hw), " (qnorm .975 = 1.96, qt(.975,11) = ", f(qt(.975, 11)), ") ; reported p ", f(m$pval), " ; normal p ", f(2 * pnorm(-abs(z))), " ; t(n-1) p ", f(2 * pt(-abs(z), 11)))
})
}

# ---------------- MR-PRESSO ----------------
if (have_pr) PRESSO <- if (exists("MRPRESSO", inherits = FALSE) && is.environment(MRPRESSO)) MRPRESSO$mr_presso else getExportedValue("MRPRESSO", "mr_presso")
if (have_pr) {
row("PR-1", {
  d <- mk(41, 60, 0.3, het = 1); d$by[1:3] <- d$by[1:3] + 0.25
  df <- data.frame(bx = d$bx, by = d$by, sx = d$bxse, sy = d$byse); set.seed(1); w <- character(0)
  p <- withCallingHandlers(PRESSO(BetaOutcome = "by", BetaExposure = "bx", SdOutcome = "sy", SdExposure = "sx", OUTLIERtest = TRUE, DISTORTIONtest = TRUE, data = df, NbDistribution = 1000, SignifThreshold = 0.05),
                           warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") })
  ot <- p$`MR-PRESSO results`$`Outlier Test`; pv <- ot$Pvalue
  cat("global:", format(p$`MR-PRESSO results`$`Global Test`$Pvalue), "\n"); print(head(ot[order(-ot$RSSobs), ], 6)); print(p$`Main MR results`)
  res("PR-1", "60 variants (3 gross outliers planted), NbDistribution 1000: distinct outlier p-values for the 3 planted: ", paste(pv[1:3], collapse = ", "), " ; smallest p in table ", paste(unique(pv[order(suppressWarnings(as.numeric(gsub('<','',pv))))])[1], collapse = ""),
      " ; outliers flagged at 0.05: ", paste(p$`MR-PRESSO results`$`Distortion Test`$`Outliers Indices`, collapse = ","), " ; warnings: ", paste(w, collapse = " / "))
})
row("PR-2", {
  d <- mk(42, 25, 0.3, het = 0.3); df <- data.frame(bx = d$bx, by = d$by, sx = d$bxse, sy = d$byse); set.seed(1)
  p <- suppressWarnings(PRESSO(BetaOutcome = "by", BetaExposure = "bx", SdOutcome = "sy", SdExposure = "sx", OUTLIERtest = TRUE, DISTORTIONtest = TRUE, data = df, NbDistribution = 1000, SignifThreshold = 0.05))
  i <- mr_ivw(inp(d)); fx <- mr_ivw(inp(d), model = "fixed"); msg <- ""
  if (have_ts) { t <- TwoSampleMR::mr_ivw(d$bx, d$by, d$bxse, d$byse, TwoSampleMR::default_parameters()); msg <- paste0(" ; TwoSampleMR mr_ivw SE ", f(t$se)) }
  res("PR-2", "under-dispersed data: MR-PRESSO raw estimate ", f(p$`Main MR results`$`Causal Estimate`[1]), " Sd ", f(p$`Main MR results`$Sd[1]), " ; MendelianRandomization mr_ivw default SE ", f(i@StdError), " fixed SE ", f(fx@StdError), msg)
})
}

# ---------------- reference values for the allmeta checks ----------------
row("REF", {
  # fixed data set used by the allmeta pins (written with full precision)
  set.seed(77); n <- 14; bx <- round(runif(n, .05, .3) * sample(c(1, 1, 1, -1), n, TRUE), 4); bxse <- round(runif(n, .008, .03), 4); byse <- round(runif(n, .01, .04), 4)
  by <- round(.35 * bx + rnorm(n, 0, byse) + 0.01 * sign(bx), 4)
  cat("REFDATA bx <-", deparse(bx, width.cutoff = 500), "\nREFDATA bxse <-", deparse(bxse, width.cutoff = 500), "\nREFDATA by <-", deparse(by, width.cutoff = 500), "\nREFDATA byse <-", deparse(byse, width.cutoff = 500), "\n")
  o <- mr_input(bx = bx, bxse = bxse, by = by, byse = byse)
  i <- mr_ivw(o); fx <- mr_ivw(o, model = "fixed"); e <- mr_egger(o); et <- mr_egger(o, distribution = "t-dist"); m <- mr_median(o, iterations = 20000)
  g <- function(x) format(x, digits = 15)
  res("REF-ivw", "est ", g(i@Estimate), " se ", g(i@StdError), " p ", g(i@Pvalue), " Q ", g(i@Heter.Stat[1]), " Qp ", g(i@Heter.Stat[2]), " fixed se ", g(fx@StdError))
  res("REF-egger", "est ", g(e@Estimate), " se ", g(e@StdError.Est), " p ", g(e@Causal.pval), " int ", g(e@Intercept), " se_int ", g(e@StdError.Int), " p_int ", g(e@Pleio.pval), " I2GX ", g(e@I.sq),
      " ; t-dist: CI ", g(et@CILower.Est), " ", g(et@CIUpper.Est), " p ", g(et@Causal.pval), " p_int ", g(et@Pleio.pval))
  res("REF-median", "est ", g(m@Estimate), " boot se(20000) ", g(m@StdError), " ; second-order-weight median ", g(MR$weighted.median(by / bx, 1 / (byse^2 / bx^2 + by^2 * bxse^2 / bx^4))),
      " ; simple median ", g(MR$weighted.median(by / bx, rep(1, n))))
  if (have_ts) { P <- TwoSampleMR::default_parameters(); ti <- TwoSampleMR::mr_ivw(bx, by, bxse, byse, P); te <- TwoSampleMR::mr_egger_regression(bx, by, bxse, byse, P); tw <- TwoSampleMR::mr_weighted_median(bx, by, bxse, byse, list(nboot = 20000))
    res("REF-ts", "ivw b ", g(ti$b), " se ", g(ti$se), " p ", g(ti$pval), " ; egger b ", g(te$b), " se ", g(te$se), " p ", g(te$pval), " int ", g(te$b_i), " se_int ", g(te$se_i), " p_int ", g(te$pval_i), " ; wmedian b ", g(tw$b), " se ", g(tw$se)) }
  # big-z case for the tail check
  by2 <- round(1.2 * bx, 4) + rep(c(.0004, -.0004), 7); o2 <- mr_input(bx = bx, bxse = bxse, by = by2, byse = byse / 20)
  e2 <- mr_egger(o2); i2 <- mr_ivw(o2)
  cat("REFDATA by2 <-", deparse(by2, width.cutoff = 500), " ; byse2 = byse/20\n")
  res("REF-bigz", "egger z ", g(e2@Estimate / e2@StdError.Est), " reported p ", g(e2@Causal.pval), " stable normal p ", g(2 * pnorm(-abs(e2@Estimate / e2@StdError.Est))), " stable t(n-2) p ", g(2 * pt(-abs(e2@Estimate / e2@StdError.Est), n - 2)),
      " ; ivw z ", g(i2@Estimate / i2@StdError), " p ", g(i2@Pvalue))
})
cat("\nDONE\n"); print(sessionInfo())
