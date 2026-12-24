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
# CopulaREMADA 1.8.1 candidates (lane C source audit). Deterministic unless a seed is shown.
# Line numbers refer to CopulaREMADA_1.8.1/R/<file>.
# ---------------------------------------------------------------------------------------------
if (!requireNamespace("CopulaREMADA", quietly = TRUE)) {
  for (i in 1:5) report(sprintf("C-cop-%d", i), "SKIPPED", NA, NA, "package CopulaREMADA not installed")
} else {
suppressWarnings(suppressMessages(library(CopulaREMADA)))
cat("CopulaREMADA version", as.character(packageVersion("CopulaREMADA")), "\n")
nq <- 15
gl <- statmod::gauss.quad.prob(nq, "uniform")
mgrid2 <- matlab::meshgrid(gl$n, gl$n)
mgrid3 <- matlab::meshgrid(gl$n, gl$n, gl$n, nargout = 3)

# data with a prevalence margin, positive (Se, prevalence) association
set.seed(4101)
Nst <- 15
z1 <- rnorm(Nst); z2 <- -0.5 * z1 + sqrt(0.75) * rnorm(Nst); z3 <- 0.6 * z1 + 0.8 * rnorm(Nst)
se <- plogis(1.2 + 0.6 * z1); sp <- plogis(2 + 0.5 * z2); pr <- plogis(-0.4 + 0.5 * z3)
ntot <- 150 + rpois(Nst, 80); n1 <- rbinom(Nst, ntot, pr); n2 <- ntot - n1
TP <- rbinom(Nst, n1, se); FN <- n1 - TP; TN <- rbinom(Nst, n2, sp); FP <- n2 - TN
NEP <- rep(0, Nst); NEN <- rep(0, Nst)

# C-cop-1: VineCopulaREMADA.norm/.beta hand the pair copulas to the likelihood in the order
# (12, 23, 13) while the likelihood's arguments are (12, 13, 23): MLest.R:80-82 and 143-145 vs
# the signatures at MLest.R:14-16 and 87-89. The copula asked for (1,3) is used for (2,3|1) and
# vice versa. Check: run the package wrapper with nlm replaced by "evaluate the objective at the
# start values" and compare with the internal likelihood evaluated in both argument orders.
cand("C-cop-1", {
  one <- function(wrapper, ll) {
    f <- wrapper; env <- new.env(parent = environment(f))
    # stand-in for nlm: evaluate the objective once, at the start values with fixed dependence
    # parameters tau12 = -0.3, tau13 = 0.3, tau23|1 = 0.2 (all valid for Clayton and Frank)
    env$nlm <- function(f, p, ..., hessian = FALSE) { p[7:9] <- c(-0.3, 0.3, 0.2); list(estimate = p, minimum = f(p, ...)) }
    environment(f) <- env
    est <- f(TP, FN, FP, TN, gl, mgrid3, qcondcop12 = qcondbvn, qcondcop13 = qcondcln, qcondcop23 = qcondfrk,
             tau2par12 = tau2par.bvn, tau2par13 = tau2par.cln, tau2par23 = tau2par.frk)
    spec <- ll(est$estimate, TP, FN, FP, TN, NEP, NEN, gl, mgrid3, qcondbvn, qcondcln, qcondfrk, tau2par.bvn, tau2par.cln, tau2par.frk)
    swap <- ll(est$estimate, TP, FN, FP, TN, NEP, NEN, gl, mgrid3, qcondbvn, qcondfrk, qcondcln, tau2par.bvn, tau2par.frk, tau2par.cln)
    c(pkg = est$minimum, as_specified = spec, swapped = swap)
  }
  a <- one(CopulaREMADA::VineCopulaREMADA.norm, CopulaREMADA:::vineloglik.norm)
  b <- one(CopulaREMADA::VineCopulaREMADA.beta, CopulaREMADA:::vineloglik.beta)
  ok <- function(v) is.finite(v[1]) && abs(v[1] - v[3]) < 1e-8 * max(1, abs(v[1])) && abs(v[1] - v[2]) > 1e-4
  report("C-cop-1", verdict(ok(a) && ok(b)), pkg = c(a[1], b[1]), ref = c(a[2], b[2]),
         note = sprintf("negative log-likelihood at one fixed parameter point, request: cop13 = Clayton, cop23 = Frank (norm, beta margins). Package objective equals the likelihood with 13 and 23 exchanged: %.6f, %.6f. Reference = likelihood with the copulas as requested.", a[3], b[3]))
})

# C-cop-2: tvine.vuong.norm, tvine2.vuong.norm and tvine2.vuong.beta cannot run: tvinepmf.norm has an
# extra argument 'perm' (vine-vuong.R:72) that no caller supplies (vine-vuong.R:182), and the tvine2
# functions also leave out NEP, NEN (vine-vuong.R:213, 216, 229). Reference: the statistic computed
# by hand from the internal pmf functions.
cand("C-cop-2", {
  p1 <- c(0.77, 0.88, 0.41, 0.6, 0.5, 0.5, -0.3, 0.3, 0.1); p2 <- p1[1:8]
  g <- function(expr) tryCatch({ r <- expr; paste("z =", r$z) }, error = function(e) paste("error:", conditionMessage(e)))
  r1 <- g(tvine.vuong.norm(qcondbvn, qcondbvn, tau2par.bvn, tau2par.bvn, p1, p2, TP, FN, FP, TN, gl, mgrid3))
  r2 <- g(tvine2.vuong.norm(qcondbvn, qcondfrk, tau2par.bvn, tau2par.frk, p2, p2, TP, FN, FP, TN, gl, mgrid3))
  r3 <- g(tvine2.vuong.beta(qcondbvn, qcondfrk, tau2par.bvn, tau2par.frk, p2, c(p2[1:3], 0.1, 0.1, 0.1, p2[7:8]), TP, FN, FP, TN, gl, mgrid3))
  r4 <- g(tvine.vuong.beta(qcondbvn, qcondbvn, tau2par.bvn, tau2par.bvn, p1, c(p2[1:3], 0.1, 0.1, 0.1, p2[7:8]), TP, FN, FP, TN, gl, mgrid3))
  prob1 <- CopulaREMADA:::vinepmf.norm(p1, TP, FN, FP, TN, NEP, NEN, gl, mgrid3, qcondbvn, qcondbvn, qcondbvn, tau2par.bvn, tau2par.bvn, tau2par.bvn)
  prob2 <- CopulaREMADA:::tvinepmf.norm(p2, TP, FN, FP, TN, NEP, NEN, NULL, gl, mgrid3, qcondbvn, qcondbvn, tau2par.bvn, tau2par.bvn)
  m <- log(prob2 / prob1); n <- length(m); z_ref <- sqrt(n) * (mean(m) + 1 / n) / sd(m)
  bad <- function(r) grepl("^error", r)
  report("C-cop-2", verdict(bad(r1) && bad(r2) && bad(r3)), pkg = paste0("tvine.vuong.norm -> ", r1, " | tvine2.vuong.norm -> ", r2, " | tvine2.vuong.beta -> ", r3),
         ref = sprintf("tvine.vuong.norm z = %.3f (by hand from the internal pmfs)", z_ref),
         note = paste("control, the only one of the four that is wired correctly: tvine.vuong.beta ->", r4))
})

# C-cop-3: SROC.beta / SROC.norm draw both families of quantile-regression curves with the same
# function qcondcop = C_{2|1}^{-1} (SROC.R:36 and 38; 88 and 90). For the 90 and 270 degree rotated
# Clayton copulas C_{1|2} differs from C_{2|1}, so the curves "Se given Sp" are not q-quantile curves.
# Reference: numerical integration of the package's own copula density.
cand("C-cop-3", {
  th <- tau2par.cln90(-0.5)                      # = -2
  v0 <- c(0.2, 0.3, 0.5, 0.8); q <- 0.5
  ustar <- qcondcln90(q, v0, th)                 # what SROC.* uses as the median of U1 given U2 = v0
  cp <- sapply(seq_along(v0), function(i) integrate(function(u) dcln90(u, v0[i], th), 0, ustar[i], rel.tol = 1e-10)$value)
  u_ok <- qcondcln270(q, v0, th)                 # 1 - C^{-1}(1-q | v0): the inverse of C_{1|2} for the 90 degree rotation
  cp_ok <- sapply(seq_along(v0), function(i) integrate(function(u) dcln90(u, v0[i], th), 0, u_ok[i], rel.tol = 1e-10)$value)
  u0 <- c(0.2, 0.3, 0.5, 0.8); vstar <- qcondcln90(q, u0, th)      # control: the other direction is right
  cp2 <- sapply(seq_along(u0), function(i) integrate(function(v) dcln90(u0[i], v, th), 0, vstar[i], rel.tol = 1e-10)$value)
  # confirm that SROC.beta really calls qcondcop(q, v, th) for the U1-given-U2 curves
  used <- tryCatch({
    calls <- list()
    recq <- function(p, u, cpar) { calls[[length(calls) + 1]] <<- list(p = p, u = u); qcondcln90(p, u, cpar) }
    grDevices::pdf(NULL)
    SROC.beta(c(0.8, 0.9, 0.1, 0.1, -0.5), dcln90, recq, tau2par.cln90, TP, FN, FP, TN)
    grDevices::dev.off()
    vgrid <- pbeta(seq(0.001, 0.999, length = 100), 0.9 / 0.1 - 0.9, (1 - 0.9) * (1 - 0.1) / 0.1)   # cdf of the Sp margin
    sprintf("SROC.beta made %d qcondcop calls; call 1 conditions on the Sp-margin grid: %s", length(calls), isTRUE(all.equal(calls[[1]]$u, vgrid)))
  }, error = function(e) { try(grDevices::dev.off(), silent = TRUE); paste("SROC.beta trace failed:", conditionMessage(e)) })
  report("C-cop-3", verdict(max(abs(cp - q)) > 0.02 && max(abs(cp_ok - q)) < 1e-6 && max(abs(cp2 - q)) < 1e-6), pkg = cp, ref = rep(q, length(v0)),
         note = sprintf("P(U1 <= curve | U2 = 0.2,0.3,0.5,0.8) for the 'median' curve, tau = -0.5, Clayton rotated 90: should be 0.5. Curve values used %s; correct values %s. Control (U2 given U1): %s. %s",
                        .fmt(ustar), .fmt(u_ok), .fmt(cp2), used))
})

# C-cop-4 (methodology): rCopulaREMADA.norm/.beta set TP = round(n1 * x1), TN = round(n2 * x2)
# (rCopulaREMADA.R:17-18 and 36-37): there is no binomial sampling, although the model that is
# fitted has TP ~ Binomial(n1, x1). (rFactorCopulaREMADA.* in the same package does use rbinom.)
cand("C-cop-4", {
  set.seed(4104)
  s <- rCopulaREMADA.norm(400, p = c(0.7, 0.9), si = c(1e-8, 1e-8), tau = -0.5, rcop = rfrk, tau2par = tau2par.frk)
  n1 <- s$TP + s$FN
  exact <- mean(s$TP == round(n1 * 0.7))
  vr <- var(s$TP - n1 * 0.7); v_bin <- mean(n1 * 0.7 * 0.3)
  report("C-cop-4", verdict(exact == 1), pkg = vr, ref = v_bin,
         note = sprintf("between-study SD set to 1e-8 so that every study has Se = 0.7: Var(TP - 0.7*n1) over 400 simulated studies vs the binomial value mean(n1*0.7*0.3); share of studies with TP exactly round(0.7*n1): %.3f", exact))
})

# C-cop-5: start values. CopulaREMADA.norm/.beta start the dependence parameter at the sample Kendall
# tau (CopulaREMADA.R:42-44, 129-132) and the likelihood returns the constant 1e10 for |tau| >= 0.95
# (CopulaREMADA.R:16, 96). With 2 or 3 studies tau is often exactly +-1: nlm starts on the flat
# penalty and hands back the start values as the "estimate".
cand("C-cop-5", {
  tp <- c(40, 45, 48); fn <- c(10, 5, 2); tn <- c(90, 80, 70); fp <- c(10, 20, 30)   # Se up, Sp down: tau = -1
  est <- suppressWarnings(CopulaREMADA.norm(tp, fn, fp, tn, gl, mgrid2, qcondbvn, tau2par.bvn))
  ll_ref <- CopulaREMADA:::loglik.norm(c(est$estimate[1:4], -0.9), tp, fn, fp, tn, gl, mgrid2, qcondbvn, tau2par.bvn)
  report("C-cop-5", verdict(est$minimum >= 1e10 && is.finite(ll_ref) && ll_ref < 1e9), pkg = est$minimum, ref = ll_ref,
         note = sprintf("3 studies; returned 'minimum' vs the negative log-likelihood at the same margins with tau = -0.9. nlm code %s, iterations %s, returned tau %s", est$code, est$iterations, .fmt(est$estimate[5])))
})
}
write_results("CopulaREMADA")
