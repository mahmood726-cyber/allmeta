# SPDX-License-Identifier: GPL-2.0-only
# Ported in part or in full from: IPDfromKM 0.1.10 (GPL-2 only).
# Not covered by allmeta's MIT licence. Details: NOTICE.
# Reference for HTA guyotIPD.js: the Guyot et al. (2012) algorithm as implemented in IPDfromKM 0.1.10 (getIPD).
# IPDfromKM needs dplyr and survival, which do not load in webR, so the two functions are transcribed to base R:
#   prep_base  = IPDfromKM::preprocess without its outlier-removal step (a digitising aid that is not part of
#                Guyot's algorithm; the page has no such step either)
#   getIPD_base = the body of IPDfromKM::getIPD, loops unchanged, dplyr summaries dropped.
# Parametric fits to the reconstructed data: censored maximum likelihood by optim + Newton (numDeriv).
suppressWarnings(library(numDeriv))
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
prep_base <- function(time, surv, trisk = NULL, nrisk = NULL, totalpts = NULL) {
  o <- order(time); time <- time[o]; surv <- surv[o]
  for (i in seq_along(surv)[-1]) if (surv[i] > surv[i - 1]) surv[i] <- surv[i - 1]
  keep <- !duplicated(cbind(time, surv)); time <- time[keep]; surv <- surv[keep]
  # at most two survival reads per time point: the highest and the lowest
  tt <- numeric(0); ss <- numeric(0)
  for (u in unique(time)) { s <- sort(surv[time == u], decreasing = TRUE); s <- unique(s[c(1, length(s))]); tt <- c(tt, rep(u, length(s))); ss <- c(ss, s) }
  ok <- ss >= 0 & ss <= 1 & tt >= 0; tt <- tt[ok]; ss <- ss[ok]
  if (tt[1] != 0 || ss[1] != 1) { tt <- c(0, tt); ss <- c(1, ss) }
  if (!is.null(nrisk) && !is.null(trisk)) {
    nint <- length(nrisk); while (nint > 1 && nrisk[nint] == 0 && nrisk[nint - 1] == 0) nint <- nint - 1
    nrisk <- nrisk[1:nint]; trisk <- trisk[1:nint]
  } else { nrisk <- totalpts; trisk <- 0 }
  interval <- sapply(tt, function(x) { iv <- 1; i <- 1; while (i < length(trisk)) { i <- i + 1; if (x >= trisk[i]) iv <- i }; iv })
  ivs <- sort(unique(interval))
  riskmat <- data.frame(interval = ivs, lower = sapply(ivs, function(v) min(which(interval == v))), upper = sapply(ivs, function(v) max(which(interval == v))),
                        t.risk = trisk[ivs], n.risk = nrisk[ivs])
  endpts <- if (max(riskmat$t.risk) < max(trisk)) min(nrisk) else NULL
  list(dat = data.frame(time = tt, surv = ss), riskmat = riskmat, endpts = endpts)
}
getIPD_base <- function(prep, tot.events = NULL) {
  dat <- prep[[1]]; riskmat <- prep[[2]]; endpts <- prep[[3]]
  TT <- dat$time; SS <- dat$surv; total <- nrow(dat)
  t.risk <- riskmat[, 4]; lower <- riskmat[, 2]; upper <- riskmat[, 3]; n.risk <- riskmat[, 5]
  ninterval <- nrow(riskmat); ncensor <- rep(0, ninterval); lasti <- rep(1, ninterval)
  cen <- rep(0, total); nhat <- rep(n.risk[1] + 1, total + 1); d <- rep(0, total); KM.hat <- rep(1, total)
  est_cen <- function(ncen, i, low, upp, TT) {
    k <- upp[i] - low[i] + 1
    if (k < 0) stop("Riskmat error: upper<lower")
    if ((k == 0) && (ncen <= 0)) cen <- 0
    if ((k == 0) && (ncen > 0)) cen <- ncen
    if (k > 0) {
      cen <- rep(0, k)
      if (ncen > 0) {
        cen.t <- rep(0, ncen)
        for (j in 1:ncen) cen.t[j] <- TT[low[i]] + j * (TT[upp[(i)]] - TT[low[i]]) / (ncen + 1)
        m <- 0
        for (j in low[i]:upp[i]) { m <- m + 1
          if (is.na(TT[j + 1])) cen[m] <- sum((TT[j] <= cen.t)) else cen[m] <- sum((TT[j] <= cen.t) & (cen.t < TT[j + 1])) }
        cen[is.na(cen)] <- 0
      }
    }
    ncen <- sum(cen); list(cen, ncen)
  }
  if (ninterval > 1) {
    for (i in 1:(ninterval - 1)) {
      ncensor[i] <- round(n.risk[i] * SS[lower[i + 1]] / SS[lower[i]] - n.risk[i + 1])
      while (((nhat[lower[i + 1]] > n.risk[i + 1]) && (ncensor[i] < (n.risk[i] - n.risk[i + 1] + 1))) || ((nhat[lower[i + 1]] < n.risk[i + 1]) && (ncensor[i] > 0))) {
        estcen <- est_cen(ncen = ncensor[i], i = i, low = lower, upp = upper, TT = TT)
        cen[lower[i]:upper[i]] <- estcen[[1]]; ncensor[i] <- estcen[[2]]
        nhat[lower[i]] <- n.risk[i]; las <- lasti[i]
        for (k in lower[i]:upper[i]) {
          if (k == 1) { d[k] <- 0; KM.hat[k] <- 1 } else {
            if (KM.hat[las] != 0) d[k] <- round(nhat[k] * (1 - (SS[k] / KM.hat[las]))) else d[k] <- 0
            KM.hat[k] <- KM.hat[las] * (1 - (d[k] / nhat[k])) }
          nhat[k + 1] <- nhat[k] - d[k] - cen[k]
          if (d[k] != 0) las <- k
          if (nhat[k + 1] < 0) nhat[k + 1] <- 0
        }
        ncensor[i] <- ncensor[i] + (nhat[lower[i + 1]] - n.risk[i + 1])
      }
      n.risk[i + 1] <- nhat[lower[i + 1]]; lasti[(i + 1)] <- las
    }
  }
  if (ninterval > 1) {
    leftd <- 0; mm <- ifelse(is.null(endpts), 0, endpts)
    ncensor[ninterval] <- min(mean(ncensor[1:(ninterval - 1)]) * (TT[total] - t.risk[ninterval]) / (t.risk[ninterval] - t.risk[ninterval - 1]), (n.risk[ninterval] - mm - leftd))
  }
  if (ninterval == 1) ncensor[ninterval] <- 0
  estcen <- est_cen(ncen = ncensor[ninterval], i = ninterval, low = lower, upp = upper, TT = TT)
  cen[lower[ninterval]:upper[ninterval]] <- estcen[[1]]; ncensor[ninterval] <- estcen[[2]]
  nhat[lower[ninterval]] <- n.risk[ninterval]; las <- lasti[ninterval]
  for (k in lower[ninterval]:upper[ninterval]) {
    if (k == 1) { d[k] <- 0; KM.hat[k] <- 1 } else {
      if (KM.hat[las] != 0) d[k] <- round(nhat[k] * (1 - (SS[k] / KM.hat[las]))) else d[k] <- 0
      KM.hat[k] <- KM.hat[las] * (1 - (d[k] / nhat[k])) }
    nhat[k + 1] <- nhat[k] - d[k] - cen[k]
    if (nhat[k + 1] < 0) { nhat[k + 1] <- 0; cen[k] <- nhat[k] - d[k] }
    if (d[k] != 0) las <- k
  }
  time <- numeric(0); status <- integer(0)
  for (i in 1:total) {
    if (d[i] > 0) { time <- c(time, rep(TT[i], d[i])); status <- c(status, rep(1, d[i])) }
    if (cen[i] > 0) { time <- c(time, rep(if (i < total) (TT[i] + TT[i + 1]) / 2 else TT[i], cen[i])); status <- c(status, rep(0, cen[i])) }
  }
  if (nhat[total + 1] > 0) { time <- c(time, rep(TT[total], nhat[total + 1])); status <- c(status, rep(0, nhat[total + 1])) }
  o <- order(time, -status); list(time = time[o], status = status[o], d = d, cen = cen)
}
pfit <- function(time, ev, dist) {
  time <- pmax(time, 1e-10)
  nll <- function(u) { a <- u[1]; b <- exp(u[2])
    l <- switch(dist,
      weibull = ifelse(ev == 1, dweibull(time, b, exp(a), log = TRUE), pweibull(time, b, exp(a), lower.tail = FALSE, log.p = TRUE)),
      lognormal = ifelse(ev == 1, dlnorm(time, a, b, log = TRUE), plnorm(time, a, b, lower.tail = FALSE, log.p = TRUE)),
      loglogistic = { z <- (time / exp(a))^b; ifelse(ev == 1, log(b) - a + (b - 1) * (log(time) - a) - 2 * log1p(z), -log1p(z)) })
    v <- -sum(l); if (is.finite(v)) v else 1e15 }
  lt <- log(time[ev == 1]); o <- optim(c(mean(lt), 0), nll, method = "BFGS", control = list(reltol = 1e-15, maxit = 1000)); u <- o$par
  for (k in 1:8) { st <- try(solve(hessian(nll, u), grad(nll, u)), silent = TRUE); if (inherits(st, "try-error") || max(abs(st)) > 1) break; u <- u - st; if (max(abs(st)) < 1e-10) break }
  p <- switch(dist, weibull = c(exp(u[2]), exp(u[1])), lognormal = c(u[1], exp(u[2])), loglogistic = c(exp(u[1]), exp(u[2])))
  list(p = p, ll = -nll(u))
}
km_points <- function(time, ev) { ts <- sort(unique(time[ev == 1])); s <- 1; out <- numeric(0)
  for (t in ts) { s <- s * (1 - sum(time == t & ev == 1) / sum(time >= t)); out <- c(out, s) }; list(time = ts, surv = out) }
set.seed(20261216)
out <- character(0); id <- 0
for (n in c(40, 90, 200, 400)) for (shape in c(0.8, 1.5)) for (cens in c("light", "heavy", "admin")) {
  id <- id + 1; t0 <- rweibull(n, shape, 12)
  cc <- switch(cens, light = runif(n, 10, 60), heavy = runif(n, 1, 25), admin = rep(18, n))
  time <- round(pmin(t0, cc), 2); ev <- as.integer(t0 <= cc); km <- km_points(time, ev)
  variant <- c("full", "thin", "norisk", "coarse")[1 + id %% 4]
  kt <- km$time; ks <- round(km$surv, 4)
  if (variant == "thin") { keep <- unique(c(seq(1, length(kt), by = 3), length(kt))); kt <- kt[keep]; ks <- ks[keep] }
  tmax <- max(time); nr <- switch(variant, coarse = 3, 6)
  trisk <- round(seq(0, tmax, length.out = nr + 1)[1:nr], 1); nrisk <- sapply(trisk, function(t) sum(time >= t))
  if (variant == "norisk") { pr <- prep_base(kt, ks, totalpts = n); trisk <- 0; nrisk <- n } else pr <- prep_base(kt, ks, trisk, nrisk)
  r <- getIPD_base(pr)
  ex <- sum(r$status) / sum(pmax(r$time, 1e-10)); fits <- sprintf('"exponential":{"p":[%s],"ll":%s}', num(ex), num(sum(r$status) * log(ex) - ex * sum(pmax(r$time, 1e-10))))
  for (dn in c("weibull", "lognormal", "loglogistic")) { f <- pfit(r$time, r$status, dn); fits <- c(fits, sprintf('"%s":{"p":%s,"ll":%s}', dn, arr(f$p), num(f$ll))) }
  out <- c(out, sprintf('{"id":"G%d","n":%d,"variant":"%s","censoring":"%s","km":{"time":%s,"surv":%s},"trisk":%s,"nrisk":%s,"ipd":{"time":%s,"status":%s},"nEvents":%d,"fits":{%s}}',
    id, n, variant, cens, arr(kt), arr(ks), arr(trisk), arr(nrisk), arr(r$time), arr(r$status), sum(r$status), paste(fits, collapse = ",")))
}
writeLines(paste0('{"source":"base R 4.5.1 (webR): IPDfromKM 0.1.10 getIPD transcribed to base R; censored ML by optim + Newton","cases":[', paste(out, collapse = ",\n"), "]}"), "hta-guyot-ipd-r-validation.json")
cat("done", length(out), "\n")
