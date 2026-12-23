# Independent R reference for HTA/src/engine/calibration.js (CalibrationEngine).
# Self-contained base R; prints JSON. Run: Rscript hta-calibration-r-validation.R > hta-calibration-r-validation.json
#
# Model: three-state cohort (healthy H, sick S, dead D), cycle length 1, everyone starts in H.
#   P = [[1-p_hs-p_hd, p_hs, p_hd], [0, 1-p_sd, p_sd], [0, 0, 1]];  trace_t = (1,0,0) %*% P^t
# Targets: proportion in a state at cycle t ("survival"/"prevalence"), 1 - dead ("cumulative_survival"), dead ("mortality").
# Likelihood: independent normal, log L = sum_i w_i * dnorm(obs_i, pred_i, se_i, log = TRUE).
# References: optimize()/optim() from many starts for the maximum; exhaustive grid for the grid search;
# numerical quadrature of the posterior for the Metropolis sampler; pchisq for the fit test.
set.seed(20261217)
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0('"', x, '"', collapse = ","), "]")

PN <- c("p_hs", "p_sd", "p_hd")
trace_mat <- function(p, tmax) {                       # rows t = 0..tmax, columns H S D
  P <- matrix(c(1 - p[1] - p[3], p[1], p[3], 0, 1 - p[2], p[2], 0, 0, 1), 3, byrow = TRUE)
  out <- matrix(0, tmax + 1, 3); x <- c(1, 0, 0); out[1, ] <- x
  for (t in 1:tmax) { x <- as.vector(x %*% P); out[t + 1, ] <- x }
  out
}
trace_closed <- function(p_hs, p_sd, p_hd, t) {         # closed form, vectorised over parameters
  a <- 1 - p_hs - p_hd; b <- 1 - p_sd
  H <- a^t
  S <- ifelse(abs(a - b) < 1e-12, p_hs * t * a^(t - 1), p_hs * (a^t - b^t) / (a - b))
  cbind(H = H, S = S, D = 1 - H - S)
}
stopifnot(max(abs(trace_mat(c(0.11, 0.23, 0.02), 20)[13, ] - trace_closed(0.11, 0.23, 0.02, 12))) < 1e-14)

pred <- function(p, tg) {
  tr <- trace_mat(p, 20)
  sapply(seq_len(nrow(tg)), function(i) {
    row <- tr[tg$time[i] + 1, ]
    switch(tg$type[i], survival = , prevalence = row[match(tg$state[i], c("H", "S", "D"))],
           cumulative_survival = 1 - row[3], mortality = row[3])
  })
}
loglik <- function(p, tg) sum(tg$weight * dnorm(tg$observed, pred(p, tg), tg$se, log = TRUE))
gof <- function(p, tg, k) {
  pr <- pred(p, tg); e <- pr - tg$observed; n <- nrow(tg)
  chi2 <- sum((e / tg$se)^2); ll <- loglik(p, tg)
  list(pred = pr, loglik = ll, r2 = 1 - sum(e^2) / sum((tg$observed - mean(tg$observed))^2), rmse = sqrt(mean(e^2)),
       chi2 = chi2, df = n - k, p = if (n - k > 0) pchisq(chi2, n - k, lower.tail = FALSE) else NA,
       aic = 2 * k - 2 * ll, bic = k * log(n) - 2 * ll)
}
make_targets <- function(ptrue, n, noise) {
  type <- sample(c("survival", "prevalence", "cumulative_survival", "mortality"), n, replace = TRUE)
  type[1] <- "prevalence"; if (n > 1) type[2] <- "cumulative_survival"
  state <- ifelse(type == "survival", "H", ifelse(type == "prevalence", "S", NA))
  repeat { time <- sample(1:20, n, replace = TRUE); if (!any(duplicated(paste(type, time)))) break }
  tg <- data.frame(type = type, state = state, time = time, stringsAsFactors = FALSE)
  tg$weight <- sample(c(1, 1, 0.5, 2), n, replace = TRUE)
  mu <- pred(ptrue, tg)
  tg$se <- pmax(0.03 * mu, 0.004)
  tg$observed <- mu + noise * tg$se * rnorm(n)
  tg
}
tg_json <- function(tg) paste0("[", paste(sprintf('{"type":"%s","state":%s,"time":%d,"observed":%s,"se":%s,"weight":%s}',
  tg$type, ifelse(is.na(tg$state), "null", paste0('"', tg$state, '"')), tg$time, num(tg$observed), num(tg$se), num(tg$weight)), collapse = ","), "]")
gof_json <- function(g) sprintf('{"pred":%s,"loglik":%s,"r2":%s,"rmse":%s,"chi2":%s,"df":%d,"p":%s,"aic":%s,"bic":%s}',
  arr(g$pred), num(g$loglik), num(g$r2), num(g$rmse), num(g$chi2), g$df, num(g$p), num(g$aic), num(g$bic))

best_fit <- function(free, base, tg, lo, hi) {
  f <- function(x) { p <- base; p[free] <- x; -loglik(p, tg) }
  if (length(free) == 1) {
    edges <- seq(lo, hi, length.out = 41); best <- NULL
    for (i in 1:40) { o <- optimize(f, c(edges[i], edges[i + 1]), tol = 1e-13); if (is.null(best) || o$objective < best$objective) best <- o }
    for (x in c(lo, hi)) if (f(x) < best$objective) best <- list(minimum = x, objective = f(x))
    return(list(par = best$minimum, value = -best$objective))
  }
  best <- NULL
  for (s in 1:30) {
    x0 <- runif(length(free), lo, hi)
    o <- tryCatch(optim(x0, f, method = "L-BFGS-B", lower = lo, upper = hi, control = list(factr = 10, pgtol = 0, maxit = 2000)), error = function(e) NULL)
    if (is.null(o)) next
    o2 <- optim(o$par, function(x) if (any(x < lo | x > hi)) 1e10 else f(x), method = "Nelder-Mead", control = list(reltol = 1e-15, maxit = 5000))
    if (o2$value < o$value) o <- o2
    if (is.null(best) || o$value < best$value) best <- o
  }
  list(par = best$par, value = -best$value)
}

cases <- character(0)
add_case <- function(id, k, n, noise, kind) {
  free <- 1:k
  repeat {
    ptrue <- c(runif(1, 0.03, 0.25), runif(1, 0.05, 0.35), runif(1, 0.005, 0.05))
    base <- ptrue; lo <- rep(0.001, k); hi <- c(0.45, 0.6, 0.2)[free]
    if (kind == "bound") hi[1] <- ptrue[1] * 0.8             # the best value lies on the upper bound
    init <- runif(k, lo + 0.1 * (hi - lo), hi - 0.1 * (hi - lo))
    if (kind == "start_at_upper") init <- hi
    tg <- make_targets(ptrue, n, noise)
    if (max(tg$time[tg$type == "prevalence"]) >= 3 || k == 1) break
  }
  bf <- best_fit(free, base, tg, lo, hi)
  popt <- base; popt[free] <- bf$par; pinit <- base; pinit[free] <- init
  grid <- NULL
  if (k <= 2) {
    g <- lapply(1:k, function(j) lo[j] + (hi[j] - lo[j]) * (0:6) / 6)
    eg <- as.matrix(expand.grid(rev(g)))[, k:1, drop = FALSE]   # first parameter is the outer loop, as in the page
    ll <- apply(eg, 1, function(x) { p <- base; p[free] <- x; loglik(p, tg) })
    grid <- list(par = eg[which.max(ll), ], value = max(ll))    # which.max keeps the first maximum, as the page does
  }
  cases <<- c(cases, sprintf('{"id":"%s","kind":"%s","free":%s,"true":%s,"lower":%s,"upper":%s,"initial":%s,"targets":%s,\n "opt":%s,"opt_loglik":%s,"gof_opt":%s,"gof_init":%s,"grid":%s}',
    id, kind, sarr(PN[free]), arr(ptrue), arr(lo), arr(hi), arr(init), tg_json(tg), arr(bf$par), num(bf$value),
    gof_json(gof(popt, tg, k)), gof_json(gof(pinit, tg, k)),
    if (is.null(grid)) "null" else sprintf('{"par":%s,"loglik":%s}', arr(grid$par), num(grid$value))))
}
for (i in 1:10) add_case(sprintf("one-%02d", i), 1, sample(3:7, 1), 1, "noisy")
for (i in 1:4)  add_case(sprintf("one-exact-%02d", i), 1, sample(2:5, 1), 0, "exact")
for (i in 1:4)  add_case(sprintf("one-bound-%02d", i), 1, sample(3:6, 1), 1, "bound")
for (i in 1:2)  add_case(sprintf("one-upper-%02d", i), 1, sample(3:6, 1), 1, "start_at_upper")
for (i in 1:10) add_case(sprintf("two-%02d", i), 2, sample(4:8, 1), 1, "noisy")
for (i in 1:3)  add_case(sprintf("two-exact-%02d", i), 2, sample(3:6, 1), 0, "exact")
for (i in 1:3)  add_case(sprintf("two-bound-%02d", i), 2, sample(4:8, 1), 1, "bound")
for (i in 1:2)  add_case(sprintf("two-upper-%02d", i), 2, sample(4:8, 1), 1, "start_at_upper")
for (i in 1:8)  add_case(sprintf("three-%02d", i), 3, sample(6:10, 1), 1, "noisy")
for (i in 1:2)  add_case(sprintf("three-exact-%02d", i), 3, sample(5:8, 1), 0, "exact")

# ---- Metropolis sampler: posterior mean and SD by quadrature -------------------------------------------------
mc <- character(0)
post_1d <- function(id, ptrue, lo, hi, tg, prior) {
  x <- seq(lo, hi, length.out = 40001)
  tr <- lapply(sort(unique(tg$time)), function(t) trace_closed(x, ptrue[2], ptrue[3], t)); names(tr) <- sort(unique(tg$time))
  ll <- rep(0, length(x))
  for (i in seq_len(nrow(tg))) {
    row <- tr[[as.character(tg$time[i])]]
    pr <- switch(tg$type[i], survival = , prevalence = row[, tg$state[i]], cumulative_survival = 1 - row[, "D"], mortality = row[, "D"])
    ll <- ll + tg$weight[i] * dnorm(tg$observed[i], pr, tg$se[i], log = TRUE)
  }
  if (!is.null(prior)) ll <- ll + dbeta(x, prior[1], prior[2], log = TRUE)
  w <- exp(ll - max(ll)); w[c(1, length(w))] <- w[c(1, length(w))] / 2; w <- w / sum(w)
  m <- sum(w * x); s <- sqrt(sum(w * (x - m)^2))
  mc <<- c(mc, sprintf('{"id":"%s","free":["p_hs"],"true":%s,"lower":[%s],"upper":[%s],"initial":[%s],"prior":%s,"targets":%s,"mean":[%s],"sd":[%s],"at_upper_density_ratio":%s}',
    id, arr(ptrue), num(lo), num(hi), num((lo + hi) / 2), if (is.null(prior)) "null" else sprintf('{"type":"beta","alpha":%s,"beta":%s}', num(prior[1]), num(prior[2])),
    tg_json(tg), num(m), num(s), num(exp(ll[length(ll)] - max(ll)))))
}
mk <- function(ptrue, n) { tg <- make_targets(ptrue, n, 1); tg$se <- pmax(0.25 * abs(tg$observed), 0.02); tg }
# targets that fall steadily as p_hs rises (proportion still healthy), so the posterior has one mode
mk_h <- function(ptrue, times) {
  tg <- data.frame(type = "survival", state = "H", time = times, weight = 1, stringsAsFactors = FALSE)
  mu <- pred(ptrue, tg); tg$se <- pmax(0.25 * mu, 0.02); tg$observed <- mu + tg$se * rnorm(length(times)); tg
}
p1 <- c(0.15, 0.2, 0.02); post_1d("mcmc-interior", p1, 0.01, 0.5, mk(p1, 4), NULL)
p2 <- c(0.30, 0.2, 0.02); post_1d("mcmc-two-modes", p2, 0.01, 0.28, mk(p2, 3), NULL)   # sick-state targets: two separated modes
p3 <- c(0.04, 0.2, 0.02); post_1d("mcmc-lower-bound", p3, 0.03, 0.5, mk(p3, 3), NULL)
p7 <- c(0.30, 0.2, 0.02); post_1d("mcmc-upper-bound", p7, 0.01, 0.28, mk_h(p7, c(1, 2, 4)), NULL)
p4 <- c(0.12, 0.25, 0.03); post_1d("mcmc-beta-prior", p4, 0.01, 0.5, mk(p4, 3), c(2, 8))
p5 <- c(0.20, 0.25, 0.03); post_1d("mcmc-beta-prior-bounded", p5, 0.01, 0.22, mk(p5, 3), c(2, 8))
# two parameters, flat prior on the box
p6 <- c(0.14, 0.22, 0.02); tg6 <- mk(p6, 6); lo6 <- c(0.02, 0.05); hi6 <- c(0.4, 0.5)
gx <- seq(lo6[1], hi6[1], length.out = 601); gy <- seq(lo6[2], hi6[2], length.out = 601)
G <- expand.grid(x = gx, y = gy); ll <- rep(0, nrow(G))
for (i in seq_len(nrow(tg6))) {
  row <- trace_closed(G$x, G$y, p6[3], tg6$time[i])
  pr <- switch(tg6$type[i], survival = , prevalence = row[, tg6$state[i]], cumulative_survival = 1 - row[, "D"], mortality = row[, "D"])
  ll <- ll + tg6$weight[i] * dnorm(tg6$observed[i], pr, tg6$se[i], log = TRUE)
}
wx <- rep(1, 601); wx[c(1, 601)] <- 0.5; W <- exp(ll - max(ll)) * wx[match(G$x, gx)] * wx[match(G$y, gy)]; W <- W / sum(W)
m6 <- c(sum(W * G$x), sum(W * G$y)); s6 <- sqrt(c(sum(W * (G$x - m6[1])^2), sum(W * (G$y - m6[2])^2)))
mc <- c(mc, sprintf('{"id":"mcmc-two-parameter","free":["p_hs","p_sd"],"true":%s,"lower":%s,"upper":%s,"initial":%s,"prior":null,"targets":%s,"mean":%s,"sd":%s}',
  arr(p6), arr(lo6), arr(hi6), arr((lo6 + hi6) / 2), tg_json(tg6), arr(m6), arr(s6)))

cat('{"reference":"independent base R: cohort trace by matrix powers, optimize()/optim() from many starts, exhaustive grid, posterior quadrature, pchisq","r_version":"', R.version.string, '",\n',
    '"cases":[\n', paste(cases, collapse = ",\n"), '\n],\n"mcmc":[\n', paste(mc, collapse = ",\n"), '\n]}\n', sep = "")
