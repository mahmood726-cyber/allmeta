## robma-r-validation.R -- R reference for the robma page's four-model ensemble (shared/robma.js).
##
## Models: effect absent/present x heterogeneity absent/present, mu ~ N(0, muSD^2), tau ~ half-normal(tauSD).
##   H0FE: prod N(y_i; 0, s_i^2)                      H1FE: mu integrated in closed form
##   H0RE: integral over tau                           H1RE: mu in closed form, integral over tau
## Two references:
##  (1) base R: the tau integrals by integrate() on the log-tau scale, cut at every unit and around the mode
##      (relative tolerance 1e-11). Independent of the page's code.
##  (2) bayesmeta 3.5 (Roever 2020) for a subset: its marginal likelihood is H1RE, and its Bayes factors for
##      tau = 0 and mu = 0 give H1FE and H0RE; its posterior mean of mu is E[mu | H1RE].
## This is the effect x heterogeneity core of RoBMA (Maier, Bartos & Wagenmakers 2023). It is NOT the RoBMA
## package: RoBMA needs JAGS and adds publication-bias models; the page says so.
##
## Run: Rscript robma-r-validation.R > robma-r-validation.json   (BAYESMETA_SRC: path of bayesmeta's R/bayesmeta.R
## when the package is not installed)
suppressMessages({ library(metafor); library(mvtnorm); library(numDeriv) })
if (!suppressWarnings(requireNamespace("bayesmeta", quietly = TRUE))) { source(Sys.getenv("BAYESMETA_SRC", "/host/cran/bayesmeta/R/bayesmeta.R")); bmv <- "3.5 (CRAN source)"
} else { library(bayesmeta); bmv <- as.character(packageVersion("bayesmeta")) }
lse <- function(x) { m <- max(x); m + log(sum(exp(x - m))) }
num <- function(x) paste(formatC(x, digits = 16, format = "g"), collapse = ",")
ref <- function(y, se, muSD, tauSD, pri) {
  v <- se^2; k <- length(y)
  l0 <- function(t2) sum(dnorm(y, 0, sqrt(v + t2), log = TRUE))
  lC <- function(t2) { w <- 1 / (v + t2); A <- sum(w) + 1 / muSD^2; m <- sum(w * y) / A
    c(l = -0.5 * sum(log(v + t2)) - 0.5 * k * log(2 * pi) - 0.5 * log(muSD^2 * A) - 0.5 * (sum(w * (y - m)^2) + m^2 / muSD^2), m = m) }
  lpt <- function(t) log(2) + dnorm(t, 0, tauSD, log = TRUE)
  int_tau <- function(g) { h <- function(u) vapply(u, function(x) g(exp(x)) + x, 0)
    u0 <- log(min(se, tauSD, 1e-6)) - 40; u1 <- log(40 * max(tauSD, (if (k > 1) sd(y) else 0) + max(se), max(abs(y)))) + 2; ug <- seq(u0, u1, length.out = 2001); hg <- h(ug); j <- which.max(hg)
    o <- optimize(h, ug[c(max(1, j - 1), min(length(ug), j + 1))], maximum = TRUE, tol = 1e-12); M <- max(hg[j], o$objective); md <- o$maximum
    br <- sort(unique(c(seq(u0, u1, by = 1), u1, md + c(-0.3, -0.1, -0.03, 0, 0.03, 0.1, 0.3)))); br <- br[br >= u0 & br <= u1]; s <- exp(h(u0) - M)
    for (i in seq_len(length(br) - 1)) s <- s + integrate(function(u) exp(h(u) - M), br[i], br[i + 1], rel.tol = 1e-11, abs.tol = 0, subdivisions = 2000L)$value
    M + log(s) }
  lml <- c(H0FE = l0(0), H1FE = lC(0)[["l"]], H0RE = int_tau(function(t) l0(t^2) + lpt(t)), H1RE = int_tau(function(t) lC(t^2)[["l"]] + lpt(t)))
  shift <- 1 + max(abs(y))   # E[mu | H1RE] = E[m(tau) + shift] - shift keeps the integrand positive
  mRE <- exp(int_tau(function(t) { z <- lC(t^2); z[["l"]] + lpt(t) + log(z[["m"]] + shift) }) - lml[["H1RE"]]) - shift
  lp <- lml + log(pri); post <- exp(lp - lse(lp))
  list(lml = lml, post = post, mFE = lC(0)[["m"]], mRE = mRE,
       lbfE = lse(lp[c(2, 4)]) - lse(lp[c(1, 3)]) - (log(pri[2] + pri[4]) - log(pri[1] + pri[3])),
       lbfH = lse(lp[c(3, 4)]) - lse(lp[c(1, 2)]) - (log(pri[3] + pri[4]) - log(pri[1] + pri[2])),
       muMA = post[2] * lC(0)[["m"]] + post[4] * mRE)
}
D <- list(
  list(id = "page-example", y = c(0.42, 0.18, 0.55, 0.30, 0.12, 0.61, 0.25, 0.38), se = c(0.10, 0.14, 0.20, 0.09, 0.07, 0.22, 0.11, 0.15)),
  list(id = "null", y = c(0.05, -0.08, 0.02, 0.11, -0.04, 0.01), se = c(0.1, 0.12, 0.09, 0.15, 0.11, 0.08)),
  list(id = "strong", y = c(0.8, 0.75, 0.9, 0.82, 0.78), se = c(0.1, 0.12, 0.15, 0.09, 0.11)),
  list(id = "heterogeneous", y = c(-0.8, 0.9, 0.1, 1.6, -0.3, 0.7, 1.1), se = c(0.15, 0.2, 0.1, 0.25, 0.18, 0.12, 0.3)),
  list(id = "k1", y = 0.3, se = 0.2),
  list(id = "k2", y = c(0.5, -0.4), se = c(0.3, 0.25)),
  list(id = "negative", y = c(-0.42, -0.31, -0.6, -0.15, -0.5, -0.38, -0.22, -0.47, -0.33, -0.55), se = c(0.12, 0.2, 0.25, 0.1, 0.3, 0.15, 0.18, 0.22, 0.09, 0.27)),
  list(id = "bcg-logrr", y = c(-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173),
       se = c(0.5706, 0.4411, 0.6445, 0.1415, 0.2263, 0.0831, 0.4722, 0.0629, 0.2376, 0.2702, 0.1114, 0.7297, 0.2671)),
  list(id = "dominant", y = c(0.05, 0.4, 0.6, 0.35, 0.5), se = c(0.01, 0.3, 0.35, 0.25, 0.4)),
  list(id = "imprecise", y = c(0.9, -1.2, 0.4, 2.1), se = c(1.1, 1.4, 0.9, 1.6)),
  list(id = "precise", y = c(0.101, 0.098, 0.105, 0.097, 0.1), se = c(0.004, 0.005, 0.006, 0.003, 0.004)),
  list(id = "mixed-sign", y = c(0.3, -0.25, 0.4, -0.35, 0.2, -0.1), se = c(0.1, 0.1, 0.12, 0.11, 0.09, 0.1)),
  list(id = "k20", y = c(0.31, 0.02, 0.44, 0.18, -0.12, 0.27, 0.36, 0.09, 0.51, 0.22, 0.15, -0.05, 0.4, 0.29, 0.11, 0.33, 0.07, 0.25, 0.48, 0.19),
       se = c(0.11, 0.14, 0.2, 0.09, 0.16, 0.12, 0.18, 0.1, 0.22, 0.13, 0.15, 0.17, 0.19, 0.08, 0.21, 0.12, 0.14, 0.1, 0.23, 0.16)),
  list(id = "k40", y = 0.2 + 0.3 * sin(1:40) + 0.05 * cos(3 * (1:40)), se = 0.08 + 0.1 * abs(cos(2 * (1:40)))),
  list(id = "small-negative", y = c(-0.02, -0.05, -0.01, -0.04), se = c(0.02, 0.03, 0.025, 0.02)),
  list(id = "raw-units", y = c(12, 9.5, 16, 14, 8, 11), se = c(2, 2.5, 3, 1.5, 3.5, 2.2)))
S <- list(list(muSD = 1, tauSD = 1, pri = rep(.25, 4)), list(muSD = 0.5, tauSD = 0.5, pri = rep(.25, 4)), list(muSD = 2, tauSD = 0.3, pri = c(0.4, 0.1, 0.3, 0.2)))
BM <- c("page-example", "null", "heterogeneous", "k2", "bcg-logrr", "k20")
out <- character(0)
for (d in D) for (si in seq_along(S)) { s <- S[[si]]; r <- ref(d$y, d$se, s$muSD, s$tauSD, s$pri); bm <- "null"
  if (si == 1 && d$id %in% BM) { tsd <- s$tauSD; b <- bayesmeta(y = d$y, sigma = d$se, mu.prior.mean = 0, mu.prior.sd = s$muSD, tau.prior = function(t) dhalfnormal(t, scale = tsd))
    bm <- sprintf('{"H1RE":%s,"H1FE":%s,"H0RE":%s,"muH1RE":%s}', num(log(b$marginal.likelihood)), num(log(b$marginal.likelihood) + log(b$bayesfactor["actual", "tau=0"])), num(log(b$marginal.likelihood) + log(b$bayesfactor["actual", "mu=0"])), num(b$summary["mean", "mu"])) }
  out <- c(out, sprintf('{"id":"%s","yi":[%s],"sei":[%s],"muSD":%s,"tauSD":%s,"priors":[%s],"logMarginal":{"H0FE":%s,"H1FE":%s,"H0RE":%s,"H1RE":%s},"postProb":[%s],"logBfEffect":%s,"logBfHetero":%s,"muH1FE":%s,"muH1RE":%s,"muMA":%s,"bayesmeta":%s}',
    d$id, num(d$y), num(d$se), num(s$muSD), num(s$tauSD), num(s$pri), num(r$lml[1]), num(r$lml[2]), num(r$lml[3]), num(r$lml[4]), num(r$post), num(r$lbfE), num(r$lbfH), num(r$mFE), num(r$mRE), num(r$muMA), bm)) }
cat(sprintf('{"reference":"base R %s integrate(); bayesmeta %s","cases":[\n%s\n]}\n', paste(R.version$major, R.version$minor, sep = "."), bmv, paste(out, collapse = ",\n")))
