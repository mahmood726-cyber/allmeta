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
# HSROC 2.1.9 candidates (lane C source audit). Runs in temp dirs, short chains, seeds set.
# Line numbers refer to HSROC_2.1.9: R/HSROC.R, R/HSROCSummary.R, R/Initialization.R, src/HSROC.cpp
# ---------------------------------------------------------------------------------------------
have_hsroc <- requireNamespace("HSROC", quietly = TRUE)
if (!have_hsroc) {
  for (i in 1:10) report(sprintf("C-hsroc-%d", i), "SKIPPED", NA, NA, "package HSROC not installed")
} else {
suppressWarnings(suppressMessages(library(HSROC)))
cat("HSROC version", as.character(packageVersion("HSROC")), "\n")
.home <- getwd()
.tmp <- file.path(tempdir(), paste0("lanec_hsroc_", Sys.getpid()))
dir.create(.tmp, recursive = TRUE, showWarnings = FALSE)
mk_dir <- function(name) { d <- file.path(.tmp, name); unlink(d, recursive = TRUE); dir.create(d); normalizePath(d) }
rb <- function(dir, f, n) readBin(file.path(dir, f), "double", n = n, endian = "little")

# data simulators (base R only). Columns as HSROC wants them: ++ (index+, ref+), +-, -+, --
sim_gold <- function(seed, N, n, LAMBDA, THETA, beta, s_alpha, s_theta, prev = 0.4) {
  set.seed(seed)
  al <- rnorm(N, LAMBDA, s_alpha); th <- rnorm(N, THETA, s_theta)
  S <- pnorm(-(th - al / 2) * exp(-beta / 2)); C <- pnorm((th + al / 2) * exp(beta / 2))
  n1 <- rbinom(N, n, prev); n0 <- n - n1
  TP <- rbinom(N, n1, S); TN <- rbinom(N, n0, C)
  d <- data.frame(TP, n0 - TN, n1 - TP, TN); names(d) <- c("++", "+-", "-+", "--"); d
}
sim_imperfect <- function(seed, n, S1, C1, S2, C2, prev = 0.4) {   # S2, C2: one value per study
  set.seed(seed)
  N <- length(S2)
  out <- t(sapply(1:N, function(i) {
    D <- rbinom(n, 1, prev)
    T1 <- rbinom(n, 1, ifelse(D == 1, S1, 1 - C1)); T2 <- rbinom(n, 1, ifelse(D == 1, S2[i], 1 - C2[i]))
    c(sum(T1 == 1 & T2 == 1), sum(T1 == 1 & T2 == 0), sum(T1 == 0 & T2 == 1), sum(T1 == 0 & T2 == 0))
  }))
  d <- as.data.frame(out); names(d) <- c("++", "+-", "-+", "--"); d
}
run_hsroc <- function(dat, dir, iter, seed, ...) {
  old <- setwd(dir); on.exit(setwd(old))
  set.seed(seed)
  invisible(capture.output(HSROC(data = dat, iter.num = iter, ...)))
  invisible(TRUE)
}
bm_se <- function(x, nb = 40) { m <- floor(length(x) / nb); b <- sapply(1:nb, function(i) mean(x[((i - 1) * m + 1):(i * m)])); sd(b) / sqrt(nb) }

# ---- shared fit A: gold standard, 12 studies, 3000 iterations ------------------------------
ITER_A <- 3000; BURN_A <- 570            # 2430 kept draws = 48.6 per batch (not a multiple of 50)
fitA <- tryCatch({
  dA <- mk_dir("fitA")
  datA <- sim_gold(seed = 101, N = 12, n = 150, LAMBDA = 2.2, THETA = 0.2, beta = 0.3, s_alpha = 1.4, s_theta = 0.3)
  run_hsroc(datA, dA, iter = ITER_A, seed = 11, prior_beta = c(-1.5, 1.5))
  N <- nrow(datA); idx <- (BURN_A + 1):ITER_A
  ch <- list(TH = rb(dA, "capital_THETA.txt", ITER_A)[idx], LA = rb(dA, "LAMBDA.txt", ITER_A)[idx],
             be = rb(dA, "beta.txt", ITER_A)[idx], sa = rb(dA, "sigma.alpha.txt", ITER_A)[idx],
             st = rb(dA, "sigma.theta.txt", ITER_A)[idx], Snew = rb(dA, "Sens1_new.txt", ITER_A)[idx],
             Cnew = rb(dA, "Spec1_new.txt", ITER_A)[idx],
             S1 = matrix(rb(dA, "Sens1.txt", ITER_A * N), ncol = N, byrow = TRUE)[idx, , drop = FALSE])
  stopifnot(all(is.finite(unlist(ch))))
  # run the package's own HSROCSummary, with graphics::lines replaced by a recorder (nothing else changed)
  rec <- list()
  f <- HSROC::HSROCSummary
  env <- new.env(parent = environment(f))
  env$lines <- function(x, y = NULL, ...) { rec[[length(rec) + 1]] <<- list(x = x, y = y, a = list(...)); invisible(NULL) }
  environment(f) <- env
  old <- setwd(dA)
  summ_err <- NULL
  summ <- tryCatch({ capture.output(s <- f(data = datA, burn_in = BURN_A, Thin = 1, print_plot = TRUE, digit = 10)); s },
                   error = function(e) { summ_err <<- conditionMessage(e); NULL },
                   finally = { try(grDevices::graphics.off(), silent = TRUE); setwd(old) })
  list(dir = dA, dat = datA, ch = ch, rec = rec, summ = summ, summ_err = summ_err, N = N)
}, error = function(e) { cat("shared fit A failed:", conditionMessage(e), "\n"); setwd(.home); NULL })

# C-hsroc-1: prediction region ellipse uses the posterior correlation of the MEANS only;
# hat_sigma_AB (between-study covariance) is computed and never used. HSROCSummary.R:2869-2876, 4566-4573
cand("C-hsroc-1", {
  if (is.null(fitA)) report("C-hsroc-1", "SKIPPED", NA, NA, "shared fit A failed") else {
    lt <- vapply(fitA$rec, function(r) if (is.null(r$a$lty)) NA_character_ else as.character(r$a$lty)[1], "")
    if (!any(lt == "dotted", na.rm = TRUE)) stop("prediction-region line not recorded; HSROCSummary said: ", .fmt(fitA$summ_err))
    pr <- fitA$rec[[which(lt == "dotted")[1]]]            # lines(C_prediction, S_prediction, lty = "dotted")
    a <- qnorm(pr$y); b <- qnorm(pr$x); ok <- is.finite(a) & is.finite(b)
    r_used <- cor(a[ok], b[ok])                            # ellipse (cos t, cos(t+phi)) => cor = cos(phi)
    ch <- fitA$ch
    A <- exp(-ch$be / 2) * (-ch$TH + ch$LA / 2); B <- exp(ch$be / 2) * (ch$TH + ch$LA / 2)
    r_post <- cor(A, B); sA <- sd(A); sB <- sd(B)
    sigA2 <- exp(-median(ch$be)) * (median(ch$st^2) + 0.25 * median(ch$sa^2))
    sigB2 <- exp(median(ch$be)) * (median(ch$st^2) + 0.25 * median(ch$sa^2))
    sigAB <- -median(ch$st^2) + 0.25 * median(ch$sa^2)
    rho_total <- (r_post * sA * sB + sigAB) / sqrt((sA^2 + sigA2) * (sB^2 + sigB2))
    report("C-hsroc-1", verdict(abs(r_used - r_post) < 0.01 && abs(r_used - rho_total) > 0.05),
           pkg = r_used, ref = rho_total,
           note = sprintf("correlation implied by the plotted prediction ellipse (probit scale); posterior-mean-only correlation r=%.4f; correct total correlation (r*sA*sB + sigma_AB)/sqrt((sA^2+sigA^2)(sB^2+sigB^2))=%.4f", r_post, rho_total))
  }
})

# C-hsroc-2: posterior predictive Se/Sp of a new study draws beta from its PRIOR: HSROC.cpp:1138
cand("C-hsroc-2", {
  if (is.null(fitA)) report("C-hsroc-2", "SKIPPED", NA, NA, "shared fit A failed") else {
    ch <- fitA$ch; set.seed(202); K <- 40; n <- length(ch$be)
    th <- rnorm(n * K, ch$TH, ch$st); al <- rnorm(n * K, ch$LA, ch$sa)
    S_post  <- 1 - pnorm(exp(-rep(ch$be, K) / 2) * (th - al / 2))            # beta from the posterior (right)
    S_prior <- 1 - pnorm(exp(-runif(n * K, -1.5, 1.5) / 2) * (th - al / 2))  # beta ~ U(prior) (what the C++ does)
    pr <- c(0.05, 0.25, 0.5, 0.75, 0.95)
    qp <- quantile(ch$Snew, pr); q_post <- quantile(S_post, pr); q_prior <- quantile(S_prior, pr)
    d_post <- max(abs(qp - q_post)); d_prior <- max(abs(qp - q_prior))
    report("C-hsroc-2", verdict(d_prior < d_post && d_post > 0.02),
           pkg = qp, ref = q_post,
           note = sprintf("quantiles 5/25/50/75/95%% of Sens1_new; max abs distance to posterior-beta reference %.4f, to prior-beta emulation %.4f; prior-beta quantiles %s; cor(Sens1_new chain, beta chain)=%.3f (reference version %.3f)",
                          d_post, d_prior, .fmt(q_prior), cor(ch$Snew, ch$be), cor(S_post[1:n], ch$be)))
  }
})

# C-hsroc-3: the study indices in sub_rs are ignored; reference standards are assigned to
# contiguous blocks of subjects. REFSTD_3.R:11, REFSTD_4.R:8, HSROC.cpp:486-498 and 595-620
cand("C-hsroc-3", {
  rs <- list(2, c(1, 3), c(2, 4)); nn <- c(10, 20, 30, 40)
  n_rs <- HSROC:::REFSTD_3(rs = rs, n.sample = nn)
  pk <- HSROC:::REFSTD_4(rs = rs, n.sample = nn, n_rs = n_rs)
  ref <- rep(c(1, 2, 1, 2), nn)                       # study 1,3 -> standard 1 ; study 2,4 -> standard 2
  mis <- sum(pk != ref)
  note <- sprintf("subject-level reference-standard index for sub_rs=list(2,c(1,3),c(2,4)), n=c(10,20,30,40): %d of %d subjects get the wrong standard (package: first %d subjects = standard 1).", mis, length(ref), n_rs[1])
  # illustration with the sampler: same data, interleaved order vs the same studies sorted by standard
  ill <- tryCatch({
    S2 <- c(0.97, 0.60, 0.97, 0.60); C2 <- rep(0.98, 4)
    d <- sim_imperfect(seed = 303, n = 600, S1 = 0.85, C1 = 0.90, S2 = S2, C2 = C2)
    d1 <- mk_dir("rs_interleaved"); d2 <- mk_dir("rs_sorted")
    run_hsroc(d, d1, 3000, 31, sub_rs = list(2, c(1, 3), c(2, 4)), prior.SEref = c(0.5, 0.5, 1, 1), prior.SPref = c(0.8, 0.8, 1, 1))
    run_hsroc(d[c(1, 3, 2, 4), ], d2, 3000, 31, sub_rs = list(2, 1:2, 3:4), prior.SEref = c(0.5, 0.5, 1, 1), prior.SPref = c(0.8, 0.8, 1, 1))
    m1 <- colMeans(matrix(rb(d1, "Sens2.txt", 6000), ncol = 2, byrow = TRUE)[501:3000, ])
    m2 <- colMeans(matrix(rb(d2, "Sens2.txt", 6000), ncol = 2, byrow = TRUE)[501:3000, ])
    sprintf(" Sampler: posterior mean S2 (std1,std2) interleaved rows = (%.3f, %.3f); same studies sorted by standard = (%.3f, %.3f); simulated truth (0.97, 0.60).", m1[1], m1[2], m2[1], m2[2])
  }, error = function(e) paste(" Sampler illustration failed:", conditionMessage(e)))
  setwd(.home)
  report("C-hsroc-3", verdict(mis > 0), pkg = paste(rle(pk)$lengths, collapse = "/"), ref = paste(rle(ref)$lengths, collapse = "/"),
         note = paste0(note, " Values shown are run lengths of the index vector.", ill))
})

# C-hsroc-4: a reference standard that is perfect in only one of Se / Sp cannot be fitted.
# HSROC.R:46 tests prior.SEref twice; HSROC.R:336-348 + 447 leave init.C2 undefined.
cand("C-hsroc-4", {
  d <- sim_imperfect(seed = 404, n = 200, S1 = 0.85, C1 = 0.9, S2 = rep(0.9, 5), C2 = rep(0.95, 5))
  d1 <- mk_dir("partial_sp"); d2 <- mk_dir("partial_se")
  e1 <- tryCatch({ run_hsroc(d, d1, 300, 41, prior.SEref = NULL, prior.SPref = c(0.8, 1)); "ran" }, error = function(e) conditionMessage(e))
  setwd(.home)
  e2 <- tryCatch({ run_hsroc(d, d2, 300, 41, prior.SEref = c(0.8, 1), prior.SPref = NULL); "ran" }, error = function(e) conditionMessage(e))
  setwd(.home)
  report("C-hsroc-4", verdict(e1 != "ran" && e2 != "ran"), pkg = paste0("SPref only: ", e1, " || SEref only: ", e2),
         ref = "both calls describe a valid model (one imperfect property, one prior range, one reference standard) and should run",
         note = "expected by code reading: (0+0)/2 != 1 stops the first call; 'init.C2' not found stops the second")
})

# C-hsroc-5: 'path' handling. S2.txt, C2.txt, model.txt, iter.txt are written BEFORE setwd(path)
# (HSROC.R:60-70, 135-136, 166); Initialization.R:6-8 then reads model.txt in 'path'. A stale
# model.txt/iter.txt from an older run in 'path' is silently used; working directory is not restored.
cand("C-hsroc-5", {
  d <- sim_gold(seed = 505, N = 6, n = 100, LAMBDA = 2, THETA = 0, beta = 0, s_alpha = 0.5, s_theta = 0.3)
  d0 <- mk_dir("path_cwd"); d1 <- mk_dir("path_target")
  setwd(d0); set.seed(51)
  e1 <- tryCatch({ capture.output(HSROC(data = d, iter.num = 300, path = d1)); "ran" }, error = function(e) conditionMessage(e))
  wd_after <- normalizePath(getwd())
  partA <- e1 != "ran" && file.exists(file.path(d0, "model.txt")) && !file.exists(file.path(d1, "model.txt"))
  # stale-file variant: an older 300-iteration run lives in d1; a new 1000-iteration run is sent there from d0
  unlink(list.files(d0, full.names = TRUE)); unlink(list.files(d1, full.names = TRUE))
  run_hsroc(d, d1, 300, 52)
  setwd(d0); set.seed(53)
  e2 <- tryCatch({ capture.output(HSROC(data = d, iter.num = 1000, path = d1)); "ran" }, error = function(e) conditionMessage(e))
  it_path <- scan(file.path(d1, "iter.txt"), quiet = TRUE)
  n_chain <- file.size(file.path(d1, "LAMBDA.txt")) / 8
  setwd(.home)
  partB <- e2 == "ran" && it_path == 300 && n_chain == 1000
  report("C-hsroc-5", verdict(partA || partB),
         pkg = sprintf("fresh path: %s | stale path: iter.txt in path says %s, chain files hold %s iterations", e1, it_path, n_chain),
         ref = "run succeeds with all files in 'path'; iter.txt in path = 1000",
         note = sprintf("after the failed call getwd() was %s (cwd before the call: %s). HSROCSummary(chain=path) reads iter.txt and would summarise only the first %s draws.", wd_after, d0, it_path))
})

# C-hsroc-6: Monte Carlo error of study-level parameters: batch SUMS are divided by the
# non-integer nominal batch size (HSROCSummary.R:852-859, 876, 897-906), so the batch 'means' carry
# a spurious +-1/ssize wobble whenever (iter - burn_in)/Thin is not a multiple of 50.
cand("C-hsroc-6", {
  if (is.null(fitA)) report("C-hsroc-6", "SKIPPED", NA, NA, "shared fit A failed") else {
    f <- list.files(fitA$dir, pattern = "^Summary for N", full.names = TRUE)[1]
    if (is.na(f)) stop("no summary text file; HSROCSummary said: ", .fmt(fitA$summ_err))
    L <- readLines(f); h <- grep("Sensitivity of test 1", L, fixed = TRUE)[1]
    st <- grep("^Study", L); st <- st[st > h][1:fitA$N]
    mc_pkg <- sapply(strsplit(trimws(L[st]), "[[:space:]]+"), function(z) as.numeric(z[5]))
    S1 <- fitA$ch$S1; n <- nrow(S1); batch <- 50; ssize <- n / batch
    rows <- lapply(1:batch, function(i) round(1 + ssize * (i - 1), 0):round(ssize * i, 0))
    bug <- sapply(rows, function(r) colSums(S1[r, , drop = FALSE]) / ssize)     # N x batch, as coded
    okm <- sapply(rows, function(r) colMeans(S1[r, , drop = FALSE]))           # true batch means
    mc <- function(m) sqrt(rowSums((m - colMeans(S1))^2) / (batch - 1)) / sqrt(batch)
    mc_bug <- mc(bug); mc_ok <- mc(okm)
    report("C-hsroc-6", verdict(max(abs(mc_pkg - mc_bug)) < 1e-7 && max(abs(mc_bug / mc_ok - 1)) > 0.05),
           pkg = mc_pkg[1:4], ref = mc_ok[1:4],
           note = sprintf("MC error of S1 for studies 1-4 with %d kept draws (48.6 per batch). ratio package/correct over all studies: min %.2f max %.2f. Reference = sd of true batch means / sqrt(50).",
                          n, min(mc_pkg / mc_ok), max(mc_pkg / mc_ok)))
  }
})

# C-hsroc-7: first.run = FALSE can never work: Restore*.txt are created empty (HSROC.R:290-292)
# and the code that would fill them is commented out (HSROC.cpp:411-465); HSROC.R:295 reads them.
cand("C-hsroc-7", {
  d <- sim_gold(seed = 707, N = 6, n = 100, LAMBDA = 2, THETA = 0, beta = 0, s_alpha = 0.5, s_theta = 0.3)
  d1 <- mk_dir("restart")
  run_hsroc(d, d1, 300, 71)
  sz <- file.size(file.path(d1, c("Restore.txt", "Restore2.txt", "Restore3.txt")))
  file.remove(file.path(d1, "alpha.txt"))                 # avoids the interactive overwrite menu
  e <- tryCatch({ run_hsroc(d, d1, 300, 72, first.run = FALSE); "ran" }, error = function(e) conditionMessage(e))
  setwd(.home)
  report("C-hsroc-7", verdict(e != "ran" && all(sz == 0)), pkg = paste("first.run=FALSE:", e), ref = "continues the chain from the last saved state",
         note = sprintf("sizes of Restore.txt/Restore2.txt/Restore3.txt after a completed run: %s bytes", paste(sz, collapse = "/")))
})

# C-hsroc-8: simdata(path=) is accepted and ignored (simdata.R:4; 'path' is never used)
cand("C-hsroc-8", {
  d0 <- mk_dir("sim_cwd"); d1 <- mk_dir("sim_target")
  setwd(d0); set.seed(81)
  invisible(capture.output(s <- simdata(N = 4, n = 60, prev = 0.3, T = 0, L = 2, sd_t = 0.3, sd_a = 0.5, b = 0, path = d1)))
  in0 <- list.files(d0); in1 <- list.files(d1); setwd(.home)
  report("C-hsroc-8", verdict(length(in1) == 0 && length(in0) > 0), pkg = paste0("files in path: ", length(in1), "; files in cwd: ", paste(in0, collapse = ",")),
         ref = "True_values*.txt written to 'path'", note = "")
})

# C-hsroc-9: Metropolis step for beta. (a) HSROC.cpp:186-188: target ratio uses Gamma(shape = n0/2)
# where the conditional is Gamma(n0/2 + 1) once the U(a,b) prior on beta (1/b on exp(beta)) has been
# absorbed in the inverse-gamma proposal => implied prior on beta is proportional to exp(-beta).
# (b) HSROC.cpp:887 passes alpha_rep, filled at :759 BEFORE alpha is redrawn at :844 (stale alpha).
# Reference: an R re-implementation of the same Gibbs sampler with three arms.
cand("C-hsroc-9", {
  d <- sim_gold(seed = 909, N = 6, n = 20, LAMBDA = 2, THETA = 0, beta = 0, s_alpha = 0.5, s_theta = 0.3, prev = 0.5)
  IT <- 20000; BI <- 2000
  d1 <- mk_dir("mh_beta")
  run_hsroc(d, d1, IT, 91, refresh = 100000)
  be_pkg <- rb(d1, "beta.txt", IT)[(BI + 1):IT]; stopifnot(all(is.finite(be_pkg)))
  setwd(.home)
  ref_gibbs <- function(dat, iter, shape_add, stale, seed, bA = -0.75, bB = 0.75) {
    set.seed(seed); dat <- as.matrix(dat); N <- nrow(dat); n <- rowSums(dat)
    t1 <- unlist(lapply(1:N, function(i) rep(c(1, 1, 0, 0), dat[i, ])))
    y  <- unlist(lapply(1:N, function(i) rep(c(1, 0, 1, 0), dat[i, ])))   # gold standard: Y = reference result
    g <- rep(1:N, n)
    lowr <- -3 / 2 - 3 * exp(-bA / 2); upr <- 3 / 2 + 3 * exp(bB / 2)     # HSROC.R:169-170 with prior_LAMBDA=c(-3,3)
    rtn <- function(mu, sd, lo, hi) { pl <- pnorm((lo - mu) / sd); ph <- pnorm((hi - mu) / sd)
      u <- pl + runif(length(mu)) * (ph - pl); qnorm(pmin(pmax(u, 1e-300), 1 - 1e-16)) * sd + mu }
    rtg <- function(shape, scale, lo, hi) { pl <- pgamma(lo, shape, scale = scale); ph <- pgamma(hi, shape, scale = scale)
      qgamma(pl + runif(1) * (ph - pl), shape, scale = scale) }
    TH <- 0; LA <- 2; be <- 0; sa <- 0.5; st <- 0.5; th <- rep(0, N); al <- rep(2, N); out <- numeric(iter)
    n0 <- sum(1 - y); n1 <- sum(y)
    for (it in 1:iter) {
      al_old <- al
      r <- rtn(al[g] * (y - 0.5), exp(be * (y - 0.5)), ifelse(t1 == 1, th[g], lowr), ifelse(t1 == 1, upr, th[g]))
      for (i in 1:N) { ri <- r[g == i]; ti <- t1[g == i]
        th[i] <- rtn(TH, st, max(c(lowr, ri[ti == 0])), min(c(upr, ri[ti == 1]))) }
      v <- exp(2 * be * (y - 0.5))
      A <- 0.25 * as.vector(tapply(1 / v, g, sum)) + 1 / sa^2
      B <- as.vector(tapply(r * (2 * y - 1) / v, g, sum)) + 2 * LA / sa^2
      al <- rnorm(N, B / (2 * A), 1 / sqrt(A))
      LA <- rtn(mean(al), sa / sqrt(N), -3, 3)
      au <- if (stale) al_old else al
      bG <- 0.5 * sum((1 - y) * (r + 0.5 * au[g])^2); bIG <- 0.5 * sum(y * (r - 0.5 * au[g])^2)
      x <- exp(be); can <- 1 / rtg(0.5 * n1, 1 / bIG, exp(-bB), exp(-bA))
      ratio <- dgamma(can, 0.5 * n0 + shape_add, scale = 1 / bG) / dgamma(x, 0.5 * n0 + shape_add, scale = 1 / bG)
      if (is.finite(ratio) && runif(1) < min(1, ratio)) x <- can
      be <- log(x)
      TH <- rtn(mean(th), st / sqrt(N), -1.5, 1.5)
      sa <- sqrt(1 / rtg(N / 2 - 0.5, 1 / (0.5 * sum((al - LA)^2)), 2^-2, 1e20))
      st <- sqrt(1 / rtg(N / 2 - 0.5, 1 / (0.5 * sum((th - TH)^2)), 2^-2, 1e20))
      out[it] <- be
    }
    out
  }
  b0 <- ref_gibbs(d, IT, 0, TRUE, 92)[(BI + 1):IT]     # emulation of the C++ as written
  b1 <- ref_gibbs(d, IT, 1, TRUE, 93)[(BI + 1):IT]     # shape corrected only
  b2 <- ref_gibbs(d, IT, 1, FALSE, 94)[(BI + 1):IT]    # shape corrected and current alpha (valid sampler)
  se <- function(a, b) sqrt(bm_se(a)^2 + bm_se(b)^2)
  z0 <- (mean(be_pkg) - mean(b0)) / se(be_pkg, b0); z2 <- (mean(be_pkg) - mean(b2)) / se(be_pkg, b2)
  report("C-hsroc-9", verdict(abs(z0) < 3 && abs(z2) > 3), pkg = mean(be_pkg), ref = mean(b2),
         note = sprintf("posterior mean of beta, 6 studies x 20 subjects, prior U(-0.75,0.75), %d draws. R emulation of the C++ (shape n0/2, stale alpha): %.4f (z vs package %.2f); shape n0/2+1 only: %.4f; valid sampler: %.4f (z vs package %.2f). Prior-only check by formula: uniform prior mean 0, exp(-beta)-tilted prior mean -0.1808. This block uses 20000 iterations instead of 3000 because the contrast is a mean difference.",
                        IT - BI, mean(b0), z0, mean(b1), mean(b2), z2))
})

# C-hsroc-10: 2 studies with a uniform prior on the variance (or 1 study with the default): the
# precision is drawn by inverse-cdf from Gamma(shape = N/2 - 1 = 0) (HSROC.cpp:955-958, 129-140);
# pgamma(., shape 0) = 1 for both limits, so the draw is always the upper limit 1e10 => sigma = 1e-5.
cand("C-hsroc-10", {
  d <- sim_gold(seed = 1010, N = 2, n = 300, LAMBDA = 2, THETA = 0, beta = 0, s_alpha = 0.8, s_theta = 0.3)
  d1 <- mk_dir("two_studies")
  run_hsroc(d, d1, 1000, 101, prior_sd_alpha = list(0, 2, "v"))
  sa <- rb(d1, "sigma.alpha.txt", 1000); setwd(.home)
  # correct full conditional for N = 2: p(tau) prop. to tau^-1 exp(-tau*S/2) on [1/2, 1e10]; quantiles of sigma for S = 0.5
  S <- 0.5; l <- seq(log(0.5), log(1e10), length.out = 200001); w <- exp(-exp(l) * S / 2); cdf <- cumsum(w) / sum(w)
  q_ref <- sapply(c(0.025, 0.5, 0.975), function(p) exp(l[which(cdf >= p)[1]])^-0.5)
  report("C-hsroc-10", verdict(sd(sa) == 0 && abs(sa[1] - 1e-5) < 1e-9), pkg = range(sa), ref = rev(q_ref),
         note = "range of the sigma_alpha chain (1000 draws) vs 2.5/50/97.5% quantiles of sigma under the correct conditional evaluated at sum((alpha-LAMBDA)^2) = 0.5; the between-study SD of accuracy is pinned at 1e-5")
})

setwd(.home)
unlink(.tmp, recursive = TRUE)
}
write_results("HSROC")
