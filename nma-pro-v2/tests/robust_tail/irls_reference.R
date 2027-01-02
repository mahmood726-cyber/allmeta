# Independent Student-t IRLS for the robust t-RE NMA in base R (+ jsonlite to read networks.json), written from the
# documented model; no code shared with the page. y = each study's contrasts against its alphabetically first arm,
# X the basic-parameter design (reference column dropped), V sampling covariance (shared-arm variances), R heterogeneity
# structure (1 on the diagonal, 0.5 between contrasts of one study). Robust weight w_i = (nu+1)/(nu+u_i^2),
# u_i = r_i/sqrt(v_i+tau2). The reweighted model is Gaussian with S(tau2) = D^-1/2 (V + tau2 R) D^-1/2, D = diag(w),
# i.e. diagonal (v_i+tau2)/w_i. beta = GLS, tau2 = the chosen estimator (REML/ML restricted or full log-likelihood,
# DL moment, PM) on S; iterate to a fixed point (1e-12). HKSJ: se * sqrt(max(1, Q/df)).
suppressMessages(library(jsonlite))
args <- commandArgs(trailingOnly = TRUE)
nets <- fromJSON(args[1], simplifyVector = FALSE)

design <- function(net) {
  trts <- sort(unique(unlist(lapply(net$studies, function(s) vapply(s$arms, function(a) a$t, "")))))
  basic <- setdiff(trts, net$reference)
  y <- c(); X <- NULL; sid <- c(); a0v <- c(); akv <- c()
  for (si in seq_along(net$studies)) {
    arms <- net$studies[[si]]$arms
    arms <- arms[order(vapply(arms, function(a) a$t, ""), method = "radix")]
    a0 <- arms[[1]]
    for (k in seq_along(arms)[-1]) {
      y <- c(y, a0$m - arms[[k]]$m); sid <- c(sid, si); a0v <- c(a0v, a0$v); akv <- c(akv, arms[[k]]$v)
      X <- rbind(X, as.numeric(basic == a0$t) - as.numeric(basic == arms[[k]]$t))
    }
  }
  n <- length(y); V <- matrix(0, n, n); R <- matrix(0, n, n)
  for (i in 1:n) for (j in 1:n) if (sid[i] == sid[j]) {
    if (i == j) { V[i, i] <- a0v[i] + akv[i]; R[i, i] <- 1 } else { V[i, j] <- a0v[i]; R[i, j] <- 0.5 }
  }
  list(y = y, X = X, V = V, R = R, n = n, p = length(basic), basic = basic)
}

irls <- function(net) {
  d <- design(net); y <- d$y; X <- d$X; V <- d$V; R <- d$R; n <- d$n; p <- d$p
  nu <- max(3, net$nu); est <- net$estimator; df <- n - p
  S <- function(tau2, w) (V + tau2 * R) / sqrt(outer(w, w))
  gls <- function(tau2, w) {
    Si <- solve(S(tau2, w)); A <- t(X) %*% Si %*% X; Ai <- solve(A)
    beta <- as.vector(Ai %*% t(X) %*% Si %*% y); r <- as.vector(y - X %*% beta)
    list(Si = Si, A = A, Ai = Ai, beta = beta, r = r, Q = as.numeric(t(r) %*% Si %*% r))
  }
  ld <- function(M) as.numeric(determinant(M, logarithm = TRUE)$modulus)
  vbar <- mean(diag(V))
  tau2_of <- function(w) {
    if (est == "FE" || df <= 0) return(0)
    g0 <- gls(0, w)
    if (est == "DL") {
      SX <- g0$Si %*% X; H <- SX %*% g0$Ai %*% t(SX); Rw <- R / sqrt(outer(w, w))
      C <- sum((g0$Si - H) * Rw)
      return(if (C > 0) max(0, (g0$Q - df) / C) else 0)
    }
    if (est == "PM") {
      if (!(g0$Q > df)) return(0)
      lo <- 0; hi <- vbar; while (gls(hi, w)$Q > df) hi <- hi * 2
      for (it in 1:300) { m <- (lo + hi) / 2; if (gls(m, w)$Q > df) lo <- m else hi <- m }
      return((lo + hi) / 2)
    }
    restricted <- est == "REML"
    ll <- function(t) { g <- gls(t, w); v <- -0.5 * (ld(S(t, w)) + g$Q + if (restricted) ld(g$A) else 0); if (is.finite(v)) v else -Inf }
    G <- 60; us <- log(vbar * 1e-10) + (log(vbar * 1e4) - log(vbar * 1e-10)) * (0:G) / G
    vals <- vapply(us, function(u) ll(exp(u)), 0); best <- which.max(vals)
    a <- us[max(1, best - 1)]; b <- us[min(G + 1, best + 1)]
    t <- exp(optimize(function(u) ll(exp(u)), c(a, b), maximum = TRUE, tol = 1e-13)$maximum)
    if (ll(0) >= ll(t)) 0 else t
  }
  w <- rep(1, n); tau2 <- tau2_of(w); g <- gls(tau2, w); it <- 0
  for (it in 1:500) {
    w <- (nu + 1) / (nu + g$r^2 / (diag(V) + tau2))
    t2 <- tau2_of(w); g2 <- gls(t2, w)
    dB <- max(abs(g2$beta - g$beta)); dT <- abs(t2 - tau2); tau2 <- t2; g <- g2
    if (dB < 1e-10 && dT < 1e-10) break
  }
  cf <- if (isTRUE(net$hksj) && df > 0) max(1, g$Q / df) else 1
  list(tau2 = tau2, beta = setNames(g$beta, d$basic), se = setNames(sqrt(diag(g$Ai) * cf), d$basic), iterations = it)
}

out <- list()
for (net in nets) {
  r <- irls(net)
  out[[net$id]] <- list(tau2 = r$tau2, iterations = r$iterations,
    effects = lapply(names(r$beta), function(t) list(t = t, estimate = unname(r$beta[t]), se = unname(r$se[t]))))
}
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA), args[2])
cat("R", R.version.string, "; jsonlite", as.character(packageVersion("jsonlite")), "; networks:", length(nets), "\n")
