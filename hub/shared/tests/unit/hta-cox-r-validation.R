# Independent base-R reference for HTA Pro coxRegression.js (survival::coxph / survreg cannot run in webR).
#  * Cox partial likelihood, Breslow and Efron ties: Newton-Raphson on exact score and information
#  * Breslow baseline cumulative hazard; Harrell's C (pairs comparable when the earlier time is an event; time ties not comparable)
#  * AFT (as survreg: log T = b0 + x'b + sigma * eps; Weibull, log-normal, log-logistic): Newton on the exact
#    gradient and Hessian (stats::deriv-free closed forms), started from optim
set.seed(20261216)
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
cox_parts <- function(beta, X, time, status, ties) {
  p <- ncol(X); eta <- drop(X %*% beta); r <- exp(eta)
  ll <- 0; U <- numeric(p); I <- matrix(0, p, p)
  for (t in sort(unique(time[status == 1]))) {
    R <- time >= t; D <- time == t & status == 1; d <- sum(D)
    S0 <- sum(r[R]); S1 <- colSums(X[R, , drop = FALSE] * r[R]); S2 <- crossprod(X[R, , drop = FALSE] * sqrt(r[R]))
    ll <- ll + sum(eta[D]); U <- U + colSums(X[D, , drop = FALSE])
    if (ties == "breslow" || d == 1) {
      ll <- ll - d * log(S0); U <- U - d * S1 / S0; I <- I + d * (S2 / S0 - tcrossprod(S1 / S0))
    } else {
      D0 <- sum(r[D]); D1 <- colSums(X[D, , drop = FALSE] * r[D]); D2 <- crossprod(X[D, , drop = FALSE] * sqrt(r[D]))
      for (l in 0:(d - 1)) { f <- l / d; a0 <- S0 - f * D0; a1 <- S1 - f * D1; a2 <- S2 - f * D2
        ll <- ll - log(a0); U <- U - a1 / a0; I <- I + a2 / a0 - tcrossprod(a1 / a0) }
    }
  }
  list(ll = ll, U = U, I = I)
}
cox_fit <- function(X, time, status, ties) {
  b <- rep(0, ncol(X))
  for (it in 1:100) { q <- cox_parts(b, X, time, status, ties); step <- solve(q$I, q$U); b <- b + step; if (max(abs(step)) < 1e-13) break }
  q <- cox_parts(b, X, time, status, ties)
  list(beta = b, se = sqrt(diag(solve(q$I))), ll = q$ll, ll0 = cox_parts(b * 0, X, time, status, ties)$ll, score = max(abs(q$U)))
}
breslow_H0 <- function(beta, X, time, status) { r <- exp(drop(X %*% beta)); te <- sort(unique(time[status == 1]))
  h <- sapply(te, function(t) sum(time == t & status == 1) / sum(r[time >= t])); list(t = te, H = cumsum(h)) }
harrell <- function(beta, X, time, status) { s <- drop(X %*% beta); cc <- dd <- tt <- 0
  for (i in which(status == 1)) { j <- which(time > time[i]); cc <- cc + sum(s[i] > s[j]); dd <- dd + sum(s[i] < s[j]); tt <- tt + sum(s[i] == s[j]) }
  (cc + tt / 2) / (cc + dd + tt) }
aft_ll <- function(par, X, time, status, dist) { p <- ncol(X); mu <- par[1] + drop(X %*% par[1 + seq_len(p)]); ls <- par[p + 2]; s <- exp(ls); z <- (log(time) - mu) / s
  lf <- switch(dist, weibull = z - exp(z), lognormal = dnorm(z, log = TRUE), loglogistic = z - 2 * log1p(exp(z)))
  lS <- switch(dist, weibull = -exp(z), lognormal = pnorm(z, lower.tail = FALSE, log.p = TRUE), loglogistic = -log1p(exp(z)))
  sum(ifelse(status == 1, lf - ls - log(time), lS)) }       # density of T, as survreg
aft_fit <- function(X, time, status, dist) {
  p <- ncol(X); f <- function(q) -aft_ll(q, X, time, status, dist)
  st <- c(mean(log(time[status == 1])), rep(0, p), 0)
  o <- optim(st, f, method = "BFGS", control = list(reltol = 1e-14, maxit = 2000)); par <- o$par
  for (it in 1:50) { g <- numDeriv::grad(f, par, method.args = list(r = 6)); H <- numDeriv::hessian(f, par, method.args = list(r = 6)); step <- solve(H, g); par <- par - step; if (max(abs(step)) < 1e-11) break }
  H <- numDeriv::hessian(f, par, method.args = list(r = 6))
  list(par = par, se = sqrt(diag(solve(H))), ll = -f(par)) }
library(numDeriv)
out <- character(0)
for (i in 1:40) {
  n <- c(12, 25, 40, 80, 150, 300)[1 + i %% 6]; p <- 1 + i %% 3
  X <- cbind(rbinom(n, 1, 0.5), rnorm(n, 60, 10), runif(n, 0, 3))[, 1:p, drop = FALSE]; colnames(X) <- c("trt", "age", "score")[1:p]
  b <- c(-0.6, 0.03, 0.4)[1:p]
  T <- rweibull(n, shape = runif(1, 0.7, 2), scale = 12 * exp(-drop(X %*% b))); C <- runif(n, 2, 30)
  time <- pmin(T, C); status <- as.integer(T <= C)
  mode <- i %% 4                                 # 0: continuous times, 1: rounded to 1 decimal, 2: whole numbers (heavy ties), 3: scale x 1000
  time <- switch(mode + 1, signif(time, 8), pmax(0.1, round(time, 1)), pmax(1, round(time)), signif(time * 1000, 8))
  if (sum(status) < p + 3) next
  cf <- lapply(c("breslow", "efron"), function(m) cox_fit(X, time, status, m)); names(cf) <- c("breslow", "efron")
  if (any(!is.finite(unlist(lapply(cf, `[[`, "se")))) || any(abs(unlist(lapply(cf, `[[`, "beta"))) > 15)) next
  cx <- sapply(names(cf), function(m) { f <- cf[[m]]; H <- breslow_H0(f$beta, X, time, status)
    sprintf('"%s":{"beta":%s,"se":%s,"ll":%s,"ll0":%s,"score":%s,"C":%s,"H0t":%s,"H0":%s}', m, arr(f$beta), arr(f$se), num(f$ll), num(f$ll0), num(f$score), num(harrell(f$beta, X, time, status)), arr(H$t), arr(H$H)) })
  af <- sapply(c("weibull", "lognormal", "loglogistic"), function(d) { f <- tryCatch(aft_fit(X, time, status, d), error = function(e) NULL)
    if (is.null(f)) sprintf('"%s":null', d) else sprintf('"%s":{"par":%s,"se":%s,"ll":%s}', d, arr(f$par), arr(f$se), num(f$ll)) })
  out <- c(out, sprintf('{"id":"C%d","n":%d,"covariates":[%s],"time":%s,"event":%s,"x":[%s],%s,%s}', i, n, paste0('"', colnames(X), '"', collapse = ","), arr(time), arr(status),
    paste(apply(X, 2, arr), collapse = ","), paste(cx, collapse = ","), paste(af, collapse = ",")))
}
cat('{"reference":"independent base-R implementation (Cox Breslow/Efron Newton on exact derivatives; AFT maximum likelihood)","r_version":"', R.version.string, '","cases":[\n', paste(out, collapse = ",\n"), '\n]}\n', sep = "")
