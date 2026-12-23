# Independent base-R implementation of the outcome-reporting-bias (ORB) selection likelihood
# (Saracini & Held, Stat Med 2025;44:e70238, equations 7-13), plus metasens::orbbound on the same data.
# Rscript gen_reference.R > reference.json
suppressWarnings(suppressPackageStartupMessages({library(jsonlite); library(metasens)}))
za <- qnorm(.95)
w <- list(
  strict = function(p) as.numeric(p <= .05),
  mild = function(p) ifelse(p <= .05, 1, (p / .05)^-3),
  severe = function(p) ifelse(p <= .05, 1 - (p / .05)^3, 0),
  smooth = function(p) exp(-4 * p^1.5))
unrep <- function(mu, t2, s, f) vapply(s, function(si) {
  sd <- sqrt(si^2 + t2); g <- function(y) dnorm(y, mu, sd) * (1 - f(pnorm(-y / si)))
  cut <- za * si; lo <- mu - 10 * sd; hi <- mu + 10 * sd
  br <- sort(unique(c(lo, min(max(cut, lo), hi), mu, hi)))
  sum(mapply(function(a, b) integrate(g, a, b, rel.tol = 1e-11, abs.tol = 0, subdivisions = 2000, stop.on.error = FALSE)$value,
             br[-length(br)], br[-1])) }, 0)
fit <- function(y, s, su, f) {
  ll <- function(mu, t2) sum(dnorm(y, mu, sqrt(s^2 + t2), log = TRUE)) + if (length(su)) sum(log(unrep(mu, t2, su, f))) else 0
  top <- 4 * (max(y) - min(y) + max(s))
  prof <- function(mu) { o <- optimize(function(t) ll(mu, t^2), c(0, top), maximum = TRUE, tol = 1e-9)
    z <- ll(mu, 0); if (z >= o$objective) c(z, 0) else c(o$objective, o$maximum) }
  o <- optimize(function(m) prof(m)[1], c(min(y) - 3 * max(s) - 2, max(y) + max(s)), maximum = TRUE, tol = 1e-9)
  h <- function(m) prof(m)[1] - o$objective + qchisq(.95, 1) / 2
  st <- max(s) / 4; l <- o$maximum - st; while (h(l) > 0) l <- l - st; u <- o$maximum + st; while (h(u) > 0) u <- u + st
  list(mu = o$maximum, tau = prof(o$maximum)[2], lo = uniroot(h, c(l, o$maximum), tol = 1e-9)$root,
       hi = uniroot(h, c(o$maximum, u), tol = 1e-9)$root, ll = o$objective)
}
# Topiramate add-on for epilepsy, seizure freedom (Copas et al. data, Table 1 of the paper). Two trials that report
# no events in either arm carry no log RR and are left out; six trials do not report the outcome.
ev <- data.frame(id = c("Elterman 1999", "Guberman 2002", "Korean 1999", "Sharief 1996"),
  a = c(4, 10, 7, 2), n1 = c(41, 171, 91, 23), c = c(2, 2, 1, 0), n2 = c(45, 92, 86, 24))
z <- ev$c == 0; a <- ev$a + .5 * z; b <- ev$c + .5 * z; n1 <- ev$n1 + .5 * z; n2 <- ev$n2 + .5 * z
topi <- list(name = "topiramate", id = ev$id, y = log((a / n1) / (b / n2)), s = sqrt(1 / a - 1 / n1 + 1 / b - 1 / n2),
  n = ev$n1 + ev$n2, uid = c("Ben-Menachem 1996", "Faught 1996", "Privitera 1996", "Rosenfeld 1996", "Yen 2000", "Coles 1999"),
  un = c(56, 181, 190, 209, 46, 103))
set.seed(20261223)
sims <- lapply(1:8, function(i) { k <- c(4, 6, 8, 12)[(i - 1) %% 4 + 1]; n <- round(exp(runif(k, log(40), log(400))))
  s <- sqrt(4 / n); list(name = paste0("sim", i), y = round(rnorm(k, .25, sqrt(s^2 + (i > 4) * .04)), 6), s = round(s, 6), n = n,
  un = round(exp(runif(2 + i %% 3, log(40), log(400))))) })
out <- lapply(c(list(topi), sims), function(d) {
  k <- sum(d$s^-2) / sum(d$n); su <- 1 / sqrt(k * d$un)
  d$su <- su; d$naive <- fit(d$y, d$s, numeric(), NULL)
  d$fits <- lapply(w, function(f) fit(d$y, d$s, su, f))
  m <- meta::metagen(d$y, d$s, method.tau = "REML"); b <- orbbound(m, k.suspect = length(d$un), left = TRUE)
  d$bound <- list(mu = b$random$TE[2], lo = b$random$lower[2], hi = b$random$upper[2], tau = m$tau); d })
cat(toJSON(list(R = R.version.string, metasens = as.character(packageVersion("metasens")), data = out), digits = 10, auto_unbox = TRUE, pretty = TRUE))
