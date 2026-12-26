# Reference for the "Sensitivity analysis with fixed selection weights" panel (Vevea & Woods 2005).
# metafor::selmodel(type = "stepfun", steps =, delta =) with every weight fixed, weightr::weightfunct(weights =),
# and an independent maximisation of the same log-likelihood (written out below, nlminb from several starts,
# then Newton steps with numDeriv derivatives). Prints one JSON object per line, tagged.
# Run: Rscript fixed-weights-reference.R > out.txt  (then node fixed-weights-reference-build.mjs out.txt)
# weightr is sourced from its CRAN source when WEIGHTR_SRC points to the package's R directory.
suppressMessages({ library(metafor); library(numDeriv) })
options(digits = 17, warn = 1)
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.list(v)) return(paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"'); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    if (is.logical(v)) { s <- ifelse(is.na(v), "null", ifelse(v, "true", "false")); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    s <- ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"')))
    if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))

# ---- data sets (yi, vi) ----
sets <- list()
add <- function(name, yi, vi) { ok <- is.finite(yi) & is.finite(vi) & vi > 0; sets[[name]] <<- list(yi = as.numeric(yi[ok]), vi = as.numeric(vi[ok])) }
d <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.cohen1981[c(1, 4, 5)]); add("cohen1981", d$yi, d$vi)
d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); add("bcg", d$yi, d$vi)
add("hackshaw1998", dat.hackshaw1998$yi, dat.hackshaw1998$vi)
add("bangertdrowns2004", dat.bangertdrowns2004$yi, dat.bangertdrowns2004$vi)
add("raudenbush1985", dat.raudenbush1985$yi, dat.raudenbush1985$vi)
add("baskerville2012", dat.baskerville2012$smd, dat.baskerville2012$se^2)
add("lehmann2018", dat.lehmann2018$yi, dat.lehmann2018$vi)
d <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.mcdaniel1994); add("mcdaniel1994", d$yi, d$vi)
d <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.molloy2014); add("molloy2014", d$yi, d$vi)
add("normand1999", with(dat.normand1999, m1i - m2i), with(dat.normand1999, sd1i^2 / n1i + sd2i^2 / n2i))
d <- escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.linde2005); add("linde2005", d$yi, d$vi)
add("bcg.first5", sets$bcg$yi[1:5], sets$bcg$vi[1:5])
add("hackshaw.first4", sets$hackshaw1998$yi[1:4], sets$hackshaw1998$vi[1:4])
add("three", c(0.42, 0.11, 0.65), c(0.04, 0.02, 0.09))
add("two", c(0.30, 0.55), c(0.02, 0.05))
add("homogeneous", c(0.21, 0.19, 0.23, 0.20, 0.18, 0.22), c(0.010, 0.012, 0.008, 0.015, 0.011, 0.009))
add("allnegative", c(-0.5, -0.3, -0.8, -0.2, -0.45, -0.6, -0.1), c(0.03, 0.05, 0.08, 0.02, 0.04, 0.06, 0.03))
add("tiny.scale", sets$bcg$yi / 1000, sets$bcg$vi / 1e6)
add("large.scale", sets$bcg$yi * 1000, sets$bcg$vi * 1e6)
set.seed(20261216)
for (s in 1:14) {
  k <- c(6, 8, 10, 12, 15, 20, 25, 30, 40, 60, 10, 15, 20, 100)[s]
  mu <- c(0, 0.2, 0.5, -0.3, 0.1, 0.3, 0, 0.4, 0.2, 0.1, 0, 0, 0.6, 0.15)[s]; tau <- c(0, 0.1, 0.3, 0.2, 0, 0.15, 0.4, 0.05, 0.2, 0.1, 0.5, 0, 0.1, 0.2)[s]
  yi <- numeric(0); vi <- numeric(0)
  while (length(yi) < k) {   # selection: non-significant one-sided results kept with probability 0.3 in the even-numbered sets
    v <- runif(1, 0.01, 0.25); y <- rnorm(1, mu, sqrt(v + tau^2)); p <- pnorm(y / sqrt(v), lower.tail = FALSE)
    if (s %% 2 == 1 || p < 0.025 || runif(1) < 0.3) { yi <- c(yi, y); vi <- c(vi, v) }
  }
  add(paste0("sim", s), round(yi, 4), round(vi, 5))
}
for (n in names(sets)) out("ALMFWDATA", c(list(set = n), sets[[n]]))

# ---- weight scenarios ----
vw <- c(0.005, 0.01, 0.05, 0.10, 0.25, 0.35, 0.50, 0.65, 0.75, 0.90, 0.95, 0.99, 0.995, 1)
scen <- list(
  mod1 = list(steps = vw, delta = c(1, 0.99, 0.95, 0.80, 0.75, 0.65, 0.60, 0.55, 0.50, 0.50, 0.50, 0.50, 0.50, 0.50)),
  sev1 = list(steps = vw, delta = c(1, 0.99, 0.90, 0.75, 0.60, 0.50, 0.40, 0.35, 0.30, 0.25, 0.10, 0.10, 0.10, 0.10)),
  mod2 = list(steps = vw, delta = c(1, 0.99, 0.95, 0.90, 0.80, 0.75, 0.60, 0.60, 0.75, 0.80, 0.90, 0.95, 0.99, 1.00)),
  sev2 = list(steps = vw, delta = c(1, 0.99, 0.90, 0.75, 0.60, 0.50, 0.25, 0.25, 0.50, 0.60, 0.75, 0.90, 0.99, 1.00)),
  psm3 = list(steps = c(0.025, 1), delta = c(1, 0.5)),
  psm3strong = list(steps = c(0.025, 1), delta = c(1, 0.05)),
  three = list(steps = c(0.025, 0.5, 1), delta = c(1, 0.7, 0.4)),
  above1 = list(steps = c(0.05, 0.5, 1), delta = c(1, 1.5, 3)),
  none = list(steps = c(0.025, 0.5, 1), delta = c(1, 1, 1)))
for (n in names(scen)) out("ALMFWSCEN", c(list(scenario = n), scen[[n]]))

# ---- the log-likelihood, written out independently of metafor ----
pval <- function(yi, vi, alt) { z <- yi / sqrt(vi); if (alt == "two.sided") 2 * pnorm(abs(z), lower.tail = FALSE) else pnorm(z, lower.tail = alt == "less") }
loglik <- function(mu, tau2, yi, vi, steps, delta, alt) {
  s <- sqrt(vi + tau2); N <- length(steps); p <- pval(yi, vi, alt)
  grp <- vapply(p, function(x) which(x <= steps)[1], 1L)
  A <- numeric(length(yi))
  for (j in 1:N) {   # probability that the p-value of a study with this vi falls in (steps[j-1], steps[j]]
    lo <- if (j == 1) 0 else steps[j - 1]; hi <- steps[j]
    P <- if (alt == "greater") pnorm(qnorm(lo, lower.tail = FALSE) * sqrt(vi), mu, s, lower.tail = TRUE) - pnorm(qnorm(hi, lower.tail = FALSE) * sqrt(vi), mu, s, lower.tail = TRUE)
      else if (alt == "less") pnorm(qnorm(hi) * sqrt(vi), mu, s) - pnorm(qnorm(lo) * sqrt(vi), mu, s)
      else { a <- qnorm(hi / 2, lower.tail = FALSE) * sqrt(vi); b <- qnorm(lo / 2, lower.tail = FALSE) * sqrt(vi)
        (pnorm(b, mu, s) - pnorm(a, mu, s)) + (pnorm(-a, mu, s) - pnorm(-b, mu, s)) }
    A <- A + delta[j] * P
  }
  sum(log(delta[grp]) + dnorm(yi, mu, s, log = TRUE) - log(A))
}
exact <- function(yi, vi, steps, delta, alt, ee) {
  nll <- function(par) { v <- -loglik(par[1], if (ee) 0 else par[2], yi, vi, steps, delta, alt); if (is.finite(v)) v else 1e300 }
  mv <- median(vi); best <- NULL
  starts <- if (ee) list(weighted.mean(yi, 1 / vi), mean(yi)) else {
    m0 <- weighted.mean(yi, 1 / vi); L <- list()
    for (m in c(m0, mean(yi))) for (t in c(0, 1, 10) * mv) L[[length(L) + 1]] <- c(m, t); L }
  for (st in starts) {
    o <- tryCatch(if (ee) nlminb(st, nll, control = list(rel.tol = 1e-14, x.tol = 1e-14, iter.max = 1000, eval.max = 2000))
      else nlminb(st, nll, lower = c(-Inf, 0), control = list(rel.tol = 1e-14, x.tol = 1e-14, iter.max = 1000, eval.max = 2000)), error = function(e) NULL)
    if (!is.null(o) && is.finite(o$objective) && (is.null(best) || o$objective < best$objective - 1e-12)) best <- o
  }
  par <- best$par; if (ee) par <- c(par, 0)
  interior <- !ee && par[2] > 1e-8 * mv
  free <- if (interior) 1:2 else 1
  f <- function(x) { q <- par; q[free] <- x; -loglik(q[1], q[2], yi, vi, steps, delta, alt) }
  if (!interior) par[2] <- 0
  for (it in 1:4) {   # Newton steps with Richardson-extrapolated derivatives
    g <- grad(f, par[free], method.args = list(r = 6)); H <- hessian(f, par[free], method.args = list(r = 6))
    stp <- tryCatch(solve(H, g), error = function(e) NULL); if (is.null(stp)) break
    cand <- par; cand[free] <- par[free] - stp
    if (length(free) == 2 && cand[2] < 0) break
    if (-loglik(cand[1], cand[2], yi, vi, steps, delta, alt) <= f(par[free]) + 1e-13) par <- cand else break
  }
  H <- hessian(f, par[free], method.args = list(r = 6)); V <- tryCatch(solve(H), error = function(e) matrix(NA, length(free), length(free)))
  # score for tau2 at 0 when on the boundary (must be <= 0 for a maximum)
  sc <- if (!ee && !interior) grad(function(t) loglik(par[1], t, yi, vi, steps, delta, alt), 0, side = 1) else NA
  list(mu = par[1], tau2 = par[2], ll = loglik(par[1], par[2], yi, vi, steps, delta, alt), se = sqrt(V[1, 1]), setau2 = if (interior) sqrt(V[2, 2]) else NA,
    interior = interior, score0 = sc, gradnorm = max(abs(grad(f, par[free], method.args = list(r = 6)))))
}

wsrc <- Sys.getenv("WEIGHTR_SRC")
haveW <- nzchar(wsrc) && file.exists(file.path(wsrc, "weightfunct.R"))
if (haveW) { source(file.path(wsrc, "misc.func.hidden.R")); source(file.path(wsrc, "weightfunct.R")) }
out("ALMFWINFO", list(metafor = as.character(packageVersion("metafor")), R = R.version.string, weightr = if (haveW) "2.0.2 (CRAN source)" else "not run"))

only <- Sys.getenv("ALMFW_ONLY")
for (n in names(sets)) {
  if (nzchar(only) && !(n %in% strsplit(only, ",")[[1]])) next
  yi <- sets[[n]]$yi; vi <- sets[[n]]$vi
  for (ee in c(FALSE, TRUE)) {
    res <- tryCatch(rma(yi, vi, method = if (ee) "EE" else "ML", control = list(threshold = 1e-12, maxiter = 1000)), error = function(e) NULL)
    if (is.null(res)) next
    out("ALMFWML", list(set = n, ee = ee, mu = as.numeric(res$beta), se = res$se, tau2 = res$tau2, ll = as.numeric(logLik(res))))
    for (sc in names(scen)) for (alt in c("greater", "less", "two.sided")) {
      steps <- scen[[sc]]$steps; delta <- scen[[sc]]$delta
      w <- character(0)
      sel <- withCallingHandlers(tryCatch(selmodel(res, type = "stepfun", alternative = alt, steps = steps, delta = delta), error = function(e) conditionMessage(e)),
        warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") })
      row <- list(set = n, ee = ee, scenario = sc, alt = alt)
      if (is.character(sel)) row$error <- sel else row <- c(row, list(mu = as.numeric(sel$beta), se = sel$se, zval = sel$zval, pval = sel$pval, cilb = sel$ci.lb, ciub = sel$ci.ub,
        tau2 = sel$tau2, setau2 = sel$se.tau2, cilbtau2 = sel$ci.lb.tau2, ciubtau2 = sel$ci.ub.tau2, ll = as.numeric(sel$ll), LRT = sel$LRT, LRTdf = sel$LRTdf, LRTp = sel$LRTp,
        delta = as.numeric(sel$delta), ptable = as.numeric(sel$ptable$k)))
      if (length(w)) row$warn <- paste(unique(w), collapse = " | ")
      out("ALMFWSEL", row)
      ex <- tryCatch(exact(yi, vi, steps, delta, alt, ee), error = function(e) list(error = conditionMessage(e)))
      out("ALMFWOPT", c(list(set = n, ee = ee, scenario = sc, alt = alt), ex))
      if (haveW && alt == "greater") {
        ww <- character(0)
        wf <- withCallingHandlers(tryCatch(weightfunct(yi, vi, steps = steps, weights = delta, fe = ee), error = function(e) conditionMessage(e)),
          warning = function(m) { ww <<- c(ww, conditionMessage(m)); invokeRestart("muffleWarning") })
        rw <- list(set = n, ee = ee, scenario = sc)
        if (is.character(wf)) rw$error <- wf else { pa <- wf$output_adj$par; rw <- c(rw, if (ee) list(mu = pa[1], tau2 = 0) else list(tau2 = pa[1], mu = pa[2]), list(value = wf$output_adj$value, nse = length(wf$adj_se))) }
        if (length(ww)) rw$warn <- paste(unique(ww), collapse = " | ")
        out("ALMFWWEIGHTR", rw)
      }
    }
  }
}

# ---- how selmodel treats unusual weight vectors ----
byi <- sets$bcg$yi; bvi <- sets$bcg$vi
res <- rma(byi, bvi, method = "ML")
probe <- function(tag, steps, delta, alt = "greater") {
  w <- character(0)
  sel <- withCallingHandlers(tryCatch(selmodel(res, type = "stepfun", alternative = alt, steps = steps, delta = delta), error = function(e) conditionMessage(e)),
    warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") })
  row <- list(probe = tag, steps = steps, deltaIn = delta, alt = alt)
  if (is.character(sel)) row$error <- sel else row <- c(row, list(mu = as.numeric(sel$beta), tau2 = sel$tau2, ll = as.numeric(sel$ll), delta = as.numeric(sel$delta), se = sel$se))
  if (length(w)) row$warn <- paste(unique(w), collapse = " | ")
  out("ALMFWPROBE", row)
}
probe("first weight 0.5", c(0.025, 0.5, 1), c(0.5, 0.35, 0.2))
probe("same, first weight 1", c(0.025, 0.5, 1), c(1, 0.7, 0.4))
probe("first weight 2", c(0.025, 1), c(2, 1))
# weights of 0. No BCG trial has a one-sided p-value ("greater") below 0.025 or ("less") below 1e-6, so those
# intervals are empty and a weight of 0 there leaves the likelihood of the observed studies defined.
probe("zero weight, empty interval (greater)", c(1e-12, 0.025, 1), c(1, 0, 0.5))
probe("zero weight, empty interval (less)", c(1e-6, 0.025, 1), c(0, 1, 0.5), "less")
probe("near-zero weight, empty interval (less)", c(1e-6, 0.025, 1), c(1e-9, 1, 0.5), "less")
probe("zero weight, occupied interval (less)", c(1e-12, 0.025, 1), c(1, 0, 0.5), "less")
probe("zero weight, occupied interval", c(0.025, 1), c(1, 0))
probe("negative weight", c(0.025, 1), c(1, -0.5))
probe("wrong length", c(0.025, 0.5, 1), c(1, 0.5))
probe("steps without 1", c(0.025, 0.5), c(1, 0.7, 0.4))
out("ALMFWDONE", list(ok = TRUE))
