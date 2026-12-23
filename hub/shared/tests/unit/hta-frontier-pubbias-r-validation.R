# R reference for HTA frontierMeta.js AdvancedPublicationBias.
# 1. E-value: the VanderWeele & Ding (2017) rule as implemented in EValue::evalues.RR, written out
#    in base R (the EValue package is not needed).
# 2. For the record (not asserted as agreement): what metasens::copas and metafor::selmodel give on
#    two data sets, to compare with the page's "Copas" and "Andrews-Kasy" numbers.
suppressMessages({library(metafor); library(meta); library(metasens)})
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 15, format = "g", width = 1))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
d1 <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
set.seed(11); k <- 60; se <- runif(k, 0.05, 0.5); y <- rnorm(k, 0.1, sqrt(se^2 + 0.02))
keep <- (y / se > 1.64) | (runif(k) < 0.25); y2 <- y[keep]; se2 <- se[keep]
sets <- list(bcg = list(y = as.numeric(d1$yi), se = sqrt(d1$vi)), selected = list(y = y2, se = se2))
out <- c()
for (nm in names(sets)) {
  y <- sets[[nm]]$y; s <- sets[[nm]]$se
  dl <- rma(y, sei = s, method = "DL"); ml <- rma(y, sei = s, method = "ML")
  cp <- try(copas(metagen(y, s), silent = TRUE), silent = TRUE)
  cpa <- if (inherits(cp, "try-error")) c(NA, NA) else c(cp$TE.adj, cp$seTE.adj)
  sm <- try(selmodel(ml, type = "stepfun", alternative = "two.sided", steps = c(0.05, 0.10)), silent = TRUE)
  sma <- if (inherits(sm, "try-error")) rep(NA, 5) else c(sm$beta[1], sm$se[1], sm$ci.lb[1], sm$ci.ub[1], sm$delta[2])
  sm3 <- try(selmodel(ml, type = "stepfun", alternative = "greater", steps = c(0.025)), silent = TRUE)
  sm3a <- if (inherits(sm3, "try-error")) rep(NA, 2) else c(sm3$beta[1], sm3$se[1])
  out <- c(out, paste0('"', nm, '":{"y":', arr(y), ',"se":', arr(s), ',"dl":', arr(c(dl$beta[1], dl$se)), ',"copas":', arr(cpa), ',"step2s":', arr(sma), ',"step1s":', arr(sm3a), '}'))
}
evalue <- function(est, lo, hi, true = 1) {
  e1 <- function(x) { r <- x / true; if (r < 1) r <- 1 / r; r + sqrt(r * (r - 1)) }
  ci <- if (lo <= true && hi >= true) 1 else if (est > true) e1(lo) else e1(hi)
  c(e1(est), ci)
}
set.seed(5); ev <- c()
for (i in 1:60) {
  eff <- c(runif(1, -1.5, 1.5), 0.02, -0.02)[1 + (i %% 3 == 0) + (i %% 6 == 0)]; se <- runif(1, 0.02, 0.5)
  thr <- if (i %% 5 == 0) log(c(0.8, 1.2))[1 + i %% 2] else 0
  z <- qnorm(0.975); e <- evalue(exp(eff), exp(eff - z * se), exp(eff + z * se), exp(thr))
  ev <- c(ev, paste0('{"effect":', num(eff), ',"se":', num(se), ',"threshold":', num(thr), ',"point":', num(e[1]), ',"ci":', num(e[2]), '}'))
}
cat("{", paste(out, collapse = ",\n"), ',\n"evalue":[', paste(ev, collapse = ","), "]}\n")
