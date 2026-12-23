# Independent R reference for HTA/src/engine/modelAveraging.js: AIC/BIC/DIC weights, model-averaged predictions,
# maximum-likelihood fits of six survival distributions to right-censored data (optim from several starts on
# the censored log-likelihood), and the weighted survival curve. Base R only; prints JSON.
# Run: Rscript hta-modelaveraging-r-validation.R > hta-modelaveraging-r-validation.json
set.seed(20261220)
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0("\"", x, "\"", collapse = ","), "]")
icw <- function(ic) { w <- exp(-0.5 * (ic - min(ic))); w / sum(w) }
ics <- lapply(1:8, function(i) round(runif(sample(2:6, 1), 200, 200 + c(1, 5, 20, 80, 400, 2000, 3, 10)[i]), 3))
ic_json <- paste(sapply(ics, function(x) sprintf('{"ic":%s,"w":%s}', arr(x), arr(icw(x)))), collapse = ",")
# model-averaged prediction: mean = sum w p, variance = sum w (within variance + (p - mean)^2)
ma <- sapply(1:6, function(i) {
  K <- sample(2:5, 1); J <- 4; P <- matrix(round(runif(K * J, 0, 10), 3), K); V <- matrix(round(runif(K * J, 0, 2), 3), K); w <- round(runif(K, 0.1, 3), 3)
  wn <- w / sum(w); avg <- as.vector(wn %*% P); u <- sqrt(as.vector(wn %*% (V + sweep(P, 2, avg)^2)))
  sprintf('{"pred":%s,"var":%s,"w":%s,"avg":%s,"unc":%s,"lower":%s,"upper":%s}', mat(P), mat(V), arr(w), arr(avg), arr(u), arr(avg - qnorm(0.975) * u), arr(avg + qnorm(0.975) * u)) })
# censored log-likelihoods (t = time, d = 1 event / 0 censored)
LL <- list(
  exponential = function(p, t, d) sum(d * log(p[1]) - p[1] * t),
  weibull     = function(p, t, d) sum(d * dweibull(t, p[1], p[2], log = TRUE) + (1 - d) * pweibull(t, p[1], p[2], lower.tail = FALSE, log.p = TRUE)),
  lognormal   = function(p, t, d) sum(d * dlnorm(t, p[1], p[2], log = TRUE) + (1 - d) * plnorm(t, p[1], p[2], lower.tail = FALSE, log.p = TRUE)),
  loglogistic = function(p, t, d) { z <- (t / p[1])^p[2]; sum(d * (log(p[2] / p[1]) + (p[2] - 1) * log(t / p[1]) - 2 * log1p(z)) - (1 - d) * log1p(z)) },
  gamma       = function(p, t, d) sum(d * dgamma(t, p[1], p[2], log = TRUE) + (1 - d) * pgamma(t, p[1], p[2], lower.tail = FALSE, log.p = TRUE)),
  gompertz    = function(p, t, d) { H <- if (abs(p[2]) < 1e-12) p[1] * t else p[1] / p[2] * expm1(p[2] * t); sum(d * (log(p[1]) + p[2] * t) - H) })
PNAMES <- list(exponential = "lambda", weibull = c("shape", "scale"), lognormal = c("mu", "sigma"), loglogistic = c("alpha", "beta"), gamma = c("shape", "rate"), gompertz = c("b", "eta"))
SURV <- list(exponential = function(p, t) exp(-p[1] * t), weibull = function(p, t) pweibull(t, p[1], p[2], lower.tail = FALSE), lognormal = function(p, t) plnorm(t, p[1], p[2], lower.tail = FALSE),
  loglogistic = function(p, t) 1 / (1 + (t / p[1])^p[2]), gamma = function(p, t) pgamma(t, p[1], p[2], lower.tail = FALSE), gompertz = function(p, t) exp(-p[1] / p[2] * expm1(p[2] * t)))
fit <- function(name, t, d) {
  f <- LL[[name]]; free <- if (name == "lognormal") c(FALSE, TRUE) else if (name == "gompertz") c(TRUE, FALSE) else rep(TRUE, length(PNAMES[[name]]))  # TRUE = positive parameter, fitted on the log scale
  tr <- function(x) ifelse(free, exp(x), x); obj <- function(x) { v <- -f(tr(x), t, d); if (is.finite(v)) v else 1e15 }
  rate <- sum(d) / sum(t); m <- mean(log(t)); s <- sd(log(t))
  st <- switch(name, exponential = log(rate), weibull = c(0, log(1 / rate)), lognormal = c(m, log(s)), loglogistic = c(m, log(1.5 / s)), gamma = c(0, log(rate)), gompertz = c(log(rate), 0))
  best <- NULL
  for (k in 1:8) {
    x0 <- st + if (k == 1) 0 else rnorm(length(st), 0, 0.5)
    o <- if (length(st) == 1) { z <- optimize(obj, c(-20, 20), tol = 1e-12); list(par = z$minimum, value = z$objective) } else {
      o1 <- optim(x0, obj, method = "Nelder-Mead", control = list(reltol = 1e-14, maxit = 5000)); o2 <- tryCatch(optim(o1$par, obj, method = "BFGS", control = list(reltol = 1e-15, maxit = 500)), error = function(e) o1); if (o2$value < o1$value) o2 else o1 }
    if (is.null(best) || o$value < best$value) best <- o
  }
  list(par = tr(best$par), ll = -best$value)
}
sets <- character(0); times <- c(0.5, 1, 2, 3, 5, 8, 12, 20)
gen <- list(function(n) rexp(n, 0.15), function(n) rweibull(n, 1.6, 6), function(n) rlnorm(n, 1.4, 0.7), function(n) 5 * (1 / runif(n) - 1)^(1 / 2.2), function(n) rgamma(n, 2.5, 0.4),
            function(n) log1p(-log(runif(n)) * 0.12 / 0.03) / 0.12, function(n) rweibull(n, 0.8, 4), function(n) rlnorm(n, 0.8, 1.1))
for (s in seq_along(gen)) {
  n <- c(60, 120, 200, 90, 150, 110, 70, 180)[s]; te <- gen[[s]](n); cens <- runif(n, 2, c(30, 20, 15, 25, 12, 30, 1e9, 9)[s])
  t <- round(pmax(pmin(te, cens), 0.01), 3); d <- as.numeric(te <= cens)
  res <- lapply(names(LL), function(nm) fit(nm, t, d)); names(res) <- names(LL)
  ll <- sapply(res, function(r) r$ll); k <- sapply(PNAMES, length); aic <- -2 * ll + 2 * k; bic <- -2 * ll + k * log(n); wa <- icw(aic); wb <- icw(bic)
  S <- t(sapply(names(LL), function(nm) SURV[[nm]](res[[nm]]$par, times))); sav <- as.vector(wa %*% S)
  sets <- c(sets, sprintf('{"time":%s,"event":%s,"dists":%s,"loglik":%s,"params":[%s],"aic":%s,"bic":%s,"aicWeight":%s,"bicWeight":%s,"surv":%s,"survAveraged":%s,"survBetweenSD":%s}',
    arr(t), arr(d), sarr(names(LL)), arr(ll), paste(sapply(res, function(r) arr(r$par)), collapse = ","), arr(aic), arr(bic), arr(wa), arr(wb), mat(S), arr(sav), arr(sqrt(as.vector(wa %*% sweep(S, 2, sav)^2)))))
}
cat('{"reference":"base R: Akaike weights; censored maximum likelihood by optim/optimize from 8 starts","r_version":"', R.version.string, '","times":', arr(times), ',\n"ic":[', ic_json, '],\n"average":[', paste(ma, collapse = ","), '],\n"fits":[\n', paste(sets, collapse = ",\n"), '\n]}\n', sep = "")
