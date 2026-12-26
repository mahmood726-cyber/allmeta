# R reference for the statistical methods in the second half of HTA/src/engine/frontierMeta.js
# (classes DistributionalCEA ... MediationAnalysisHTA). Self-contained: generates the cases and prints the
# fixture JSON (hta-frontier-b-r-validation.json) on stdout. R 4.5.1, base R + stats only.
#
#   dcea    Gini, Atkinson, equally-distributed equivalent (EDE): closed forms written out in base R
#   rwe     external-control adjustment: stats::glm(binomial) propensity score, IPTW (weights capped at 10),
#           weighted means, standardised mean differences, Kish effective sample size, Mann-Whitney AUC
#   rmst    restricted mean survival time: independent base-R implementation of the Kaplan-Meier area and
#           the Greenwood-type variance that survRM2::rmst2 uses (survival/survRM2 cannot run in webR)
#   clogit  conditional logit: stats::glm(poisson) with one intercept per choice set (the multinomial-
#           Poisson transformation gives the conditional-logit coefficients and standard errors exactly)
#   bs      Black-Scholes call/put with pnorm
#   small   p-values, Pearson correlation, PPV/NPV, Rubin's rules, discounted population, normal-normal
#           posterior, inverse-variance pooling
set.seed(20261216)
num <- function(x) ifelse(is.na(x), "null", ifelse(is.infinite(x), ifelse(x > 0, "1e999", "-1e999"), formatC(x, digits = 17, format = "g")))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
obj <- function(...) { a <- list(...); paste0("{", paste(sprintf('"%s":%s', names(a), unlist(a)), collapse = ","), "}") }
str <- function(s) paste0('"', s, '"')

# ---------------- dcea ----------------
gini <- function(x) sum(abs(outer(x, x, "-"))) / (2 * length(x)^2 * mean(x))
ede <- function(x, e) { x <- pmax(x, 0.001); if (e == 1) exp(mean(log(x))) else mean(x^(1 - e))^(1 / (1 - e)) }
dcea <- character(0)
for (i in 1:48) {
  n <- sample(2:10, 1); e <- c(0, 0.5, 1, 1.5, 2, 5)[1 + i %% 6]
  base <- if (i %% 12 == 0) rep(70, n) else signif(runif(n, 55, 80), 6)
  gain <- signif(if (i %% 5 == 0) rep(0.3, n) else runif(n, -0.2, 1.5), 5); cost <- signif(runif(n, 0, 20000), 6); wtp <- sample(c(20000, 30000, 50000), 1)
  post <- base + gain
  dcea <- c(dcea, obj(id = i, eps = num(e), wtp = num(wtp), base = arr(base), gain = arr(gain), cost = arr(cost),
    gini0 = num(gini(base)), gini1 = num(gini(post)), atk0 = num(1 - ede(base, e) / mean(base)), atk1 = num(1 - ede(post, e) / mean(post)),
    ede0 = num(ede(base, e)), ede1 = num(ede(post, e)), totalQALY = num(sum(gain)), totalCost = num(sum(cost)), nmb = num(sum(gain) * wtp - sum(cost)),
    edeQALY = num(n * (ede(post, e) - ede(base, e))), eqNMB = num(n * (ede(post, e) - ede(base, e)) * wtp - sum(cost)),
    swfAtk = num(n * ede(post, e)), swfIso = num(if (e == 1) sum(log(post)) else sum(post^(1 - e) / (1 - e)))))
}

# ---------------- rwe ----------------
rwe <- character(0)
for (i in 1:30) {
  n1 <- sample(c(30, 60, 120, 200), 1); n0 <- sample(c(40, 90, 150, 300), 1); p <- 1 + i %% 4
  mk <- function(n, shift) { X <- cbind(age = round(rnorm(n, 60 + 4 * shift, 10)), male = rbinom(n, 1, 0.5 + 0.1 * shift), ldl = round(rnorm(n, 3200 - 150 * shift, 600)), ecog = rbinom(n, 2, 0.3 + 0.1 * shift) + (i %% 7 == 0) * 1e-4 * rnorm(n))[, 1:p, drop = FALSE]; X }
  X1 <- mk(n1, 1); X0 <- mk(n0, 0)
  y1 <- round(rnorm(n1, 12 + 0.05 * (X1[, 1] - 60), 4), 3); y0 <- round(rnorm(n0, 10 + 0.05 * (X0[, 1] - 60), 4), 3)
  X <- rbind(X1, X0); z <- c(rep(1, n1), rep(0, n0))
  fit <- suppressWarnings(glm(z ~ X, family = binomial, control = glm.control(epsilon = 1e-14, maxit = 200)))
  ps <- unname(fitted(fit)); w <- pmin(ifelse(z == 1, 1 / ps, 1 / (1 - ps)), 10)
  wm <- function(v, ww) sum(v * ww) / sum(ww)
  smd0 <- sapply(1:p, function(j) { s <- sqrt((var(X1[, j]) + var(X0[, j])) / 2); (mean(X1[, j]) - mean(X0[, j])) / s })
  smd1 <- sapply(1:p, function(j) { s <- sqrt((var(X1[, j]) + var(X0[, j])) / 2); (wm(X1[, j], w[z == 1]) - wm(X0[, j], w[z == 0])) / s })
  r <- rank(ps); auc <- (sum(r[z == 1]) - n1 * (n1 + 1) / 2) / (n1 * n0)
  rows <- function(Xm, y) paste0("[", paste(sapply(seq_len(nrow(Xm)), function(k) arr(c(Xm[k, ], y[k]))), collapse = ","), "]")
  rwe <- c(rwe, obj(id = i, p = p, trial = rows(X1, y1), rwe = rows(X0, y0), coef = arr(unname(coef(fit))), auc = num(auc),
    trialMean = num(wm(y1, w[z == 1])), rweMean = num(wm(y0, w[z == 0])), smd0 = arr(smd0), smd1 = arr(smd1),
    essTrial = num(sum(w[z == 1])^2 / sum(w[z == 1]^2)), essRwe = num(sum(w[z == 0])^2 / sum(w[z == 0]^2)), minPS = num(min(ps)), maxPS = num(max(ps))))
}

# ---------------- rmst ----------------
km <- function(time, event) { t <- sort(unique(time[event == 1])); Y <- sapply(t, function(u) sum(time >= u)); d <- sapply(t, function(u) sum(time == u & event == 1)); list(t = t, Y = Y, d = d, S = cumprod((Y - d) / Y)) }
rmst1 <- function(time, event, tau) {
  k <- km(time, event); keep <- k$t <= tau; t <- k$t[keep]; S <- k$S[keep]; Y <- k$Y[keep]; d <- k$d[keep]
  grid <- c(0, t, tau); areas <- diff(grid) * c(1, S)
  v <- ifelse(Y - d == 0, 0, d / (Y * (Y - d)))
  tail_area <- rev(cumsum(rev(areas[-1])))                       # area from t_i to tau
  c(rmst = sum(areas), se = sqrt(sum(tail_area^2 * v)))
}
rm <- character(0)
for (i in 1:40) {
  n <- sample(c(12, 25, 60, 150), 1); ties <- i %% 2 == 0
  g <- rep(0:1, length.out = n); tt <- rexp(n, ifelse(g == 1, 0.06, 0.1)); cc <- runif(n, 2, 40)
  time <- pmin(tt, cc); event <- as.integer(tt <= cc); time <- if (ties) pmax(1, round(time)) else signif(time, 6)
  if (i %% 9 == 0) event[which.max(time)] <- 1
  tau_given <- i %% 4 != 0
  tau <- if (tau_given) signif(quantile(time, 0.7), 4) else sort(time)[floor(n * 0.9) + 1]
  r0 <- rmst1(time[g == 0], event[g == 0], tau); r1 <- rmst1(time[g == 1], event[g == 1], tau)
  diff <- r1["rmst"] - r0["rmst"]; sed <- sqrt(r0["se"]^2 + r1["se"]^2); z <- qnorm(0.975)
  lr <- log(r1["rmst"] / r0["rmst"]); slr <- sqrt((r1["se"] / r1["rmst"])^2 + (r0["se"] / r0["rmst"])^2)
  rm <- c(rm, obj(id = i, time = arr(time), event = arr(event), group = arr(g), tauGiven = if (tau_given) "true" else "false", tau = num(unname(tau)),
    rmst0 = num(r0["rmst"]), se0 = num(r0["se"]), rmst1 = num(r1["rmst"]), se1 = num(r1["se"]), diff = num(diff), seDiff = num(sed),
    ci = arr(c(diff - z * sed, diff + z * sed)), p = num(2 * pnorm(-abs(diff / sed))), ratio = num(exp(lr)), ratioCI = arr(exp(c(lr - z * slr, lr + z * slr)))))
}

# ---------------- clogit ----------------
cl <- character(0)
for (i in 1:30) {
  ns <- sample(c(25, 60, 150), 1); k <- 2 + i %% 3; size <- if (i %% 3 == 0) 2 else if (i %% 3 == 1) 3 else NA
  beta <- c(0.8, -0.004, 0.5, -0.6)[1:k]
  set <- integer(0); X <- NULL; ch <- integer(0)
  for (s in 1:ns) {
    m <- if (is.na(size)) sample(2:4, 1) else size
    Xs <- cbind(eff = round(runif(m, 0, 3), 2), cost = round(runif(m, 0, 900)), mode = rbinom(m, 1, 0.5), risk = round(runif(m, 0, 2), 1))[, 1:k, drop = FALSE]
    pr <- exp(Xs %*% beta); pick <- sample(m, 1, prob = pr)
    set <- c(set, rep(s, m)); X <- rbind(X, Xs); ch <- c(ch, as.integer(seq_len(m) == pick))
  }
  fit <- suppressWarnings(glm(ch ~ 0 + factor(set) + X, family = poisson, control = glm.control(epsilon = 1e-14, maxit = 200)))
  idx <- (ns + 1):(ns + k); b <- unname(coef(fit)[idx]); se <- unname(sqrt(diag(vcov(fit)))[idx])
  u <- as.vector(X %*% b); ll <- sum(u[ch == 1]) - sum(tapply(u, set, function(v) log(sum(exp(v)))))
  ll0 <- -sum(log(table(set)))
  cl <- c(cl, obj(id = i, k = k, set = arr(set), chosen = arr(ch), x = paste0("[", paste(apply(X, 1, arr), collapse = ","), "]"),
    coef = arr(b), se = arr(se), logLik = num(ll), aic = num(-2 * ll + 2 * k), bic = num(-2 * ll + k * log(ns)), r2 = num(1 - ll / ll0)))
}

# ---------------- Black-Scholes ----------------
bs <- character(0)
for (i in 1:40) {
  S <- signif(exp(runif(1, log(1e3), log(1e8))), 6); K <- signif(S * exp(runif(1, -1.5, 1.5)), 6); T <- signif(runif(1, 0.25, 15), 4); r <- signif(runif(1, 0, 0.08), 3); sg <- signif(runif(1, 0.05, 0.9), 3)
  d1 <- (log(S / K) + (r + sg^2 / 2) * T) / (sg * sqrt(T)); d2 <- d1 - sg * sqrt(T)
  bs <- c(bs, obj(S = num(S), K = num(K), T = num(T), r = num(r), sigma = num(sg), call = num(S * pnorm(d1) - K * exp(-r * T) * pnorm(d2)), put = num(K * exp(-r * T) * pnorm(-d2) - S * pnorm(-d1))))
}

# ---------------- small closed forms ----------------
sm <- character(0)
for (i in 1:30) {
  eff <- signif(rnorm(1, 0, 1), 5); se <- signif(runif(1, 0.02, 1.5), 5) * if (i %% 10 == 0) 0.01 else 1; z <- qnorm(0.975)
  x <- signif(rnorm(12), 5); y <- signif(0.6 * x + rnorm(12), 5); m3 <- signif(x * y + rnorm(12, 5), 5)
  sens <- runif(1, 0.5, 0.99); spec <- runif(1, 0.5, 0.99); prev <- runif(1, 0.01, 0.6)
  m <- sample(c(2, 5, 20), 1); q <- signif(rnorm(m, 0.3, 0.1), 6); u <- signif(runif(m, 0.01, 0.2), 6)
  qb <- mean(q); T <- mean(u^2) + (1 + 1 / m) * var(q)
  size <- sample(c(1e4, 5e5), 1); hor <- sample(5:20, 1); disc <- signif(runif(1, 0, 0.06), 3); delay <- sample(0:4, 1)
  tt <- delay:(hor - 1); effpop <- if (delay < hor) sum(size * (1 + disc)^(-tt)) else 0
  r1 <- signif(rnorm(1, 0.2, 0.1), 5); s1 <- signif(runif(1, 0.03, 0.2), 5); r2 <- signif(rnorm(1, 0.25, 0.1), 5); s2 <- signif(runif(1, 0.02, 0.3), 5)
  w <- signif(runif(15, 0.2, 9), 5)
  sm <- c(sm, obj(effect = num(eff), se = num(se), p = num(2 * pnorm(-abs(eff / se))), ci = arr(eff + c(-1, 1) * z * se),
    x = arr(x), y = arr(y), m3 = arr(m3), r = num(cor(x, y)), cor3 = arr(c(cor(x, y), cor(x, m3), cor(y, m3))),
    sens = num(sens), spec = num(spec), prev = num(prev), ppv = num(sens * prev / (sens * prev + (1 - spec) * (1 - prev))), npv = num(spec * (1 - prev) / ((1 - sens) * prev + spec * (1 - prev))),
    q = arr(q), u = arr(u), qbar = num(qb), rubinSE = num(sqrt(T)),
    size = num(size), horizon = num(hor), discount = num(disc), delay = num(delay), effpop = num(effpop),
    rct = arr(c(r1, s1)), obs = arr(c(r2, s2)), ivw = arr(c((r1 / s1^2 + r2 / s2^2) / (1 / s1^2 + 1 / s2^2), sqrt(1 / (1 / s1^2 + 1 / s2^2)))),
    fusion = arr(c((r2 / (2 * s2)^2 + r1 / s1^2) / (1 / (2 * s2)^2 + 1 / s1^2), sqrt(1 / (1 / (2 * s2)^2 + 1 / s1^2)))),
    w = arr(w), ess = num(sum(w)^2 / sum(w^2))))
}
cat('{"r_version":', str(R.version.string), ',\n"dcea":[\n', paste(dcea, collapse = ",\n"), '],\n"rwe":[\n', paste(rwe, collapse = ",\n"), '],\n"rmst":[\n', paste(rm, collapse = ",\n"),
    '],\n"clogit":[\n', paste(cl, collapse = ",\n"), '],\n"bs":[\n', paste(bs, collapse = ",\n"), '],\n"small":[\n', paste(sm, collapse = ",\n"), ']}\n', sep = "")
