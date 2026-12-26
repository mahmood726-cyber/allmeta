## transportability-r-validation.R - R reference for the transportability page that uses
## package results only (no hand-written inference): metafor::rma + predict().
##   model  yi ~ 1 + x, random effects, Paule-Mandel tau2:
##          rma(yi, sei = sei, mods = ~ x, method = "PM", control = list(tol = 1e-12, maxiter = 1000))
##   The page's intervals are Knapp-Hartung t(k-2) with the scale factor floored at 1
##   (q = max(1, RSS/(k-2))). In metafor terms that is test = "knha" when its scale factor
##   s2w >= 1 and test = "t" (t(k-2) on the unscaled variance) when s2w < 1. Both fits are
##   made; the one the floor selects supplies every number:
##     slope, SE, p               coef(summary(fit))
##     transported effect + CI    predict(fit, newmods = target)
##     effect at trials' mean     predict(fit, newmods = xbar), xbar = weighted.mean(x, weights(fit))
## Data: 9 published data sets (metadat) + 150 simulated ones (k = 3..25), 3 targets each
## (inside the trials' range, and extrapolations below and above it).
##   Rscript transportability-r-validation.R > transportability-r-validation.json
suppressPackageStartupMessages({ library(metafor); library(metadat) })
g <- function(x) ifelse(is.na(x), "null", formatC(x, digits = 16, format = "g"))
arr <- function(x) paste0("[", paste(g(x), collapse = ","), "]")
sets <- list()
add <- function(name, yi, sei, x) { ok <- is.finite(yi) & is.finite(sei) & is.finite(x); sets[[name]] <<- list(yi = as.numeric(yi[ok]), sei = as.numeric(sei[ok]), x = as.numeric(x[ok])) }
bcg <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
add("dat.bcg/ablat", bcg$yi, sqrt(bcg$vi), bcg$ablat)
add("dat.bcg/year", bcg$yi, sqrt(bcg$vi), bcg$year)
add("dat.raudenbush1985/weeks", dat.raudenbush1985$yi, sqrt(dat.raudenbush1985$vi), dat.raudenbush1985$weeks)
add("dat.bangertdrowns2004/length", dat.bangertdrowns2004$yi, sqrt(dat.bangertdrowns2004$vi), dat.bangertdrowns2004$length)
add("dat.konstantopoulos2011/year", dat.konstantopoulos2011$yi, sqrt(dat.konstantopoulos2011$vi), dat.konstantopoulos2011$year)
mol <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.molloy2014)
add("dat.molloy2014/meanage", mol$yi, sqrt(mol$vi), mol$meanage)
lin <- escalc(measure = "RR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.linde2005)
add("dat.linde2005/duration", lin$yi, sqrt(lin$vi), lin$duration)
add("dat.viechtbauer2021/dose", dat.viechtbauer2021$yi <- escalc(measure = "OR", ai = xTi, n1i = nTi, ci = xCi, n2i = nCi, data = dat.viechtbauer2021)$yi,
    sqrt(escalc(measure = "OR", ai = xTi, n1i = nTi, ci = xCi, n2i = nCi, data = dat.viechtbauer2021)$vi), dat.viechtbauer2021$dose)
## the page's built-in example
add("page example", c(-12.4, -10.3, -17.8, -5.4, -4.2, -3, -2.1, -15), c(0.6, 0.9, 0.7, 0.5, 0.6, 0.7, 1, 1.1), c(37.9, 38, 38, 38.3, 32.9, 33.5, 30.5, 41))
set.seed(20261215)
for (s in 1:150) {
  k <- sample(3:25, 1); sei <- round(runif(k, 0.05, 0.6), 3)
  x <- round(switch(1 + s %% 3, rnorm(k, 50, 12), runif(k, 0, 1), rnorm(k, 2000, 6)), 2)
  tau <- c(0, 0, 0.05, 0.2, 0.6)[1 + s %% 5]
  yi <- round(0.3 + 0.02 * (x - mean(x)) / sd(x) * (s %% 4) + rnorm(k, 0, tau) + rnorm(k, 0, sei) * if (s %% 7 == 0) 0.3 else 1, 4)
  if (length(unique(x)) > 1) add(sprintf("sim%03d", s), yi, sei, x)
}
cat("{\"_reference\":\"", R.version.string, ", metafor ", as.character(packageVersion("metafor")), ", metadat ", as.character(packageVersion("metadat")),
    "\",\n\"cases\":[\n", sep = "")
first <- TRUE
for (nm in names(sets)) {
  d <- sets[[nm]]; k <- length(d$yi)
  ctl <- list(tol = 1e-12, maxiter = 1000)
  fk <- rma(d$yi, sei = d$sei, mods = ~ d$x, method = "PM", test = "knha", control = ctl)
  ft <- rma(d$yi, sei = d$sei, mods = ~ d$x, method = "PM", test = "t", control = ctl)
  fit <- if (fk$s2w >= 1) fk else ft
  xbar <- weighted.mean(d$x, weights(fit))
  rng <- range(d$x)
  targets <- c(rng[1] + 0.37 * diff(rng), rng[1] - 0.5 * diff(rng), rng[2] + 0.25 * diff(rng))
  pm <- predict(fit, newmods = xbar)
  cat(if (first) "" else ",\n", "{\"id\":\"", nm, "\",\"k\":", k, ",\"yi\":", arr(d$yi), ",\"sei\":", arr(d$sei), ",\"x\":", arr(d$x),
      ",\"tau2\":", g(fit$tau2), ",\"s2w\":", g(fk$s2w), ",\"q\":", g(max(1, fk$s2w)),
      ",\"slope\":", arr(c(fit$beta[2], fit$se[2], fit$pval[2], fit$ci.lb[2], fit$ci.ub[2])),
      ",\"xbar\":", g(xbar), ",\"at_mean\":", arr(c(pm$pred, pm$se, pm$ci.lb, pm$ci.ub)), ",\"targets\":[", sep = "")
  first <- FALSE
  for (tg in targets) {
    pr <- predict(fit, newmods = tg)
    near <- if (abs(pr$ci.lb) < abs(pr$ci.ub)) pr$ci.lb else pr$ci.ub
    cat(if (tg == targets[1]) "" else ",", "{\"target\":", g(tg), ",\"transported\":", arr(c(pr$pred, pr$se, pr$ci.lb, pr$ci.ub)),
        ",\"shift\":", g(fit$beta[2] * (tg - xbar)),
        ",\"bias_to_null\":", g(if (pr$ci.lb > 0 || pr$ci.ub < 0) abs(near) else 0), "}", sep = "")
  }
  cat("]}")
}
cat("\n]}\n")
