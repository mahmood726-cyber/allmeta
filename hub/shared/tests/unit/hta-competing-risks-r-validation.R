# SPDX-License-Identifier: GPL-2.0-or-later
# Ported in part or in full from: cmprsk 2.2-12 (GPL (>= 2)).
# Not covered by allmeta's MIT licence. Details: NOTICE.
# Reference for HTA Pro competingRisks.js: cmprsk 2.2-12 routines transcribed to R (cmprsk_port part, checked against
# the package's own tests/test.Rout.save) run on simulated two-cause data.
# R transcription of cmprsk 2.2-12 (GPL >= 2) Fortran routines cinc (cincsub.f) and crst/crstm (crstm.f).
# y sorted ascending. cinc: ic = 1 any failure, icc = 1 failure from the cause of interest.
cinc_R <- function(y, ic, icc) {
  n <- length(y); fk <- 1; v1 <- v2 <- v3 <- 0; f <- 0; v <- 0
  tt <- ff <- vv <- numeric(0); ll <- 1; rs <- n
  while (ll <= n) {
    l <- ll; while (l < n && y[l + 1] == y[ll]) l <- l + 1
    idx <- ll:l; nd1 <- sum(icc[idx]); nd2 <- sum(ic[idx] - icc[idx]); nd <- nd1 + nd2
    if (nd > 0) {
      fkn <- fk * (rs - nd) / rs
      if (nd1 > 0) f <- f + fk * nd1 / rs
      if (nd2 > 0 && fkn > 0) {
        t5 <- if (nd2 > 1) 1 - (nd2 - 1) / (rs - 1) else 1
        t6 <- fk * fk * t5 * nd2 / (rs * rs); t3 <- 1 / fkn; t4 <- f / fkn
        v1 <- v1 + t4 * t4 * t6; v2 <- v2 + t3 * t4 * t6; v3 <- v3 + t3 * t3 * t6
      }
      if (nd1 > 0) {
        t5 <- if (nd1 > 1) 1 - (nd1 - 1) / (rs - 1) else 1
        t6 <- fk * fk * t5 * nd1 / (rs * rs); t3 <- if (fkn > 0) 1 / fkn else 0; t4 <- 1 + t3 * f
        v1 <- v1 + t4 * t4 * t6; v2 <- v2 + t3 * t4 * t6; v3 <- v3 + t3 * t3 * t6
        v <- v1 + f * f * v3 - 2 * f * v2
        tt <- c(tt, y[l]); ff <- c(ff, f); vv <- c(vv, v)
      }
      fk <- fkn
    }
    rs <- n - l; ll <- l + 1
  }
  list(time = tt, est = ff, var = vv)
}
# crst: m = 0 censored, 1 cause of interest, 2 competing; ig = group 1..ng. Returns score s (ng-1) and variance v.
crst_R <- function(y, m, ig, ng, rho = 0) {
  n <- length(y); ng1 <- ng - 1
  rs <- tabulate(ig, ng); s <- numeric(ng1); V <- matrix(0, ng1, ng1)
  f1m <- f1 <- numeric(ng); skmm <- skm <- rep(1, ng); v3 <- numeric(ng); v2 <- matrix(0, ng1, ng); cc <- matrix(0, ng, ng)
  fm <- 0; f <- 0; ll <- 1
  repeat {
    lu <- ll; while (lu < n && y[lu + 1] <= y[ll]) lu <- lu + 1
    d <- matrix(0, 3, ng); for (i in ll:lu) d[m[i] + 1, ig[i]] <- d[m[i] + 1, ig[i]] + 1
    nd1 <- sum(d[2, ]); nd2 <- sum(d[3, ])
    if (nd1 > 0 || nd2 > 0) {
      tr <- 0; tq <- 0
      for (i in 1:ng) if (rs[i] > 0) { td <- d[2, i] + d[3, i]; skm[i] <- skmm[i] * (rs[i] - td) / rs[i]; f1[i] <- f1m[i] + skmm[i] * d[2, i] / rs[i]
        tr <- tr + rs[i] / skmm[i]; tq <- tq + rs[i] * (1 - f1m[i]) / skmm[i] }
      f <- fm + nd1 / tr; fb <- (1 - fm)^rho
      a <- matrix(0, ng, ng)
      for (i in 1:ng) if (rs[i] > 0) { t1 <- rs[i] / skmm[i]
        a[i, i] <- fb * t1 * (1 - t1 / tr); if (a[i, i] != 0) cc[i, i] <- cc[i, i] + a[i, i] * nd1 / (tr * (1 - fm))
        if (i < ng) for (j in (i + 1):ng) if (rs[j] > 0) { a[i, j] <- -fb * t1 * rs[j] / (skmm[j] * tr); if (a[i, j] != 0) cc[i, j] <- cc[i, j] + a[i, j] * nd1 / (tr * (1 - fm)) } }
      for (i in 2:ng) for (j in 1:(i - 1)) { a[i, j] <- a[j, i]; cc[i, j] <- cc[j, i] }
      for (i in 1:ng1) if (rs[i] > 0) s[i] <- s[i] + fb * (d[2, i] - nd1 * rs[i] * (1 - f1m[i]) / (skmm[i] * tq))
      if (nd1 > 0) for (k in 1:ng) if (rs[k] > 0) {
        t4 <- if (skm[k] > 0) 1 - (1 - f) / skm[k] else 1
        t5 <- if (nd1 > 1) 1 - (nd1 - 1) / (tr * skmm[k] - 1) else 1
        t3 <- t5 * skmm[k] * nd1 / (tr * rs[k]); v3[k] <- v3[k] + t4 * t4 * t3
        for (i in 1:ng1) { t1 <- a[i, k] - t4 * cc[i, k]; v2[i, k] <- v2[i, k] + t1 * t4 * t3
          for (j in 1:i) { t2 <- a[j, k] - t4 * cc[j, k]; V[i, j] <- V[i, j] + t1 * t2 * t3 } } }
      if (nd2 > 0) for (k in 1:ng) if (skm[k] > 0 && d[3, k] > 0) {
        t4 <- (1 - f) / skm[k]; t5 <- if (d[3, k] > 1) 1 - (d[3, k] - 1) / (rs[k] - 1) else 1
        t3 <- t5 * (skmm[k]^2) * d[3, k] / (rs[k]^2); v3[k] <- v3[k] + t4 * t4 * t3
        for (i in 1:ng1) { t1 <- t4 * cc[i, k]; v2[i, k] <- v2[i, k] - t1 * t4 * t3
          for (j in 1:i) { t2 <- t4 * cc[j, k]; V[i, j] <- V[i, j] + t1 * t2 * t3 } } }
    }
    if (lu >= n) break
    for (i in ll:lu) rs[ig[i]] <- rs[ig[i]] - 1
    fm <- f; f1m <- f1; skmm <- skm; ll <- lu + 1
  }
  for (i in 1:ng1) for (j in 1:i) for (k in 1:ng) V[i, j] <- V[i, j] + cc[i, k] * cc[j, k] * v3[k] + cc[i, k] * v2[j, k] + cc[j, k] * v2[i, k]
  V[upper.tri(V)] <- t(V)[upper.tri(V)]
  list(s = s, V = V)
}
gray_R <- function(time, status, group, cause, strata = rep(1, length(time)), rho = 0) {
  o <- order(time); time <- time[o]; status <- status[o]; g <- as.integer(factor(group))[o]; strata <- strata[o]; ng <- max(g)
  m <- ifelse(status == 0, 0, ifelse(status == cause, 1, 2)); s <- numeric(ng - 1); V <- matrix(0, ng - 1, ng - 1)
  for (ks in unique(strata)) { w <- strata == ks; z <- crst_R(time[w], m[w], g[w], ng, rho); s <- s + z$s; V <- V + z$V }
  stat <- drop(s %*% solve(V) %*% s); list(stat = stat, df = ng - 1, p = pchisq(stat, ng - 1, lower.tail = FALSE), s = s, V = V)
}
# Fine-Gray regression: R transcription of crrfsv / crrvv (crr.f) for fixed covariates and one censoring group.
# status: 0 censored, 1 cause of interest, 2 competing. Returns coefficients and the robust (sandwich) variance.
crr_R <- function(time, status, X) {
  X <- as.matrix(X); o <- order(time); t2 <- time[o]; ici <- status[o]; X <- X[o, , drop = FALSE]; n <- length(t2); np <- ncol(X)
  # censoring Kaplan-Meier just before each time
  G <- numeric(n); g <- 1; ut <- unique(t2); k <- 1
  for (u in ut) { idx <- which(t2 == u); G[idx] <- g; g <- g * (1 - sum(ici[idx] == 0) / sum(t2 >= u)) }
  wts <- function(i, b) { e <- exp(drop(X %*% b)); w <- ifelse(t2 >= t2[i], e, ifelse(ici > 1, e * G[i] / G, 0)); w }
  ev <- which(ici == 1)
  fsv <- function(b) { ll <- 0; s <- numeric(np); I <- matrix(0, np, np)
    for (i in ev) { w <- wts(i, b); S0 <- sum(w); xbar <- colSums(X * w) / S0; ll <- ll + sum(X[i, ] * b) - log(S0); s <- s + X[i, ] - xbar
      Xc <- sweep(X, 2, xbar); I <- I + crossprod(Xc * sqrt(w)) / S0 }
    list(ll = ll, s = s, I = I) }
  b <- rep(0, np); for (it in 1:100) { q <- fsv(b); st <- solve(q$I, q$s); b <- b + st; if (max(abs(st)) < 1e-13) break }
  q <- fsv(b); e <- exp(drop(X %*% b))
  xb0 <- numeric(n); xbk <- matrix(0, n, np); for (i in ev) { w <- wts(i, b); xb0[i] <- sum(w); xbk[i, ] <- colSums(X * w) }
  v2 <- matrix(0, np, np); ss2 <- numeric(np); qu <- numeric(np); lc <- 1; icrsk <- n
  for (i in 1:n) {
    st1 <- numeric(np)
    for (j in ev) { twt <- if (t2[j] <= t2[i]) e[i] else if (ici[i] > 1) e[i] * G[j] / G[i] else NA
      if (!is.na(twt)) st1 <- st1 - (X[i, ] - xbk[j, ] / xb0[j]) * twt / xb0[j] }
    if (ici[i] == 1) st1 <- st1 + X[i, ] - xbk[i, ] / xb0[i]
    if (i == 1 || t2[i] > t2[i - 1]) { grp <- which(t2 == t2[i])
      if (any(ici[grp] == 0)) { qu <- numeric(np)
        for (j1 in ev[ev >= lc]) { j2 <- which(t2 < t2[i] & ici > 1); tw <- e[j2] * G[j1] / G[j2]; ss4 <- sum(tw); ss3 <- colSums(X[j2, , drop = FALSE] * tw)
          qu <- qu + (ss3 - xbk[j1, ] * ss4 / xb0[j1]) / xb0[j1] }
        for (j in grp) if (ici[j] == 0) ss2 <- ss2 - qu / icrsk^2 } }
    st2 <- ss2; if (ici[i] == 0) st2 <- st2 + qu / icrsk
    st1 <- st1 + st2; v2 <- v2 + tcrossprod(st1)
    if (i < n && t2[i + 1] > t2[i]) { icrsk <- icrsk - (i - lc + 1); lc <- i + 1 }
  }
  h <- solve(q$I); V <- h %*% v2 %*% t(h)
  list(coef = b, var = V, se = sqrt(diag(V)), se_naive = sqrt(diag(h)), ll = q$ll, score = max(abs(q$s)))
}
set.seed(20261217)
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
out <- character(0)
for (i in 1:36) {
  n <- c(20, 40, 80, 150, 250, 60)[1 + i %% 6]; ng <- if (i %% 4 == 3) 3 else 2
  grp <- sample(1:ng, n, replace = TRUE); x <- if (i %% 2) as.numeric(grp == 2) else round(rnorm(n, 50, 10), 1)
  t1 <- rexp(n, 0.08 * exp(0.5 * (grp == 2))); t2 <- rexp(n, 0.05); cen <- if (i %% 5 == 0) rep(Inf, n) else runif(n, 3, 40)
  time <- pmin(t1, t2, cen); status <- ifelse(cen < pmin(t1, t2), 0, ifelse(t1 < t2, 1, 2))
  mode <- i %% 3; time <- switch(mode + 1, signif(time, 8), pmax(0.5, round(time * 2) / 2), pmax(1, round(time)))   # untied / half units / whole units
  if (sum(status == 1) < 6 || sum(status == 2) < 4 || any(table(factor(grp, 1:ng)[status == 1]) < 2)) next
  o <- order(time)
  cif <- lapply(1:2, function(k) cinc_R(time[o], as.integer(status[o] != 0), as.integer(status[o] == k)))
  na <- lapply(1:2, function(k) { te <- sort(unique(time[status == k])); h <- sapply(te, function(t) sum(time == t & status == k) / sum(time >= t)); list(t = te, H = cumsum(h)) })
  gr <- lapply(1:2, function(k) gray_R(time, status, grp, k))
  fg <- tryCatch(crr_R(time, status, cbind(x)), error = function(e) NULL)
  if (is.null(fg) || !is.finite(fg$se) || abs(fg$coef) > 10) next
  out <- c(out, sprintf('{"id":"R%d","n":%d,"ng":%d,"censoring":%s,"time":%s,"status":%s,"group":%s,"x":%s,"cif":[%s],"cumhaz":[%s],"gray":[%s],"crr":{"beta":%s,"se":%s,"se_naive":%s,"score":%s}}',
    i, n, ng, if (any(status == 0)) "true" else "false", arr(time), arr(status), arr(grp), arr(x),
    paste(sapply(cif, function(z) sprintf('{"time":%s,"est":%s,"var":%s}', arr(z$time), arr(z$est), arr(z$var))), collapse = ","),
    paste(sapply(na, function(z) sprintf('{"time":%s,"H":%s}', arr(z$t), arr(z$H))), collapse = ","),
    paste(sapply(gr, function(z) sprintf('{"stat":%s,"df":%d,"p":%s}', num(z$stat), z$df, num(z$p))), collapse = ","),
    num(fg$coef), num(fg$se), num(fg$se_naive), num(fg$score)))
}
cat('{"reference":"cmprsk 2.2-12 cinc, crst and crr routines transcribed to R (GPL >= 2)","r_version":"', R.version.string, '","cases":[\n', paste(out, collapse = ",\n"), '\n]}\n', sep = "")
