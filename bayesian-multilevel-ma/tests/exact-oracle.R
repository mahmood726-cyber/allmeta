# Deterministic (non-Monte-Carlo) reference for the Bayesian three-level model, independent of the app's algebra
# (VALIDATION_PROTOCOL.md Part 2), plus the metafor REML parity values (Part 1).
# Independence from the app: the marginal likelihood is the full multivariate normal N(y; m0 1, s0^2 11' + Sigma)
# evaluated by Cholesky (no Sherman-Morrison, mu not profiled), posterior moments of mu and of mu + u_c come from
# generic Gaussian conditioning on that full covariance, and the 2-D integrals use cubature::hcubature (Genz-Malik)
# rather than Gauss-Kronrod. Quantiles: safeguarded Newton on the reference's own CDF, started from a moment-matched
# guess (never from app output); the final CDF residual is recorded.
# Usage: Rscript --vanilla exact-oracle.R corpus.json exact-oracle.json [fitKeys]
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) >= 2)
suppressPackageStartupMessages({ library(metafor); library(cubature) })
corpus <- jsonlite::fromJSON(args[1], simplifyVector = TRUE)$corpus
priors <- list(
  P1 = list(m0 = 0, s0 = 10, type = "halfnormal", scale = 0.5, df = NA),
  P2 = list(m0 = 0, s0 = 10, type = "halfcauchy", scale = 0.5, df = NA),
  P3 = list(m0 = 0, s0 = 1, type = "halft", scale = 1, df = 3),
  P4 = list(m0 = 0, s0 = 10, type = "invgamma", shape = 2, scale = 0.05, df = NA))
plan <- list(c("K","P1"), c("A","P1"), c("B","P1"), c("C","P1"), c("S1","P1"), c("S2","P1"), c("K","P2"), c("A","P2"), c("K","P3"), c("A","P3"), c("K","P4"), c("A","P4"), c("B","P4"), c("C","P4"))
if (length(args) >= 3) plan <- Filter(function(p) paste(p, collapse = "_") %in% strsplit(args[3], "+", fixed = TRUE)[[1]], plan)
lprior <- function(pr, s) { z <- s / pr$scale
  switch(pr$type, halfnormal = dnorm(s, 0, pr$scale, log = TRUE) + log(2), halfcauchy = dcauchy(s, 0, pr$scale, log = TRUE) + log(2),
         halft = dt(z, pr$df, log = TRUE) + log(2) - log(pr$scale),
         invgamma = pr$shape * log(pr$scale) - lgamma(pr$shape) - (pr$shape + 1) * log(s^2) - pr$scale / s^2 + log(2 * s)) }
vtyp <- function(v) { w <- 1 / v; k <- length(v); (k - 1) * sum(w) / (sum(w)^2 - sum(w^2)) }

refFit <- function(rows, pr) {
  y <- rows$y; v <- rows$v; n <- length(y); cl <- factor(rows$cluster, levels = unique(rows$cluster))
  Z <- model.matrix(~ cl - 1); one <- rep(1, n); zc <- Z[, 1]; vt <- vtyp(v)
  core <- function(sb, sw) {
    V <- pr$s0^2 * tcrossprod(one) + sb^2 * tcrossprod(Z) + diag(sw^2 + v, n)
    R <- chol(V); r <- y - pr$m0
    a <- backsolve(R, r, transpose = TRUE)
    ll <- -0.5 * n * log(2 * pi) - sum(log(diag(R))) - 0.5 * sum(a^2)
    cm <- pr$s0^2 * one; cc <- pr$s0^2 * one + sb^2 * zc
    bm <- backsolve(R, cm, transpose = TRUE); bc <- backsolve(R, cc, transpose = TRUE)
    list(ll = ll, mMu = pr$m0 + sum(bm * a), vMu = pr$s0^2 - sum(bm^2),
         mC = pr$m0 + sum(bc * a), vC = pr$s0^2 + sb^2 - sum(bc^2))
  }
  lpost <- function(sb, sw) core(sb, sw)$ll + lprior(pr, sb) + lprior(pr, sw)
  op <- optim(c(log(0.2), log(0.2)), function(p) -lpost(exp(p[1]), exp(p[2])), control = list(reltol = 1e-12, maxit = 5000))
  L0 <- -op$value; mb <- exp(op$par[1]); mw <- exp(op$par[2])
  cb <- max(mb, 0.02); cw <- max(mw, 0.02)
  map <- function(u, c) c * u / (1 - u); jac <- function(u, c) c / (1 - u)^2
  # vector integrand on the compactified square; f = posterior x Jacobian, scaled by exp(-L0)
  integ <- function(fun, fDim, lowB = c(0, 0), upB = c(1, 1), tol = 1e-9) {
    h <- hcubature(function(u) { sb <- map(u[1], cb); sw <- map(u[2], cw)
      if (!is.finite(sb) || !is.finite(sw)) return(rep(0, fDim))
      cr <- core(sb, sw); f <- exp(cr$ll + lprior(pr, sb) + lprior(pr, sw) - L0) * jac(u[1], cb) * jac(u[2], cw)
      if (!is.finite(f) || f == 0) return(rep(0, fDim))
      o <- f * fun(sb, sw, cr)
      if (!all(is.finite(o))) { if (f < 1e-10) return(rep(0, fDim)) else stop(sprintf("non-finite integrand at sb=%g sw=%g f=%g", sb, sw, f)) }
      o }, lowerLimit = lowB, upperLimit = upB, fDim = fDim, tol = tol, maxEval = 2e6, norm = "INDIVIDUAL")
    h
  }
  t0 <- Sys.time()
  mom <- integ(function(sb, sw, cr) c(1, cr$mMu, cr$vMu + cr$mMu^2, sb, sw, sb^2, sw^2,
                                      sb^2 / (sb^2 + sw^2), sb^2 / (sb^2 + sw^2 + vt)), 9)
  Zn <- mom$integral[1]; E <- mom$integral / Zn
  out <- list(mu_mean = E[2], mu_sd = sqrt(E[3] - E[2]^2), sb_mean = E[4], sw_mean = E[5], icc_mean = E[8], i2b_mean = E[9])
  # mixture quantiles: Newton on F(x) = E[pnorm((x - m)/s)], all seven at once
  targets <- list(mu_q025 = c(0.025, 0), mu_q500 = c(0.5, 0), mu_q975 = c(0.975, 0),
                  pnew_q025 = c(0.025, 1), pnew_q975 = c(0.975, 1), pold_q025 = c(0.025, 2), pold_q975 = c(0.975, 2))
  sdNewApprox <- sqrt(out$mu_sd^2 + E[6] + E[7])
  x <- sapply(targets, function(t) if (t[2] == 0) out$mu_mean + qnorm(t[1]) * out$mu_sd else out$mu_mean + qnorm(t[1]) * sdNewApprox)
  mixMS <- function(sb, sw, cr, kind) switch(kind + 1, c(cr$mMu, sqrt(cr$vMu)), c(cr$mMu, sqrt(cr$vMu + sb^2 + sw^2)), c(cr$mC, sqrt(cr$vC + sw^2)))
  res <- NULL; p <- sapply(targets, `[`, 1)
  sdG <- ifelse(sapply(targets, `[`, 2) == 0, out$mu_sd, sdNewApprox)
  blo <- x - 12 * sdG; bhi <- x + 12 * sdG
  for (it in 1:40) {
    h <- integ(function(sb, sw, cr) { o <- numeric(14); for (j in seq_along(targets)) { ms <- mixMS(sb, sw, cr, targets[[j]][2]); z <- (x[j] - ms[1]) / ms[2]; o[j] <- pnorm(z); o[7 + j] <- dnorm(z) / ms[2] }; o }, 14)
    Fx <- h$integral[1:7] / Zn; fx <- h$integral[8:14] / Zn
    res <- Fx - p
    blo <- ifelse(res < 0, x, blo); bhi <- ifelse(res > 0, x, bhi)
    step <- res / fx; xn <- x - step
    bad <- !is.finite(xn) | xn <= blo | xn >= bhi
    xn[bad] <- (blo[bad] + bhi[bad]) / 2
    done <- max(abs(xn - x)) < 1e-10
    x <- xn
    if (done) break
  }
  for (j in seq_along(targets)) out[[names(targets)[j]]] <- unname(x[j])
  out$mix_newton_iter <- it; out$mix_max_step <- max(abs(step))
  # SD quantiles: CDF over [0, q] x [0, inf), density by 1-D integral; Newton in s
  sdQ <- function(dim, p, start) {
    q <- start; blo <- 0; bhi <- Inf
    for (it in 1:30) {
      uq <- q / ((if (dim == "b") cb else cw) + q)
      lo <- if (dim == "b") c(0, 0) else c(0, 0); up <- if (dim == "b") c(uq, 1) else c(1, uq)
      Fq <- integ(function(sb, sw, cr) 1, 1, lo, up)$integral / Zn
      dens <- hcubature(function(u) { s2 <- map(u, if (dim == "b") cw else cb); if (!is.finite(s2)) return(0)
        sb <- if (dim == "b") q else s2; sw <- if (dim == "b") s2 else q
        exp(lpost(sb, sw) - L0) * jac(u, if (dim == "b") cw else cb) }, 0, 1, tol = 1e-11, maxEval = 2e5)$integral / Zn
      if (Fq < p) blo <- q else bhi <- q
      step <- (Fq - p) / dens; qn <- q - step
      if (!is.finite(qn) || qn <= blo || qn >= bhi) qn <- if (is.finite(bhi)) (blo + bhi) / 2 else 2 * q
      q <- qn
      if (abs(step) < 1e-10 * max(1, q)) break
    }
    list(q = q, it = it, step = step)
  }
  sdb <- sqrt(E[6] - E[4]^2); sdw <- sqrt(E[7] - E[5]^2)
  for (pp in list(list("sb", "b", E[4], sdb), list("sw", "w", E[5], sdw))) for (p in c(0.025, 0.5, 0.975)) {
    st <- max(pp[[3]] + qnorm(p) * pp[[4]], pp[[3]] / 5)
    r <- sdQ(pp[[2]], p, st)
    out[[sprintf("%s_q%03d", pp[[1]], round(p * 1000))]] <- r$q
    out[[sprintf("%s_q%03d_newton", pp[[1]], round(p * 1000))]] <- c(r$it, r$step)
  }
  out$seconds <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
  out$mode <- c(mb, mw); out$hcubature_error_Z <- mom$error[1] / Zn
  out
}

remlFit <- function(rows) {
  d <- data.frame(y = rows$y, v = rows$v, cluster = rows$cluster, es = ave(seq_along(rows$y), rows$cluster, FUN = seq_along))
  r <- rma.mv(y, v, random = ~ 1 | cluster/es, data = d, method = "REML")
  p <- predict(r)
  list(mu = as.numeric(coef(r)), se = r$se, sigma2 = r$sigma2, logLik = as.numeric(logLik(r)),
       ci = c(r$ci.lb, r$ci.ub), pi = c(p$pi.lb, p$pi.ub), k = r$k,
       profileCI = tryCatch({ ci <- confint(r); list(sigma2.1 = unname(ci[[1]]$random[1, ]), sigma2.2 = unname(ci[[2]]$random[1, ])) }, error = function(e) conditionMessage(e)))
}

remls <- list()
for (ds in c("K", "A", "B", "C", "S1", "S2")) remls[[ds]] <- remlFit(as.data.frame(corpus[[ds]]))
fits <- list()
for (pl in plan) { key <- paste(pl, collapse = "_"); cat(key, "... "); fits[[key]] <- refFit(as.data.frame(corpus[[pl[1]]]), priors[[pl[2]]]); cat(round(fits[[key]]$seconds), "s\n") }
jsonlite::write_json(list(
  versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), cubature = as.character(packageVersion("cubature"))),
  priors = priors, reml = remls, exact = fits), args[2], digits = NA, auto_unbox = TRUE, pretty = TRUE)
cat("DONE\n")
