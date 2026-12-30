## SPDX-License-Identifier: GPL-2.0-or-later
## Ported in part or in full from: survival 3.8-13 (LGPL (>= 2)).
## Not covered by allmeta's MIT licence. Details: NOTICE.
## registry-survival-r-validation.R - R reference for hub/shared/tests/unit/registry-survival-r-validation.test.mjs
##
## What is checked: every survival statistic the registry-survival page prints from the reconstructed pseudo-IPD
## (shared/vendor/registry-ipd/engine.js): Kaplan-Meier steps, median (survfit rule and the page's interpolated
## median), RMST, the Cox log hazard ratio (Breslow ties), the Aalen-Johansen cumulative incidence and the naive
## 1-KM, the piecewise rate-ratio HR(t), its first-order fractional-polynomial fit and the fixed-effect pool.
##
## References:
##   RMST            survRM2 1.0-5, its own rmst1() code sourced from the CRAN source (SURVRM2_SRC), run on the
##                   Kaplan-Meier fit below.
##   median          survival 3.8-13 survmean() minmin() rule, copied from the CRAN source (print.survfit.R).
##   pooled HR(t)    metafor rma(method = "FE").
##   FP1 fit         stats::lm with weights.
##   KM, Cox, AJ     the survival and cmprsk packages are compiled code and are not available in the bundled
##                   WebR, so these three are an INDEPENDENT R implementation of the published estimators:
##                   Kaplan & Meier 1958 product limit; Cox partial likelihood with Breslow's 1974 tie handling,
##                   maximised by Newton on the exact score and information to |score| < 1e-12; Aalen & Johansen
##                   1978 cumulative incidence.
##
## Run (bundled WebR 4.5.1, as the repo's other checks): node <webR runner> registry-survival-r-validation.R
##   > registry-survival-r-validation.json. With a native R: Rscript registry-survival-r-validation.R > ...json
##   (set SURVRM2_SRC to the R/ folder of the survRM2 source; default /host/cran/survrm2/R).
suppressPackageStartupMessages(library(metafor))

## ---- JSON writer (no jsonlite in WebR) ----
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.16g", x))
J <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (is.null(names(x))) return(paste0("[", paste(vapply(x, J, ""), collapse = ","), "]"))
    return(paste0("{", paste(sprintf("\"%s\":%s", names(x), vapply(x, J, "")), collapse = ","), "}"))
  }
  if (is.character(x)) { s <- sprintf("\"%s\"", x); return(if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) { s <- ifelse(is.na(x), "null", ifelse(x, "true", "false")); return(if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (length(x) == 1) num(x) else paste0("[", paste(num(x), collapse = ","), "]")
}
V <- function(x) structure(as.list(x), names = NULL)   # force a JSON array even for length 1

## ---- independent Kaplan-Meier (product limit), same fields as survival::survfit ----
Surv <- function(time, status) list(time = time, status = status)
km_fit <- function(time, status) {
  ut <- sort(unique(time))
  n.risk <- vapply(ut, function(t) sum(time >= t), 0)
  n.event <- vapply(ut, function(t) sum(time == t & status == 1), 0)
  n.censor <- vapply(ut, function(t) sum(time == t & status == 0), 0)
  surv <- cumprod(1 - n.event / n.risk)
  list(time = ut, n.risk = n.risk, n.event = n.event, n.censor = n.censor, surv = surv)
}
survfit <- function(formula, ...) { s <- eval(formula[[2]], parent.frame()); km_fit(s$time, s$status) }

## survival 3.8-13, print.survfit.R, survmean(): median rule (verbatim)
minmin <- function(y, x) {
  tolerance <- .Machine$double.eps^.5
  keep <- (!is.na(y) & y < (.5 + tolerance))
  if (!any(keep)) NA
  else {
    x <- x[keep]; y <- y[keep]
    if (abs(y[1] - .5) < tolerance && any(y < y[1])) (x[1] + x[min(which(y < y[1]))]) / 2
    else x[1]
  }
}
## the page's interpolated median: straight line between the two KM points that bracket S = 0.5
median_interp <- function(f) {
  i <- which(f$surv <= 0.5 + 1e-12)[1]
  if (is.na(i)) return(NA)
  pt <- if (i == 1) 0 else f$time[i - 1]; ps <- if (i == 1) 1 else f$surv[i - 1]
  if (ps > 0.5 && ps - f$surv[i] > 1e-12) pt + (ps - 0.5) / (ps - f$surv[i]) * (f$time[i] - pt) else f$time[i]
}

## survRM2 rmst1() from the CRAN source, evaluated with the Kaplan-Meier fit above
src <- Sys.getenv("SURVRM2_SRC", "/host/cran/survrm2/R")
source(file.path(src, "rmst1.R"))

## ---- Cox partial likelihood, one binary covariate, Breslow ties: exact Newton ----
cox_breslow <- function(time, status, x) {
  et <- sort(unique(time[status == 1]))
  sc <- function(b) {
    U <- 0; I <- 0
    for (t in et) {
      r <- time >= t; e <- exp(b * x[r]); p <- sum(x[r] * e) / sum(e)
      d <- sum(time == t & status == 1)
      U <- U + sum(x[time == t & status == 1]) - d * p; I <- I + d * (p - p^2)
    }
    c(U, I)
  }
  b <- 0
  for (it in 1:200) {
    s <- sc(b); if (s[2] <= 0) return(list(beta = NA, ok = FALSE))
    b <- b + s[1] / s[2]
    if (!is.finite(b) || abs(b) > 15) return(list(beta = NA, ok = FALSE))
    if (abs(sc(b)[1]) < 1e-12) return(list(beta = b, ok = TRUE, info = sc(b)[2]))
  }
  list(beta = NA, ok = FALSE)
}

## ---- Aalen-Johansen cumulative incidence, causes 1 and 2 ----
aj <- function(time, cause) {
  ut <- sort(unique(time)); S <- 1; c1 <- 0; c2 <- 0; out1 <- out2 <- outS <- numeric(0)
  for (t in ut) {
    n <- sum(time >= t); d1 <- sum(time == t & cause == 1); d2 <- sum(time == t & cause == 2)
    c1 <- c1 + S * d1 / n; c2 <- c2 + S * d2 / n; S <- S * (1 - (d1 + d2) / n)
    out1 <- c(out1, c1); out2 <- c(out2, c2); outS <- c(outS, S)
  }
  list(t = ut, cif1 = out1, cif2 = out2, S = outS)
}

## ---- piecewise-exponential rate ratio with the engine's +0.5 continuity, explicit breaks ----
pw <- function(te, se, tc, sc, breaks) {
  b <- c(0, breaks, Inf); res <- list()
  for (i in seq_len(length(b) - 1)) {
    lo <- b[i]; hi <- b[i + 1]
    tl <- function(t, s) c(d = sum(s == 1 & t > lo & t <= hi), pt = sum(pmax(0, pmin(t, hi) - lo)))
    e <- tl(te, se); c0 <- tl(tc, sc)
    if (e["pt"] <= 0 || c0["pt"] <= 0) next
    lhr <- log(((e["d"] + .5) / e["pt"]) / ((c0["d"] + .5) / c0["pt"]))
    res[[length(res) + 1]] <- list(lo = lo, t_mid = if (is.finite(hi)) (lo + hi) / 2 else lo, logHR = unname(lhr),
      se = unname(sqrt(1 / (e["d"] + .5) + 1 / (c0["d"] + .5))), d_exp = unname(e["d"]), d_ctl = unname(c0["d"]))
  }
  res
}
fp1 <- function(pieces) {
  if (length(pieces) < 2) return(NULL)
  t <- vapply(pieces, function(p) p$t_mid, 0); y <- vapply(pieces, function(p) p$logHR, 0); se <- vapply(pieces, function(p) p$se, 0)
  t[t == 0] <- 1e-6
  best <- NULL
  for (p in c(-2, -1, -0.5, 0, 0.5, 1, 2)) {
    x <- if (p == 0) log(t) else t^p
    if (abs(sum(1 / se^2) * sum(x^2 / se^2) - sum(x / se^2)^2) < 1e-12) next
    m <- lm(y ~ x, weights = 1 / se^2)
    rss <- sum((y - fitted(m))^2 / se^2)
    ## known-variance (meta-analytic) SE of the slope, as metafor rma(y, se^2, mods = ~x, method = "FE")
    w <- 1 / se^2; vb1 <- sum(w) / (sum(w) * sum(w * x^2) - sum(w * x)^2)
    if (is.null(best) || rss < best$rss) best <- list(power = p, b0 = unname(coef(m)[1]), b1 = unname(coef(m)[2]), rss = rss, z_b1 = unname(coef(m)[2]) / sqrt(vb1))
  }
  best
}

## ---- cases ----
set.seed(20261215)
gen_arm <- function(n, rate, cens, digits, scale) {
  t <- rexp(n, rate); c <- if (cens > 0) rexp(n, cens) else rep(Inf, n)
  time <- pmin(t, c); status <- as.integer(t <= c)
  time <- pmax(round(time, digits), 10^(-digits)) * scale
  list(time = time, status = status)
}
designs <- expand.grid(n = c(1, 2, 5, 12, 30, 60), digits = c(0, 1, 6), cens = c(0, 0.5, 3), scale = c(1, 1e-3, 1e4))
designs <- designs[sample(nrow(designs)), ][1:40, ]
cases <- list()
for (k in seq_len(nrow(designs))) {
  g <- designs[k, ]
  ne <- g$n; nc <- max(1, round(g$n * sample(c(0.5, 1, 2), 1)))
  e <- gen_arm(ne, runif(1, .3, 1.5), g$cens * runif(1, .2, 1), g$digits, g$scale)
  c0 <- gen_arm(nc, runif(1, .3, 1.5), g$cens * runif(1, .2, 1), g$digits, g$scale)
  if (k %% 17 == 0) e$status[] <- 0L           # an arm with no events
  if (k %% 23 == 0) c0$status[] <- 1L          # an arm with no censoring
  arm <- function(a) {
    f <- km_fit(a$time, a$status); mx <- max(a$time)
    taus <- c(0.3 * mx, mx, 1.5 * mx, f$time[max(1, length(f$time) %/% 2)])
    cause <- a$status; cz <- which(cause == 0); if (length(cz)) cause[cz[runif(length(cz)) < 0.4]] <- 2L
    A <- aj(a$time, cause)
    fn <- km_fit(a$time, as.integer(cause == 1))
    list(time = V(a$time), status = V(a$status), cause = V(cause),
      km = list(t = V(f$time), S = V(f$surv), nRisk = V(f$n.risk), d = V(f$n.event), c = V(f$n.censor)),
      median = minmin(f$surv, f$time), median_interp = median_interp(f),
      rmst = lapply(taus, function(tau) list(tau = tau, rmst = unname(rmst1(a$time, a$status, tau)$rmst[1]))),
      aj = list(t = V(A$t), cif1 = V(A$cif1), cif2 = V(A$cif2), S = V(A$S)),
      naive1 = V(1 - fn$surv))
  }
  time <- c(e$time, c0$time); status <- c(e$status, c0$status); x <- c(rep(1, ne), rep(0, nc))
  cx <- if (sum(e$status) > 0 && sum(c0$status) > 0) cox_breslow(time, status, x) else list(beta = NA, ok = FALSE)
  ev <- sort(time[status == 1])
  breaks <- if (length(ev) >= 6) unique(c(ev[floor(length(ev) / 3) + 1], ev[floor(2 * length(ev) / 3) + 1])) else if (length(ev)) ev[floor(length(ev) / 2) + 1] else 1
  breaks <- breaks[c(TRUE, diff(breaks) > 0)]
  pieces <- pw(e$time, e$status, c0$time, c0$status, breaks)
  cases[[k]] <- list(id = sprintf("c%03d_n%d_d%d_cens%g_x%g", k, g$n, g$digits, g$cens, g$scale),
    exp = arm(e), ctl = arm(c0),
    cox = list(ok = cx$ok, beta = if (cx$ok) cx$beta else NA, separated = sum(e$status) == 0 || sum(c0$status) == 0),
    breaks = V(breaks), pieces = pieces, fp = fp1(pieces))
}
## fixed-effect pool of the piecewise log HR within matched windows across "trials": metafor
pool <- list()
for (s in 1:12) {
  ids <- sample(which(vapply(cases, function(c) length(c$pieces) >= 2, TRUE)), sample(2:6, 1))
  wins <- lapply(1:2, function(i) {
    y <- vapply(ids, function(j) cases[[j]]$pieces[[i]]$logHR, 0); se <- vapply(ids, function(j) cases[[j]]$pieces[[i]]$se, 0)
    m <- rma(yi = y, sei = se, method = "FE")
    list(logHR = as.numeric(m$beta), se = m$se)
  })
  pool[[s]] <- list(case_index = V(ids - 1), windows = wins)
}
cat(J(list(meta = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), survRM2 = "1.0-5 (rmst1 from CRAN source)",
  survival_minmin = "3.8-13 (print.survfit.R, copied)", km_cox_aj = "independent R implementation", seed = 20261215),
  cases = cases, pool = pool)), "\n")
