# B6(a) beyond-R: stress bayesmeta against exact 1-D quadrature.
# Reference = marginal posterior of tau by log-grid quadrature (independent of bayesmeta);
# mu | tau, y is normal, so Var(mu | y) = E[1/sum w] + Var(mh) exactly.
# Output: bayesian-ma/validation/bayesmeta-stress.csv (one row per fit) and a summary on stdout.
suppressMessages(library(bayesmeta))
args <- commandArgs(TRUE); out <- if (length(args)) args[1] else "bayesmeta-stress.csv"
set.seed(20260101)
priors <- list(
  halfnormal0.5 = list(f = function(t) dhalfnormal(t, 0.5), arg = NULL),
  halfcauchy0.5 = list(f = function(t) dhalfcauchy(t, 0.5), arg = NULL),
  invgamma_tau2 = list(f = function(t) ifelse(t > 0, 2 * t * (0.1^1 / gamma(1)) * (t^2)^(-2) * exp(-0.1 / t^2), 0), arg = NULL),
  uniform       = list(f = NULL, arg = "uniform"))
quad <- function(y, s, pf) {
  sc <- max(s, abs(y - mean(y)), 1e-3)
  tg <- exp(seq(log(1e-6 * sc), log(1e3 * sc), length.out = 6000)); dl <- diff(c(0, tg))  # dt on log grid below
  lt <- log(tg); dlt <- c(diff(lt)[1], diff(lt))                                       # d log t
  ll <- sapply(tg, function(t) { v <- s^2 + t^2; w <- 1 / v; mh <- sum(w * y) / sum(w)
    -0.5 * sum(log(v)) - 0.5 * log(sum(w)) - 0.5 * sum(w * (y - mh)^2) })
  lp <- log(pmax(pf(tg), 1e-300)) + ll + lt          # + log t for d log t
  lp <- lp - max(lp); p <- exp(lp) * dlt; p <- p / sum(p)
  mh <- sapply(tg, function(t) { w <- 1 / (s^2 + t^2); sum(w * y) / sum(w) })
  ew <- sapply(tg, function(t) 1 / sum(1 / (s^2 + t^2)))
  m <- sum(p * mh); v <- sum(p * ew) + sum(p * (mh - m)^2)
  c(mu = m, sdmu = sqrt(v), tail = sum(p[tg > 100 * sc]))   # tail mass: >0.01 means improper/heavy
}
rows <- list(); id <- 0
for (rep in 1:12) for (k in c(2, 3, 5, 8, 12)) for (tau in c(0, 0.1, 0.3, 0.8)) {
  id <- id + 1; s <- runif(k, 0.05, 0.5); th <- rnorm(k, 0, tau); y <- 0.2 + th + rnorm(k, 0, s)
  if (rep %% 4 == 0 && k >= 3) y[1] <- y[1] + 4 * s[1] + 1   # planted outlier
  for (pn in names(priors)) {
    pr <- priors[[pn]]
    if (pn == "uniform" && k == 2) next
    b <- try(suppressWarnings(if (is.null(pr$arg)) bayesmeta(y = y, sigma = s, tau.prior = pr$f) else bayesmeta(y = y, sigma = s, tau.prior = pr$arg)), silent = TRUE)
    pf <- if (is.null(pr$f)) function(t) rep(1, length(t)) else pr$f
    q <- quad(y, s, pf)
    if (inherits(b, "try-error")) { rows[[length(rows) + 1]] <- data.frame(id, k, tau, outlier = (rep %% 4 == 0 && k >= 3), prior = pn, refused = TRUE, msg = substr(gsub("\n", " ", conditionMessage(attr(b, "condition"))), 1, 80), sd_bm = NA, sd_q = q["sdmu"], mu_bm = NA, mu_q = q["mu"]); next }
    rows[[length(rows) + 1]] <- data.frame(id, k, tau, outlier = (rep %% 4 == 0 && k >= 3), prior = pn, refused = FALSE, msg = "", sd_bm = b$summary["sd", "mu"], sd_q = q["sdmu"], mu_bm = b$summary["mean", "mu"], mu_q = q["mu"])
  }
}
d <- do.call(rbind, rows); d$sd_rel <- (d$sd_bm - d$sd_q) / d$sd_q; d$mu_abs <- abs(d$mu_bm - d$mu_q)
write.csv(d, out, row.names = FALSE)
cat("bayesmeta", as.character(packageVersion("bayesmeta")), R.version.string, "\n")
cat("datasets:", length(unique(d$id)), " fits:", nrow(d), "\n")
cat("refused:", sum(d$refused), "of", nrow(d), "\n"); print(table(d$prior, d$refused))
ok <- d[!d$refused, ]
cat("posterior-SD relative departure |.|>1%:", sum(abs(ok$sd_rel) > .01), " >5%:", sum(abs(ok$sd_rel) > .05), " >20%:", sum(abs(ok$sd_rel) > .2), " of", nrow(ok), "\n")
print(aggregate(abs(sd_rel) ~ prior, ok, function(x) c(median = median(x), p95 = quantile(x, .95), max = max(x))))
cat("mean |mu diff| max:", max(ok$mu_abs), "\n")
