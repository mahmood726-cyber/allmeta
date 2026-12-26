# Exact posterior of gemtc's random-effects consistency model for normal data, without MCMC.
# Given the heterogeneity sd, every other unknown is jointly normal, so the basic parameters can be integrated
# out in closed form and sd by one-dimensional quadrature. Used to judge the page's sampler (and gemtc's own
# reference summaries) on the three Parkinson examples: arm data, contrast data and both mixed.
#   GEMTC_SRC: path of the gemtc source (CRAN 1.1-2), for data/parkinson*.rdata
#   Rscript normal-exact-reference.R > out.txt
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), "null") }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
s <- function(v) paste0("[", paste0('"', as.character(v), '"', collapse = ","), "]")
root <- Sys.getenv("GEMTC_SRC", "gemtc")

exact <- function(net, base) {
  ab <- net$data.ab; re <- net$data.re
  trts <- sort(unique(c(as.character(ab$treatment), as.character(re$treatment))))
  others <- setdiff(trts, base); nb <- length(others)
  # rows: one per observation. y = X.mu %*% mu + Zt %*% beta + (study effects) + error
  y <- c(); Zt <- NULL; V0 <- NULL; blocks <- list(); om <- 0; pos <- 0
  zrow <- function(t, t0) { z <- numeric(nb); if (t != base) z[match(t, others)] <- 1; if (t0 != base) z[match(t0, others)] <- z[match(t0, others)] - 1; z }
  studies <- list()
  if (!is.null(ab)) for (st in unique(ab$study)) {
    d <- ab[ab$study == st, ]; se <- if (!is.null(d$std.err)) d$std.err else d$std.dev / sqrt(d$sampleSize)
    studies[[length(studies) + 1]] <- list(type = "ab", t = as.character(d$treatment), y = d$mean, e = se)
  }
  if (!is.null(re)) for (st in unique(re$study)) {
    d <- re[re$study == st, ]; b <- which(is.na(d$diff)); d <- rbind(d[b, ], d[-b, ])
    studies[[length(studies) + 1]] <- list(type = "re", t = as.character(d$treatment), y = d$diff[-1], e = d$std.err)
  }
  for (st in studies) { v <- if (st$type == "ab") st$y else c(0, st$y); om <- max(om, max(abs(outer(v, v, "-")))) }
  s.prior <- 15 * om
  n <- sum(sapply(studies, function(st) length(st$y)))
  y <- numeric(n); Zt <- matrix(0, n, nb); Vfix <- matrix(0, n, n); Vre <- matrix(0, n, n)   # Var(y) = Vfix + sd^2 * Vre
  for (st in studies) {
    K <- length(st$t); idx <- pos + seq_along(st$y); y[idx] <- st$y
    A <- (diag(K - 1) + 1) / 2                                # Var(delta[2..K]) / sd^2
    if (st$type == "ab") {
      for (k in 2:K) Zt[idx[k], ] <- zrow(st$t[k], st$t[1])
      Vfix[idx, idx] <- diag(st$e^2, K) + s.prior^2            # error + study baseline prior
      Vre[idx[-1], idx[-1]] <- A
    } else {
      for (k in 2:K) Zt[idx[k - 1], ] <- zrow(st$t[k], st$t[1])
      S <- matrix(if (is.na(st$e[1])) 0 else st$e[1]^2, K - 1, K - 1); diag(S) <- st$e[-1]^2
      Vfix[idx, idx] <- S; Vre[idx, idx] <- A
    }
    pos <- pos + length(st$y)
  }
  Vfix <- Vfix + s.prior^2 * Zt %*% t(Zt)                      # basic parameters integrated out
  # log marginal likelihood of sd, posterior mean and covariance of beta given sd
  cond <- function(sd) {
    V <- Vfix + sd^2 * Vre; R <- chol(V); a <- backsolve(R, forwardsolve(t(R), y)); W <- backsolve(R, forwardsolve(t(R), Zt))
    list(ll = -sum(log(diag(R))) - 0.5 * sum(y * a), m = as.vector(s.prior^2 * t(Zt) %*% a), C = s.prior^2 * diag(nb) - s.prior^4 * t(Zt) %*% W)
  }
  # Gauss-Legendre on (0, om) in panels
  gl <- function(n) { i <- 1:(n - 1); b <- i / sqrt(4 * i^2 - 1); J <- matrix(0, n, n); J[cbind(i, i + 1)] <- b; J[cbind(i + 1, i)] <- b; e <- eigen(J, symmetric = TRUE); list(x = e$values, w = 2 * e$vectors[1, ]^2) }
  g <- gl(40); edges <- om * c(0, 1e-4, 1e-3, 0.005, 0.01, 0.02, 0.04, 0.07, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1)
  xs <- c(); ws <- c()
  for (p in seq_len(length(edges) - 1)) { h <- (edges[p + 1] - edges[p]) / 2; xs <- c(xs, edges[p] + h * (g$x + 1)); ws <- c(ws, h * g$w) }
  cs <- lapply(xs, cond); ll <- sapply(cs, function(c) c$ll); pw <- ws * exp(ll - max(ll)); pw <- pw / sum(pw)
  # contrasts to report: every ordered pair
  out <- list(om = om, trts = trts, sd = list())
  sdm <- sum(pw * xs); out$sd$mean <- sdm; out$sd$sd <- sqrt(sum(pw * (xs - sdm)^2))
  o <- order(xs); cdf <- cumsum(pw[o]); xo <- xs[o]
  # quantiles of sd from the exact cdf: integrate the density panel by panel up to q
  dens <- function(v) sapply(v, function(q) exp(cond(q)$ll - max(ll)))
  tot <- sum(ws * exp(ll - max(ll)))
  cdfsd <- function(q) { val <- 0; for (p in seq_len(length(edges) - 1)) { lo <- edges[p]; hi <- min(edges[p + 1], q); if (hi <= lo) break; h <- (hi - lo) / 2; val <- val + sum(h * g$w * dens(lo + h * (g$x + 1))) }; val / tot }
  out$sd$q <- sapply(c(0.025, 0.25, 0.5, 0.75, 0.975), function(pr) uniroot(function(q) cdfsd(q) - pr, c(1e-9 * om, om), tol = 1e-13)$root)
  full <- function(c) { m <- c(0, c$m); C <- rbind(0, cbind(0, c$C)); names(m) <- c(base, others); dimnames(C) <- list(names(m), names(m)); list(m = m, C = C) }
  fs <- lapply(cs, full); out$rel <- list()
  for (t1 in trts) for (t2 in trts) if (t1 != t2) {
    mu <- sapply(fs, function(q) q$m[t2] - q$m[t1]); va <- sapply(fs, function(q) q$C[t2, t2] + q$C[t1, t1] - 2 * q$C[t1, t2])
    mean <- sum(pw * mu); sdv <- sqrt(sum(pw * (va + mu^2)) - mean^2)
    cdfm <- function(x) sum(pw * pnorm(x, mu, sqrt(va)))
    qs <- sapply(c(0.025, 0.25, 0.5, 0.75, 0.975), function(pr) uniroot(function(x) cdfm(x) - pr, mean + c(-40, 40) * sdv, tol = 1e-13)$root)
    out$rel[[paste0("d.", t1, ".", t2)]] <- list(mean = mean, sd = sdv, q = qs)
  }
  out
}

cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), "\n")
for (case in list(c("parkinson.rdata", "parkinson", "parkinson"), c("parkinson-diff.rdata", "parkinson_diff", "parkinson-diff"), c("parkinson-shared.rdata", "parkinson_shared", "parkinson-shared"))) {
  e <- new.env(); load(file.path(root, "data", case[1]), envir = e); net <- get(case[2], envir = e)
  r <- exact(net, "D")
  cat("ALMEXACT", case[3], paste0('{"data":"', case[2], '","base":"D","om_scale":', f(r$om), ',"trts":', s(r$trts), ',"sd":{"mean":', f(r$sd$mean), ',"sd":', f(r$sd$sd), ',"q":', j(r$sd$q), '},"rel":{',
    paste0(sapply(names(r$rel), function(nm) paste0('"', nm, '":{"mean":', f(r$rel[[nm]]$mean), ',"sd":', f(r$rel[[nm]]$sd), ',"q":', j(r$rel[[nm]]$q), '}')), collapse = ","), '}}'), "\n")
}
cat("ALMEND\n")
