## ---- preamble: load selectMeta (installed on pc2; sourced from CRAN files in cloud webR, where DEoptim is missing) ----
if (requireNamespace("selectMeta", quietly=TRUE)) { suppressWarnings(suppressMessages(library(selectMeta))); HAVE_DE <- TRUE; cat("selectMeta", as.character(packageVersion("selectMeta")), "(installed), DEoptim", as.character(packageVersion("DEoptim")), R.version.string, "\n"); data(education); data(passive_smoking)
} else { for (f in list.files("/host/cran/selectMeta/R", full.names=TRUE)) source(f); load("/host/cran/selectMeta/data/education.rda"); load("/host/cran/selectMeta/data/passive_smoking.rda"); HAVE_DE <- FALSE; cat("selectMeta 1.0.9 (sourced, no DEoptim)\n") }
tc <- function(expr) { w <- character(0); r <- withCallingHandlers(tryCatch(expr, error=function(e) structure(list(err=conditionMessage(e)), class="xerr")), warning=function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }); attr(r, "warn") <- w; r }
iserr <- function(r) inherits(r, "xerr")
quiet <- function(expr) { zz <- file(tempfile(), "w"); sink(zz); on.exit({sink(); close(zz)}); expr }
pex <- function(q, u, theta, sigma2) { eta <- sqrt(u^2+sigma2); z <- qnorm(1-q/2); pnorm((-u*z-theta)/eta) + 1 - pnorm((u*z-theta)/eta) }   # exact P(two-sided p <= q) when Y ~ N(theta, u^2+sigma2)
## the package's Dear-Begg log-likelihood for unsorted data, and a deterministic multi-start optimiser of it (mono=TRUE: weights non-decreasing in the package's order)
ll <- function(par, y, u, lam=2) { n <- length(y); k <- 1+floor(n/2); ts <- abs(y)/u; o <- rev(order(2*pnorm(-ts))); y <- y[o]; u <- u[o]; ts <- ts[o]; DearBeggLoglik(par[1:k], par[k+1], par[k+2], y, u, Hij(par[k+1], par[k+2], y, u, ts)$Hij, lam)$LL }
ref <- function(y, u, lam=2, nst=12, seed=1, mono=FALSE) { set.seed(seed); n <- length(y); k <- 1+floor(n/2); best <- NULL; s <- sd(y)
  tr <- function(p) if (mono) c(rev(cumprod(rev(p[1:k]))), p[k+1], p[k+2]) else p        # monotone: w_k = p_k, w_j = w_{j+1} * p_j, all p in (0,1]
  f <- function(p) { v <- tryCatch(-ll(tr(p), y, u, lam), error=function(e) 1e10); if (!is.finite(v)) 1e10 else v }
  for (i in 1:nst) { st <- c(if (mono) c(runif(k-1, .5, 1), runif(1,.3,1)) else runif(k, .05, 1), rnorm(1, mean(y), s/2), runif(1, 0, 2*s)); o <- nlminb(st, f, lower=c(rep(1e-8,k), -Inf, 0), upper=c(rep(1,k), Inf, Inf), control=list(iter.max=3000, eval.max=6000, rel.tol=1e-13)); if (is.null(best) || o$objective < best$objective) best <- o }
  p <- tr(best$par); list(w=p[1:k], theta=p[k+1], sigma=p[k+2], ll=-best$objective) }
cat("\n==== rw_s_b: selectMeta 1.0.9 - DearBeggMonotoneCItheta() and DearBeggMonotonePvalSelection() (education data, 10 studies) ====\n")
T00 <- proc.time()[3]; el <- function() round(proc.time()[3] - T00)
y <- education$theta; u <- sqrt(2/education$N); n <- length(y); k <- 1 + floor(n/2)
if (HAVE_DE) {
  bm <- ref(y, u, mono=TRUE, nst=20); cat(sprintf("reference monotone optimum (nlminb, 20 starts): theta %.5f sigma %.5f loglik %.4f\n", bm$theta, bm$sigma, bm$ll))
  ## deterministic profile likelihood for theta under the monotone constraint
  prof <- function(th, nst=8) { set.seed(1); best <- Inf; f <- function(p) { v <- tryCatch(-ll(c(rev(cumprod(rev(p[1:k]))), th, p[k+1]), y, u), error=function(e) 1e10); if (!is.finite(v)) 1e10 else v }
    for (i in 1:nst) { st <- if (i == 1) c(pmin(pmax(c(bm$w[-k]/bm$w[-1], bm$w[k]), 1e-6), 1), bm$sigma) else c(runif(k-1, .5, 1), runif(1, .3, 1), runif(1, 0, 1)); o <- nlminb(st, f, lower=c(rep(1e-8, k), 0), upper=c(rep(1, k), Inf), control=list(iter.max=3000, eval.max=6000, rel.tol=1e-13)); best <- min(best, o$objective) }; -best }
  g <- function(th) prof(th) - bm$ll + .5*qchisq(.95, 1)
  lo <- tryCatch(uniroot(g, c(bm$theta - 3, bm$theta), tol=1e-6)$root, error=function(e) NA); up <- tryCatch(uniroot(g, c(bm$theta, bm$theta + 3), tol=1e-6)$root, error=function(e) NA)
  cat(sprintf("reference 95%% profile-likelihood interval for theta: %.4f to %.4f   [%d s]\n", lo, up, el()))
  set.seed(1977); res.edu <- quiet(DearBeggMonotone(y, u, lam=2, maxiter=1000, CR=1, trace=FALSE)); cat(sprintf("DearBeggMonotone as in the help (seed 1977, CR = 1): theta %.5f sigma %.5f loglik %.4f\n", res.edu$theta, res.edu$sigma, res.edu$loglik))
  cat("-- DearBeggProfileLL(z, res) = profile loglik(z) - loglik(max) + 1.92, evaluated repeatedly at the same z (its root is the CI limit) --\n")
  for (z in c(lo, up)) if (is.finite(z)) { vals <- sapply(1:4, function(s) { set.seed(s); DearBeggProfileLL(z, res.edu, lam=2) }); cat(sprintf("z = %.4f (a reference limit, exact value 0): %s   [%d s]\n", z, paste(round(vals, 4), collapse=" "), el())) }
  cat("-- DearBeggMonotoneCItheta(res.edu): same fitted object, different RNG seeds --\n")
  for (s in 1:3) { set.seed(s); tm <- system.time(ci <- quiet(tc(DearBeggMonotoneCItheta(res.edu, lam=2, conf.level=.95))))[3]; cat(sprintf("seed %d: %s   (%.0f s) [%d s]\n", s, if (iserr(ci)) paste("ERROR:", ci$err) else paste(round(ci$ci.theta, 4), collapse=" to "), tm, el())) }
  cat("-- the maxiter argument of DearBeggMonotoneCItheta (documented: iterations of the differential evolution; it is passed to uniroot(), whose own argument is called maxiter) --\n")
  cat("'maxiter' is a formal argument of uniroot():", "maxiter" %in% names(formals(uniroot)), "\n")
  set.seed(1); tm <- system.time(ci5 <- quiet(tc(DearBeggMonotoneCItheta(res.edu, lam=2, maxiter=5))))[3]; cat(sprintf("maxiter = 5: %s (%.0f s; a 5-iteration DE would take well under 1 s per evaluation) ; warnings: %s   [%d s]\n", if (iserr(ci5)) paste("ERROR:", ci5$err) else paste(round(ci5$ci.theta, 4), collapse=" to "), tm, paste(unique(attr(ci5, "warn")), collapse=" | "), el()))
  cat("-- data in other units: y*50, u*50 (theta-hat*50 is beyond the fixed search box [-20, 20]) --\n")
  set.seed(1); r50 <- quiet(tc(DearBeggMonotone(y*50, u*50, trace=FALSE))); if (iserr(r50)) cat("DearBeggMonotone ERROR:", r50$err, "\n") else { cat(sprintf("DearBeggMonotone: theta/50 %.5f sigma/50 %.5f (theta = %.3f)\n", r50$theta/50, r50$sigma/50, r50$theta))
    set.seed(1); ci <- quiet(tc(DearBeggMonotoneCItheta(r50, lam=2))); cat("DearBeggMonotoneCItheta:", if (iserr(ci)) paste("ERROR:", ci$err) else paste(round(ci$ci.theta/50, 4), collapse=" to "), sprintf("  (reference, rescaled: %.4f to %.4f) [%d s]\n", lo, up, el())) }

  cat("\n-- DearBeggMonotonePvalSelection(): null data are generated with rPval() --\n")
  w <- 1/u^2; th.fe <- sum(w*y)/sum(w); Q <- sum(w*(y - th.fe)^2); tau2 <- max(0, (Q - (n-1))/(sum(w) - sum(w^2)/sum(w))); ws <- 1/(u^2 + tau2); theta0 <- sum(ws*y)/sum(ws); sigma0 <- sqrt(tau2)
  cat(sprintf("null parameters (DerSimonian-Laird): theta0 %.4f sigma0 %.4f\n", theta0, sigma0)); MI <- 200
  set.seed(5); t1 <- system.time(r1 <- quiet(DearBeggMonotone(y, u, maxiter=MI, trace=FALSE)))[3]; cat(sprintf("one DearBeggMonotone run with maxiter = %d: %.1f s, loglik %.4f (reference %.4f)\n", MI, t1, r1$loglik, bm$ll))
  M <- max(20, min(120, floor(240/t1))); cat("M =", M, "\n")
  pA <- quiet(tc(DearBeggMonotonePvalSelection(y, u, theta0, sigma0, lam=2, M=M, maxiter=MI)))
  if (iserr(pA)) cat("ERROR:", pA$err, "\n") else { eta0 <- sqrt(u^2 + sigma0^2)
    cat(sprintf("package: p-value %.3f, T0 = min(w) = %.4f, simulated T: mean %.4f, quartiles %s   [%d s]\n", pA$pval, pA$T0, mean(pA$Ti), paste(round(quantile(pA$Ti, c(.25,.5,.75)), 4), collapse=" "), el()))
    cat("simulated null effects (ran.num), per study over the", M, "replicates: sd / sqrt(u^2+sigma0^2) =", round(apply(pA$ran.num, 1, sd)/eta0, 2), " ; pooled", round(sqrt(mean(apply(pA$ran.num, 1, var)/eta0^2)), 3), "(should be 1)\n")
    cat("   share of simulated effects below 0:", round(mean(pA$ran.num < 0), 3), " expected", round(mean(pnorm(-theta0/eta0)), 3), "\n")
    Tb <- rep(NA, M); for (i in 1:M) { seed0 <- (i + 10)^2; set.seed(seed0 + 5e5); yi <- rnorm(n, theta0, eta0); set.seed(seed0); e <- quiet(tc(DearBeggMonotone(y=yi, u=u, lam=2, maxiter=MI, CR=.9, NP=NA, trace=FALSE))); if (!iserr(e)) Tb[i] <- min(e$w) }
    cat(sprintf("same procedure with null effects drawn as rnorm(theta0, sqrt(u^2+sigma0^2)): p-value %.3f, simulated T: mean %.4f, quartiles %s   [%d s]\n", (1 + sum(Tb <= pA$T0, na.rm=TRUE))/(1 + sum(!is.na(Tb))), mean(Tb, na.rm=TRUE), paste(round(quantile(Tb, c(.25,.5,.75), na.rm=TRUE), 4), collapse=" "), el()))
    cat("two-sample tests of the two simulated null distributions of T: KS p =", signif(suppressWarnings(ks.test(pA$Ti, Tb)$p.value), 3), "; Wilcoxon p =", signif(suppressWarnings(wilcox.test(pA$Ti, Tb)$p.value), 3), "\n")
    t0s <- sapply(1:4, function(s) { set.seed(s); min(quiet(DearBeggMonotone(y=y, u=u, lam=2, maxiter=MI, CR=1, trace=FALSE))$w) }); cat("T0 (observed statistic; the function computes it with CR = 1 and no seed) for seeds 1-4:", round(t0s, 4), " => p-values", paste(round(sapply(t0s, function(t0) (1 + sum(pA$Ti <= t0))/(1 + length(pA$Ti))), 3), collapse=" "), sprintf("  [%d s]\n", el())) }
  cat("\n-- a meta-analysis with one large study (z about 10) --\n")
  y2 <- c(y, .30); u2 <- c(u, .03); r <- quiet(tc(DearBeggMonotonePvalSelection(y2, u2, theta0=.3, sigma0=.05, lam=2, M=2, maxiter=20))); cat("DearBeggMonotonePvalSelection(education + one study y = .30, u = .03; theta0 = .3, sigma0 = .05):", if (iserr(r)) paste("ERROR:", r$err) else paste("ran; simulated effects of the large study:", paste(round(r$ran.num[11, ], 4), collapse=" "), "(expected about N(.30, .058))"), sprintf("  [%d s]\n", el()))
} else cat("skipped: DEoptim not available here\n")
