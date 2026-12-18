## transported-nma-r-validation.R - R reference for the transported NMA page built from
## published packages, not from a re-implementation of the page:
##   weights   ebal::ebalance (Hainmueller's entropy balancing, CRAN ebal 0.2-1): the target
##             profile is the single "treated" unit, the studies are the "controls"; weights
##             sum to 1. ESS = 1 / sum(w^2).
##   network   netmeta::netmeta on one contrast per study, SE inflated to sei / sqrt(n * w_i)
##             for the transported fit. tau2 is Paule-Mandel: the root of
##             Q(tau2) = df, with Q taken from netmeta's common-effect fit at standard errors
##             sqrt(se^2 + tau2) (uniroot). (metafor::rma(method = "PM") is not used: on a
##             design without intercept its Q is not the generalised Q.) Estimates, SEs and
##             P-scores then come from netmeta(tau.preset = sqrt(tau2)) and netrank().
## Needs netmeta and ebal. Where ebal is not installed, set EBAL_SRC to the R/ folder of its
## CRAN source (github.com/cran/ebal) and the functions are sourced from there.
##   Rscript transported-nma-r-validation.R > transported-nma-r-validation.json
## netmeta is called about 100 times per network for the tau2 root; in the browser build of R (webR) the whole
## run takes about 2 hours of CPU, so it can be split: RH_PART=1..4 prints one quarter of the cases each
## (comma-separated objects, to be joined inside {"_reference": ..., "cases": [ ... ]}).
suppressPackageStartupMessages(library(netmeta))
if (!requireNamespace("ebal", quietly = TRUE)) {
  src <- Sys.getenv("EBAL_SRC"); stopifnot(nzchar(src))
  for (f in c("utils.R", "line.searcher.r", "eb.R", "ebalance.R")) source(file.path(src, f))
} else ebalance <- ebal::ebalance
g <- function(x) ifelse(is.na(x), "null", formatC(x, digits = 16, format = "g"))
arr <- function(x) paste0("[", paste(g(x), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0("\"", x, "\"", collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")

eb_w <- function(X, target) {
  ## entropy-balancing weights do not change under a shift and rescaling of a covariate, so each covariate is
  ## centred at the target and divided by its SD: ebal's absolute constraint tolerance then means the same for all
  X <- as.matrix(X); Z <- sweep(X, 2, target); Z <- sweep(Z, 2, apply(X, 2, sd), "/")
  e <- ebalance(Treatment = c(1, rep(0, nrow(Z))), X = rbind(0 * target, Z), constraint.tolerance = 1e-10, max.iterations = 2000, print.level = -1)
  stopifnot(e$converged)
  e$w / sum(e$w)
}
pm_tau2 <- function(TE, se, t1, t2, lab) {
  qf <- function(t2v) { m <- suppressWarnings(netmeta(TE, sqrt(se^2 + t2v), t1, t2, lab, common = TRUE, random = FALSE)); c(m$Q, m$df.Q) }
  q0 <- qf(0); df <- q0[2]
  if (q0[1] <= df) return(0)
  hi <- 1; while (qf(hi)[1] > df) hi <- hi * 2
  uniroot(function(t) qf(t)[1] - df, c(0, hi), tol = 1e-15, maxiter = 1000)$root
}
nma <- function(TE, se, t1, t2, lab, trts, higher) {
  t2v <- pm_tau2(TE, se, t1, t2, lab)
  m <- suppressWarnings(netmeta(TE, se, t1, t2, lab, tau.preset = sqrt(t2v), common = FALSE, random = TRUE))
  ps <- netrank(m, small.values = if (higher) "undesirable" else "desirable")$ranking.random
  paste0("{\"tau2\":", g(t2v), ",\"df\":", m$df.Q, ",\"te\":", mat(m$TE.random[trts, trts]), ",\"se\":", mat(m$seTE.random[trts, trts]),
         ",\"pscore\":", arr(ps[trts]), "}")
}
cases <- list()
addcase <- function(id, t1, t2, TE, se, cov, target, higher = TRUE) {
  trts <- sort(unique(c(t1, t2)))
  cases[[length(cases) + 1]] <<- list(id = id, t1 = t1, t2 = t2, TE = TE, se = se, cov = as.matrix(cov), target = target, trts = trts, higher = higher)
}
## the page's built-in example (treat1 = the "B" side of the page's A,B row: yi = B - A)
addcase("page example", c("B","C","C","C","C","B"), c("A","A","B","A","B","A"), c(0.20,0.55,0.30,0.62,0.18,0.34), c(0.10,0.12,0.11,0.13,0.12,0.10),
        cbind(age = c(52,55,58,71,74,76)), c(age = 72))
addcase("two covariates", c("Drug1","Drug2","Drug2","Drug1","Drug2","Drug2","Drug1","Drug2"), c("Placebo","Placebo","Drug1","Placebo","Placebo","Drug1","Placebo","Placebo"),
        c(0.40,0.30,-0.08,0.52,0.25,-0.15,0.35,0.9), c(0.12,0.10,0.14,0.15,0.11,0.13,0.10,0.12),
        cbind(age = c(60,63,58,67,70,61,55,64), female = c(0.4,0.5,0.45,0.55,0.6,0.5,0.35,0.52)), c(age = 63, female = 0.5), higher = FALSE)
## Senn 2013 (glucose-lowering drugs), the 25 two-arm studies; covariate: study order (1..25) as a stand-in for calendar time
data(Senn2013); s <- Senn2013[!(Senn2013$studlab %in% names(which(table(Senn2013$studlab) > 1))), ]
addcase("Senn2013 two-arm / order=18", s$treat1, s$treat2, s$TE, s$seTE, cbind(order = seq_len(nrow(s))), c(order = 18), higher = FALSE)
addcase("Senn2013 two-arm / order=8, se", s$treat1, s$treat2, s$TE, s$seTE, cbind(order = seq_len(nrow(s)), prec = round(1 / s$seTE, 2)), c(order = 8, prec = 6), higher = FALSE)
## Linde 2016 (antidepressants in primary care), two-arm studies; covariates: publication year and log total sample size (both real)
data(Linde2016); l <- Linde2016[!(Linde2016$id %in% names(which(table(Linde2016$id) > 1))) & is.finite(Linde2016$lnOR) & is.finite(Linde2016$selnOR), ]
## keep the largest connected set of treatments (label propagation over the comparisons)
comp <- setNames(seq_along(unique(c(l$treat1, l$treat2))), unique(c(l$treat1, l$treat2)))
repeat { old <- comp; for (i in seq_len(nrow(l))) { m <- min(comp[l$treat1[i]], comp[l$treat2[i]]); comp[l$treat1[i]] <- m; comp[l$treat2[i]] <- m }; if (identical(old, comp)) break }
l <- l[comp[l$treat1] == as.integer(names(which.max(table(comp[l$treat1])))), ]
addcase("Linde2016 two-arm / year=2005", l$treat1, l$treat2, l$lnOR, l$selnOR, cbind(year = l$year), c(year = 2005))
addcase("Linde2016 two-arm / year=1995, logn=5", l$treat1, l$treat2, l$lnOR, l$selnOR, cbind(year = l$year, logn = round(log(l$n1 + l$n2), 3)), c(year = 1995, logn = 5))
set.seed(20261215)
for (sidx in 1:40) {
  nt <- sample(3:6, 1); trt <- LETTERS[1:nt]; n <- sample((nt + 2):22, 1); p <- 1 + sidx %% 2
  repeat {
    pr <- t(replicate(n, sort(sample(nt, 2))))
    if (length(unique(c(pr))) == nt && netconnection(trt[pr[, 2]], trt[pr[, 1]], seq_len(n))$n.subnets == 1) break
  }
  eff <- c(0, round(rnorm(nt - 1, 0.3, 0.3), 2)); se <- round(runif(n, 0.08, 0.4), 3)
  tau <- c(0, 0.1, 0.3)[1 + sidx %% 3]
  TE <- round(eff[pr[, 2]] - eff[pr[, 1]] + rnorm(n, 0, tau) + rnorm(n, 0, se), 3)
  cov <- cbind(age = round(rnorm(n, 60, 8), 1)); if (p == 2) cov <- cbind(cov, female = round(runif(n, 0.2, 0.8), 2))
  q <- runif(1, 0.3, 0.7)
  target <- apply(cov, 2, function(v) round(as.numeric(quantile(v, q)), 2))
  addcase(sprintf("sim%02d", sidx), trt[pr[, 2]], trt[pr[, 1]], TE, se, cov, target, higher = sidx %% 2 == 0)
}
part <- suppressWarnings(as.integer(Sys.getenv("RH_PART", "")))     # optional: one quarter of the cases (parallel runs)
idx <- seq_along(cases); if (!is.na(part)) idx <- idx[idx %% 4 == part %% 4]
if (is.na(part)) cat("{\"_reference\":\"", R.version.string, ", netmeta ", as.character(packageVersion("netmeta")), ", ebal ",
    if (requireNamespace("ebal", quietly = TRUE)) as.character(packageVersion("ebal")) else "0.2-1 (CRAN source)", "\",\n\"cases\":[\n", sep = "")
for (i in idx) {
  c1 <- cases[[i]]; n <- length(c1$TE); lab <- seq_len(n)
  w <- eb_w(c1$cov, c1$target)
  cat("{\"id\":\"", c1$id, "\",\"higher\":", if (c1$higher) "true" else "false", ",\"treatments\":", sarr(c1$trts),
      ",\"t1\":", sarr(c1$t1), ",\"t2\":", sarr(c1$t2), ",\"te\":", arr(c1$TE), ",\"se\":", arr(c1$se),
      ",\"covnames\":", sarr(colnames(c1$cov)), ",\"cov\":", mat(c1$cov), ",\"target\":", arr(c1$target),
      ",\n \"w\":", arr(w), ",\"ess\":", g(1 / sum(w^2)), ",\"achieved\":", arr(colSums(w * c1$cov)),
      ",\n \"source\":", nma(c1$TE, c1$se, c1$t1, c1$t2, lab, c1$trts, c1$higher),
      ",\n \"transported\":", nma(c1$TE, c1$se / sqrt(n * w), c1$t1, c1$t2, lab, c1$trts, c1$higher),
      "}", if (i < length(cases) || !is.na(part)) "," else "", "\n", sep = "")
}
if (is.na(part)) cat("]}\n")
