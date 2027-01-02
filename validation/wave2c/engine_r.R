# R side of engine_page.cjs: metafor regtest / lm (Egger), metafor trimfill (L0), the 36-specification grid rebuilt with rma(),
# and the weighted-likelihood (t-mixture) interval by uniroot on the mixture distribution function (independent of the page).
suppressMessages({ library(metafor); library(jsonlite) })
ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
a <- commandArgs(TRUE); inp <- fromJSON(a[1], simplifyVector = FALSE); out <- list()
fit <- function(y, v, m, knha) rma(y, v, method = m, test = if (knha) "adhoc" else "z", control = ctl)
for (d in inp$datasets) {
  y <- unlist(d$yi); s <- unlist(d$sei); v <- s^2; k <- length(y); rec <- list()
  l <- summary(lm(I(y / s) ~ I(1 / s))); cf <- coef(l)
  rt <- regtest(rma(y, v, method = "FE"), model = "lm", predictor = "sei")
  rec$egger <- list(intercept = cf[1, 1], se = cf[1, 2], t = cf[1, 3], p = cf[1, 4], df = l$df[2],
                    regtest_t = as.numeric(rt$zval), regtest_p = rt$pval, regtest_df = rt$dfs)
  rec$trimfill <- list()
  for (m in c("DL", "REML", "PM")) {
    tf <- tryCatch(suppressWarnings(trimfill(rma(y, v, method = m, control = ctl), estimator = "L0")), error = function(e) NULL)
    if (is.null(tf)) { rec$trimfill[m] <- list(NULL); next }
    f2 <- suppressWarnings(rma(tf$yi, tf$vi, method = m, control = ctl))
    rec$trimfill[[m]] <- list(k0 = tf$k0, side = tf$side, mu = as.numeric(f2$beta), se = f2$se, tau2 = f2$tau2, mu_metafor = as.numeric(tf$beta), tau2_metafor = tf$tau2)
  }
  specs <- list()
  dl <- rma(y, v, method = "DL", control = ctl)
  for (est in c("DL", "PM", "REML")) for (knha in c(FALSE, TRUE)) for (rule in c("none", "drop-resid", "drop-imprecise")) {
    idx <- seq_len(k)
    if (rule != "none" && k > 3) {
      if (rule == "drop-imprecise") idx <- setdiff(idx, which.max(s))
      else idx <- setdiff(idx, which.max(abs(y - as.numeric(dl$beta)) / s))
    }
    for (tfl in c(FALSE, TRUE)) {
      yy <- y[idx]; vv <- v[idx]
      f <- tryCatch({
        if (tfl) { tf <- suppressWarnings(trimfill(rma(yy, vv, method = est, control = ctl), estimator = "L0")); yy <- tf$yi; vv <- tf$vi }
        suppressWarnings(fit(yy, vv, est, knha))
      }, error = function(e) NULL)
      if (is.null(f)) { specs[[length(specs) + 1]] <- list(estimator = est, ci = if (knha) "HKSJ" else "z", outlier = rule, tf = tfl, failed = TRUE); next }
      kk <- length(yy); tq <- qt(0.975, kk - 1); sp <- sqrt(f$tau2 + f$se^2)
      specs[[length(specs) + 1]] <- list(estimator = est, ci = if (knha) "HKSJ" else "z", outlier = rule, tf = tfl, theta = as.numeric(f$beta), se = f$se, k = kk,
        ciLo = f$ci.lb, ciHi = f$ci.ub, piLo = as.numeric(f$beta) - tq * sp, piHi = as.numeric(f$beta) + tq * sp, tau2 = f$tau2, Q = f$QE)
    }
  }
  rec$specs <- specs
  ok <- Filter(function(z) is.null(z$failed), specs)
  if (length(ok) == length(specs)) {
    th <- sapply(ok, `[[`, "theta"); sd <- sapply(ok, `[[`, "se"); df <- pmax(1, sapply(ok, `[[`, "k") - 1); n <- length(ok)
    mean_ <- mean(th); within <- mean(sd^2 * ifelse(df > 2, df / (df - 2), Inf)); between <- mean((th - mean_)^2)
    cdf <- function(x) mean(pt((x - th) / sd, df))
    lo <- min(th - 2 * sd * qt(0.999, df)); hi <- max(th + 2 * sd * qt(0.999, df))
    q <- function(p) uniroot(function(x) cdf(x) - p, c(lo, hi), tol = 1e-13)$root
    rec$weighted <- list(theta = mean_, var = within + between, ciLo = q(0.025), ciHi = q(0.975))
    w <- 1 / sd^2; nt <- sum(w * th) / sum(w); nv <- 1 / sum(w)
    rec$naive <- list(theta = nt, var = nv, ciLo = nt - qnorm(0.975) * sqrt(nv), ciHi = nt + qnorm(0.975) * sqrt(nv))
    rec$concordance <- 100 * mean(sapply(ok, function(z) z$ciLo > 0 || z$ciHi < 0))
  }
  out[[as.character(d$id)]] <- rec
}
write_json(out, a[2], auto_unbox = TRUE, digits = NA, null = "null", na = "null")
