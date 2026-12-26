## Truthcert1 panels that PR #1058 left without an R reference. Prints truthcert1-panels-r-validation.json.
##   evalue   EValue 4.1.4 (evalue() on RR(), OR(rare), HR(rare), MD()); the package's R sources are sourced
##   nnt      meta::nnt() (control event rate given) for OR, RR and RD
##   perm     sign-flip permutation interval for the DerSimonian-Laird pooled estimate by test inversion.
##            No R package returns this interval (metafor::permutest gives p-values only), so it is an
##            independent base-R implementation: all 2^k sign patterns when k <= 13, 50,000 random ones above
##   bayes    bayesmeta 3.5 (normal prior on mu, half-Cauchy(1) on tau): numerical posterior, central intervals
set.seed(20261216)
EV <- Sys.getenv("EVALUE_SRC", "/host/cran/EValue/R"); BM <- Sys.getenv("BAYESMETA_SRC", "/host/cran/bayesmeta/R")
for (f in c("utils.R", "effect_measures.R", "EValue.R")) source(file.path(EV, f))
suppressMessages({library(metafor); library(meta)}); source(file.path(BM, "bayesmeta.R"))
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 17, format = "g"))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")

## ---------------- E-values ----------------
ev <- character(0); id <- 0
for (m in c("RR", "OR", "HR", "SMD")) for (i in 1:12) {
  id <- id + 1
  if (m == "SMD") { d <- round(runif(1, -1.2, 1.2), 3); se <- round(runif(1, 0.05, 0.5), 3); if (i == 1) d <- 0
    r <- suppressMessages(evalue(MD(d), se = se)); lo <- d - qnorm(0.975) * se; hi <- d + qnorm(0.975) * se
    ev <- c(ev, sprintf('{"id":"E%d","measure":"SMD","est":%s,"lo":%s,"hi":%s,"se":%s,"rare":null,"point":%s,"ci":%s}', id, num(d), num(lo), num(hi), num(se), num(r[2, 1]), num(max(r[2, 2:3], na.rm = TRUE))))
  } else {
    est <- round(exp(runif(1, -1.5, 1.5)), 3); f <- exp(runif(1, 0.1, 0.9)); lo <- round(est / f, 3); hi <- round(est * f, 3); if (i == 1) { est <- 1; lo <- 0.8; hi <- 1.25 }
    rare <- if (m == "RR") NA else (i %% 3 != 0)
    obj <- switch(m, RR = RR(est), OR = OR(est, rare = rare), HR = HR(est, rare = rare))
    r <- suppressMessages(evalue(obj, lo = lo, hi = hi))
    ev <- c(ev, sprintf('{"id":"E%d","measure":"%s","est":%s,"lo":%s,"hi":%s,"se":null,"rare":%s,"point":%s,"ci":%s}', id, m, num(est), num(lo), num(hi), if (is.na(rare)) "null" else tolower(as.character(rare)), num(r[2, 1]), num(max(r[2, 2:3], na.rm = TRUE))))
  }
}

## ---------------- NNT ----------------
nn <- character(0)
for (i in 1:30) { m <- c("OR", "RR", "RD")[1 + i %% 3]; cer <- round(runif(1, 0.03, 0.6), 3)
  eff <- if (m == "RD") round(runif(1, -min(cer, 0.25) * 0.9, 0.25), 4) else round(runif(1, -1.2, 0.8), 4)
  r <- nnt(eff, p.c = cer, sm = m)
  nn <- c(nn, sprintf('{"id":"N%d","measure":"%s","effect":%s,"cer":%s,"nnt":%s}', i, m, num(eff), num(cer), num(r$TE$NNT)))
}

## ---------------- sign-flip permutation interval (test inversion) ----------------
dl_rows <- function(Y, v) { k <- length(v); w <- 1 / v; fe <- as.vector(Y %*% w) / sum(w); Q <- as.vector(((Y - fe)^2) %*% w)
  t2 <- pmax(0, (Q - (k - 1)) / (sum(w) - sum(w^2) / sum(w))); W <- 1 / outer(t2, v, "+"); rowSums(W * Y) / rowSums(W) }
perm_p <- function(th0, y, v, S) { d <- y - th0; obs <- dl_rows(matrix(d, 1), v); mean(abs(dl_rows(sweep(S, 2, d, "*"), v)) >= abs(obs) - 1e-12) }
perm_ci <- function(y, v, S, alpha = 0.05) { est <- dl_rows(matrix(y, 1), v); span <- 20 * sqrt(max(v)) + diff(range(y))
  edge <- function(dir) { inn <- est; out <- est + dir * span; for (it in 1:60) { mid <- (inn + out) / 2; if (perm_p(mid, y, v, S) > alpha) inn <- mid else out <- mid }; (inn + out) / 2 }
  c(edge(-1), edge(1)) }
pm <- character(0)
for (k in c(6, 7, 8, 9, 10, 12, 13, 16, 22)) { v <- round(runif(k, 0.01, 0.25), 4); y <- round(rnorm(k, runif(1, -0.6, 0.6), sqrt(v + runif(1, 0, 0.15))), 4)
  exact <- k <= 13
  S <- if (exact) as.matrix(expand.grid(rep(list(c(1, -1)), k))) else matrix(sample(c(1, -1), 50000 * k, TRUE), ncol = k)
  ci <- perm_ci(y, v, S)
  pm <- c(pm, sprintf('{"id":"P%d","yi":%s,"vi":%s,"exact":%s,"ci":%s,"p0":%s}', k, arr(y), arr(v), tolower(as.character(exact)), arr(ci), num(perm_p(0, y, v, S))))
}

## ---------------- Bayesian random-effects model ----------------
by <- character(0)
for (i in 1:4) { k <- c(5, 8, 12, 20)[i]; v <- round(runif(k, 0.01, 0.2), 4); y <- round(rnorm(k, c(-0.4, 0.2, 0, 0.6)[i], sqrt(v + c(0.02, 0.1, 0, 0.3)[i])), 4)
  pm0 <- c(0, 0, 0.5, 0)[i]; ps <- c(10, 10, 1, 2)[i]
  b <- bayesmeta(y = y, sigma = sqrt(v), mu.prior.mean = pm0, mu.prior.sd = ps, tau.prior = function(t) dhalfcauchy(t, scale = 1), interval.type = "central")
  s <- b$summary; qt <- b$qposterior(tau.p = c(0.025, 0.5, 0.975))
  Et2 <- integrate(function(t) t^2 * b$dposterior(tau = t), 0, Inf, rel.tol = 1e-8)$value
  by <- c(by, sprintf('{"id":"B%d","yi":%s,"vi":%s,"prior_mu":%s,"prior_sd":%s,"mu":{"mean":%s,"median":%s,"sd":%s,"lo":%s,"hi":%s},"tau":{"mean":%s,"median":%s,"lo":%s,"hi":%s},"tau2_mean":%s,"p_mu_neg":%s,"theta":%s}',
    i, arr(y), arr(v), num(pm0), num(ps), num(s["mean", "mu"]), num(s["median", "mu"]), num(s["sd", "mu"]), num(s["95% lower", "mu"]), num(s["95% upper", "mu"]),
    num(s["mean", "tau"]), num(qt[2]), num(qt[1]), num(qt[3]), num(Et2), num(b$pposterior(mu = 0)), arr(b$theta["mean", ])))
}
cat('{"r_version":"', R.version.string, '","evalue":"EValue 4.1.4 (R sources)","bayesmeta":"bayesmeta 3.5 (R sources)","meta":"', as.character(packageVersion("meta")), '",\n"ev":[\n', paste(ev, collapse = ",\n"),
  '\n],\n"nnt":[\n', paste(nn, collapse = ",\n"), '\n],\n"perm":[\n', paste(pm, collapse = ",\n"), '\n],\n"bayes":[\n', paste(by, collapse = ",\n"), '\n]}\n', sep = "")
