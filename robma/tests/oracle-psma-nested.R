# Amendment A6: a fourth, independent computation for the models where the cubature reference (oracle-psma.R) and
# the app disagreed by more than the app's error estimate even after the tighter recheck (A5). Each marginal
# likelihood is computed with R's integrate() nested over the ORIGINAL parameters (mu on the real line, tau and b on
# (0, Inf), weights on the ordered region) with the prior densities written out, i.e. without the unit-cube map.
#   Rscript --vanilla oracle-psma-nested.R <fixtures/oracle-psma.json> <out.json>
args <- commandArgs(TRUE)
suppressPackageStartupMessages(library(jsonlite))
f <- fromJSON(args[1], simplifyVector = TRUE); ds <- f$datasets
get <- function(name) { i <- which(ds$name == name); list(y = ds$yi[[i]], se = ds$sei[[i]]) }
lIG <- function(t) log(.15) - 2 * log(t) - .15 / t                     # InvGamma(1, 0.15) density, log
lHC <- function(b, s) log(2) + dcauchy(b, 0, s, log = TRUE)             # Cauchy+(0, s) density, log
out <- list()
rec <- function(name, model, label, value) { cat(sprintf("%-20s model %2d %-26s %.10f\n", name, model, label, value))
  out[[length(out) + 1]] <<- list(name = name, model = model, label = label, logML = value) }

# effect present, tau = 0, PET (model 26) or PEESE (model 27): integrate mu inside b
pet_fe <- function(name, model, peese = FALSE) {
  d <- get(name); x <- if (peese) d$se^2 else d$se; s <- if (peese) 5 else 1
  ll <- function(mu, b) sum(dnorm(d$y, mu + b * x, d$se, log = TRUE)) + dnorm(mu, log = TRUE) + lHC(b, s)
  M <- max(sapply(seq(0, 5, length = 101), function(b) max(sapply(seq(-2, 2, length = 101), function(m) ll(m, b)))))
  inner <- function(b) sapply(b, function(bb) integrate(function(mu) sapply(mu, function(m) exp(ll(m, bb) - M)), -Inf, Inf, rel.tol = 1e-12, subdivisions = 2000)$value)
  rec(name, model, if (peese) "e1 h0 PEESE" else "e1 h0 PET", M + log(integrate(inner, 0, Inf, rel.tol = 1e-11, subdivisions = 2000)$value))
}
# effect present, tau ~ InvGamma, PET (model 35)
pet_re <- function(name, model) {
  d <- get(name)
  ll <- function(mu, t, b) sum(dnorm(d$y, mu + b * d$se, sqrt(d$se^2 + t^2), log = TRUE)) + dnorm(mu, log = TRUE) + lIG(t) + lHC(b, 1)
  M <- ll(0.2, 0.1, 0.3)
  fmu <- function(t, b) integrate(function(mu) sapply(mu, function(m) exp(ll(m, t, b) - M)), -Inf, Inf, rel.tol = 1e-10)$value
  fb <- function(t) integrate(function(b) sapply(b, function(bb) fmu(t, bb)), 0, Inf, rel.tol = 1e-10)$value
  rec(name, model, "e1 h1 PET", M + log(integrate(function(t) sapply(t, fb), 0, Inf, rel.tol = 1e-9, subdivisions = 1000)$value))
}
# no effect, tau = 0, one-sided weight function (.025, .05) (model 5): omega = (1, w2, w3), 1 >= w2 >= w3 >= 0, density 2
wf_null <- function(name, model) {
  d <- get(name); p <- pnorm(d$y / d$se, lower.tail = FALSE); j <- findInterval(p, c(.025, .05), left.open = TRUE) + 1
  P1 <- pnorm(-qnorm(.975)); P2 <- pnorm(-qnorm(.95)) - P1; P3 <- 1 - P1 - P2      # mu = 0, tau = 0: same for every study
  base <- sum(dnorm(d$y, 0, d$se, log = TRUE))
  f2 <- function(w2, w3) { om <- c(1, w2, w3); exp(sum(log(om[j])) - length(d$y) * log(P1 + w2 * P2 + w3 * P3)) }
  inner <- function(w2) sapply(w2, function(a) integrate(function(w3) sapply(w3, function(b) f2(a, b)), 0, a, rel.tol = 1e-12)$value)
  rec(name, model, "e0 h0 one-sided (.025,.05)", base + log(2 * integrate(inner, 0, 1, rel.tol = 1e-12)$value))
}

pet_fe("hackshaw1998", 26); pet_fe("hackshaw1998", 27, peese = TRUE); pet_fe("S4-small-study", 26); pet_fe("S6-k3", 26)
pet_re("S6-k3", 35)
wf_null("S5-all-significant", 5)
writeLines(toJSON(list(meta = list(R = R.version.string, method = "nested stats::integrate over the original parameters"),
  values = out), auto_unbox = TRUE, digits = NA), args[2])
