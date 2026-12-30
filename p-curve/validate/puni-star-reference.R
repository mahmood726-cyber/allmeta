# Reference for the "p-uniform*" panel of the p-curve page (van Aert & van Assen 2023).
# 1. puniform::puni_star(yi, vi, side, alpha, method = "ML") as shipped (version 0.2.8), and
# 2. an independent maximisation of the same log-likelihood (written out below: nlminb from several starts, Newton
#    steps with numDeriv derivatives, profile limits by uniroot/optimize at tolerance 1e-13 on brackets that grow).
# Prints one JSON object per line, tagged. Run: Rscript puni-star-reference.R > out.txt, then
# node puni-star-reference-build.mjs out.txt
# puniform is sourced from its CRAN source when PUNIFORM_SRC points to the package's R directory (the default
# maximum-likelihood path of puni_star is pure R).
suppressMessages({ library(metafor); library(numDeriv) })
options(digits = 17, warn = 1)
src <- Sys.getenv("PUNIFORM_SRC")
if (nzchar(src)) {
  for (f in setdiff(list.files(src, pattern = "[.]R$"), c("RcppExports.R", "zzz.R", "data.R"))) source(file.path(src, f))
} else suppressMessages(library(puniform))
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
add <- function(name, yi, vi) { ok <- is.finite(yi) & is.finite(vi) & vi > 0; if (sum(ok) >= 2) sets[[name]] <<- list(yi = as.numeric(yi[ok]), vi = as.numeric(vi[ok])) }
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
# every study significant: just above its critical value (2 to 12%); a spread of the distances above the critical value for
# which the likelihood has no finite maximum (it rises towards the ridge described below); and an ordinary case
v <- c(0.04, 0.02, 0.09, 0.05, 0.03); add("barely.significant", round(qnorm(0.975) * sqrt(v) * c(1.02, 1.05, 1.03, 1.12, 1.04), 4), v)
add("no.maximum", round(qnorm(0.975) * 0.2 + c(0.01, 0.03, 0.08, 0.2, 0.6, 1.1), 4), rep(0.04, 6))
add("all.significant", c(0.62, 0.48, 0.95, 0.71, 0.55, 0.50), c(0.04, 0.02, 0.09, 0.05, 0.03, 0.06))
# the example of ?puni_star (one-sample means), entered as effects and squared standard errors
set.seed(123); ni <- rep(50, 25); ui <- rnorm(25, mean = 0.2, sd = 0.1); mi <- rnorm(25, mean = ui, sd = 1 / sqrt(ni))
add("help.example", round(mi, 4), rep(1 / 50, 25))
set.seed(20261216)
for (s in 1:16) {
  k <- c(6, 8, 10, 12, 15, 20, 25, 30, 40, 60, 10, 15, 20, 100, 12, 300)[s]
  mu <- c(0, 0.2, 0.5, -0.3, 0.1, 0.3, 0, 0.4, 0.2, 0.1, 0, 0, 0.6, 0.15, 0.1, 0.3)[s]
  tau <- c(0, 0.1, 0.3, 0.2, 0, 0.15, 0.4, 0.05, 0.2, 0.1, 0.5, 0, 0.1, 0.2, 0, 0.1)[s]
  keep <- c(1, 0.3, 1, 0.3, 1, 0.3, 1, 0.3, 1, 0.3, 1, 0.3, 1, 0.3, 0, 0.1)[s]   # chance that a non-significant result is kept
  vlo <- if (s == 16) 0.0004 else 0.01; vhi <- if (s == 16) 0.01 else 0.25      # sim16: 300 precise studies
  yi <- numeric(0); vi <- numeric(0)
  while (length(yi) < k) {
    v <- runif(1, vlo, vhi); y <- rnorm(1, mu, sqrt(v + tau^2)); p <- pnorm(y / sqrt(v), lower.tail = FALSE)
    if (p < 0.025 || runif(1) < keep) { yi <- c(yi, y); vi <- c(vi, v) }
  }
  add(paste0("sim", s), round(yi, 4), round(vi, 5))
}
only <- Sys.getenv("ALMPS_ONLY")
if (nzchar(only)) sets <- sets[intersect(names(sets), strsplit(only, ",")[[1]])]
for (n in names(sets)) out("ALMPSDATA", c(list(set = n), sets[[n]]))

# ---- the log-likelihood, written out independently of puniform (in d and tau2) ----
loglik <- function(d, tau2, yi, vi, ycv) {
  s <- sqrt(vi + tau2); sig <- yi > ycv
  sum(dnorm(yi, d, s, log = TRUE) - ifelse(sig, pnorm(ycv, d, s, lower.tail = FALSE, log.p = TRUE), pnorm(ycv, d, s, log.p = TRUE)))
}
prep <- function(yi, vi, side, alpha) { if (side == "left") yi <- -yi; list(yi = yi, vi = vi, ycv = qnorm(alpha / 2, lower.tail = FALSE) * sqrt(vi)) }
# When every study is significant (or none is) the log-likelihood has a ridge: effect to -Inf (+Inf) with tau2 growing in
# proportion; there it tends to sup = k log(k / gap) - k, gap = sum |y - ycv| (a common exponential distribution).
ridge <- function(D) { k <- length(D$yi); sig <- D$yi > D$ycv; if (!(all(sig) || !any(sig))) return(NULL); gap <- sum(abs(D$yi - D$ycv)); list(dir = if (all(sig)) -1 else 1, rate = k / gap, sup = k * log(k / gap) - k) }
tgrid <- function(D, d = mean(D$yi)) { vy <- if (length(D$yi) > 1) var(D$yi) else 0; top <- 100 * max(median(D$vi), vy, max(D$vi), (d - mean(D$yi))^2); bot <- 1e-6 * min(D$vi); c(0, bot * (top / bot)^((0:60) / 60)) }
# maximum over tau2 >= 0 for a given d
max.tau <- function(d, D) {
  g <- tgrid(D, d); v <- vapply(g, function(t) loglik(d, t, D$yi, D$vi, D$ycv), 0); best <- max(v[is.finite(v)])
  for (q in which(is.finite(v))) {
    l <- if (q == 1) -Inf else v[q - 1]; r <- if (q == length(g)) -Inf else v[q + 1]
    if (v[q] >= l && v[q] >= r) {
      lo <- g[max(1, q - 1)]; hi <- g[min(length(g), q + 1)]
      o <- optimize(function(t) loglik(d, t, D$yi, D$vi, D$ycv), c(lo, hi), maximum = TRUE, tol = 1e-13 * max(hi, 1e-300))
      if (is.finite(o$objective)) best <- max(best, o$objective)
    }
  }
  best
}
# maximum over d for a given tau2
max.d <- function(t, D, near = NULL) {
  w <- diff(range(D$yi)) + 6 * sqrt(max(D$vi) + t); g <- seq(min(D$yi) - w, max(D$yi) + w, length.out = 241)
  if (!is.null(near)) g <- c(g, near)
  rg <- ridge(D); if (!is.null(rg)) { d0 <- mean(D$ycv) + rg$dir * rg$rate * (median(D$vi) + t); g <- c(g, d0 + c(-4, -1, -0.25, 0, 0.25, 1, 4) * (w + abs(d0) / 10)) }
  g <- sort(unique(g))
  v <- vapply(g, function(x) loglik(x, t, D$yi, D$vi, D$ycv), 0); best <- max(v[is.finite(v)])
  for (q in which(is.finite(v))) {
    l <- if (q == 1) -Inf else v[q - 1]; r <- if (q == length(g)) -Inf else v[q + 1]
    if (v[q] >= l && v[q] >= r) {
      o <- optimize(function(x) loglik(x, t, D$yi, D$vi, D$ycv), c(g[max(1, q - 1)], g[min(length(g), q + 1)]), maximum = TRUE, tol = 1e-13)
      if (is.finite(o$objective)) best <- max(best, o$objective)
    }
  }
  best
}
exact <- function(D) {
  nll <- function(p) { v <- -loglik(p[1], p[2], D$yi, D$vi, D$ycv); if (is.finite(v)) v else 1e300 }
  sc <- sqrt(max(median(D$vi), var(D$yi)))
  starts <- list(c(mean(D$yi), var(D$yi)), c(mean(D$yi), 0), c(min(D$yi), median(D$vi)), c(max(D$yi), median(D$vi)), c(0, var(D$yi)), c(mean(D$yi), 10 * var(D$yi)),
                 c(mean(D$yi) - 2 * sc, 4 * var(D$yi)), c(weighted.mean(D$yi, 1 / D$vi), 0.1 * median(D$vi)))
  best <- NULL
  for (s in starts) {
    o <- try(nlminb(s, nll, lower = c(-Inf, 0), scale = 1 / c(sc, sc^2), control = list(rel.tol = 1e-15, x.tol = 1e-15, abs.tol = 0, eval.max = 5000, iter.max = 5000)), silent = TRUE)
    if (inherits(o, "try-error")) next
    p <- o$par
    for (it in 1:12) {                                          # Newton polish with Richardson derivatives, in (d / sc, log tau2)
      if (p[2] <= 1e-12 * median(D$vi)) {                       # on the boundary: one-dimensional polish in d
        f1 <- function(u) loglik(u * sc, 0, D$yi, D$vi, D$ycv)
        p[2] <- 0; g1 <- grad(f1, p[1] / sc); h1 <- hessian(f1, p[1] / sc)[1]
        if (!is.finite(g1) || !is.finite(h1) || h1 >= 0) break
        np <- c(p[1] - sc * g1 / h1, 0)
      } else {
        f2 <- function(q) loglik(q[1] * sc, exp(q[2]), D$yi, D$vi, D$ycv); q0 <- c(p[1] / sc, log(p[2]))
        g2 <- try(grad(f2, q0), silent = TRUE); h2 <- try(hessian(f2, q0), silent = TRUE)
        if (inherits(g2, "try-error") || inherits(h2, "try-error") || any(!is.finite(g2)) || any(!is.finite(h2))) break
        st <- try(solve(h2, g2), silent = TRUE); if (inherits(st, "try-error") || any(!is.finite(st)) || abs(st[2]) > 5) break
        np <- c((q0[1] - st[1]) * sc, exp(q0[2] - st[2]))
      }
      if (-nll(np) >= -nll(p)) p <- np else break
    }
    v <- -nll(p); if (is.null(best) || v > best$ll) best <- list(d = p[1], tau2 = p[2], ll = v)
  }
  rg <- ridge(D); best$nomax <- !is.null(rg) && !(best$ll > rg$sup + 1e-10); best$sup <- if (is.null(rg)) NA else rg$sup
  best
}
limits <- function(D, e, level) {
  crit <- qchisq(level, 1); sc <- sqrt(max(median(D$vi), var(D$yi)))
  dev.d <- function(x) 2 * (e$ll - max.tau(x, D)) - crit
  dev.t <- function(t) 2 * (e$ll - max.d(t, D, near = e$d)) - crit
  walk <- function(f, est, dir, step, floor = NULL) {
    a <- est
    for (it in 1:60) {
      b <- est + dir * step; if (!is.null(floor) && b < floor) b <- floor
      fb <- f(b)
      if (is.finite(fb) && fb > 0) return(uniroot(f, sort(c(a, b)), tol = 1e-13 * max(abs(b), sc))$root)
      if (!is.null(floor) && b == floor) return(floor)
      if (!is.finite(fb)) return(dir * Inf)
      a <- b; step <- 2 * step
    }
    dir * Inf
  }
  ts <- 0.25 * max(e$tau2, median(D$vi))
  rg <- ridge(D); open <- if (!is.null(rg) && 2 * (e$ll - rg$sup) < crit) rg$dir else 0     # unbounded confidence set along the ridge
  list(lb = if (open < 0) -Inf else walk(dev.d, e$d, -1, 0.25 * sc), ub = if (open > 0) Inf else walk(dev.d, e$d, 1, 0.25 * sc),
       tau2.lb = if (e$tau2 == 0) 0 else walk(dev.t, e$tau2, -1, min(ts, e$tau2 / 2), floor = 0), tau2.ub = if (open != 0) Inf else walk(dev.t, e$tau2, 1, ts))
}

for (n in names(sets)) for (side in c("right", "left")) for (alpha in c(0.05, 0.10)) {
  S <- sets[[n]]; D <- prep(S$yi, S$vi, side, alpha); id <- list(set = n, side = side, alpha = alpha)
  # ---- puniform as shipped ----
  w <- character(0)
  r <- withCallingHandlers(try(puni_star(yi = S$yi, vi = S$vi, side = side, alpha = alpha, method = "ML"), silent = TRUE),
                           warning = function(c) { w <<- c(w, conditionMessage(c)); invokeRestart("muffleWarning") })
  if (inherits(r, "try-error")) out("ALMPSR", c(id, list(error = as.character(r)))) else {
    dR <- if (side == "left") -r$est else r$est
    out("ALMPSR", c(id, list(k = r$k, ksig = r$ksig, est = r$est, ci.lb = r$ci.lb, ci.ub = r$ci.ub, L.0 = r$L.0, pval.0 = r$pval.0, tau2 = r$tau2, tau2.lb = r$tau2.lb,
                             tau2.ub = r$tau2.ub, L.het = r$L.het, pval.het = r$pval.het, convergence = r$optim.info$convergence,
                             ll = if (is.na(dR)) NA else loglik(dR, r$tau2, D$yi, D$vi, D$ycv), warnings = paste(unique(w), collapse = " | "))))
  }
  # ---- independent maximisation ----
  e <- exact(D); f <- if (side == "left") -1 else 1
  if (e$nomax) { out("ALMPSX", c(id, list(k = length(D$yi), ksig = sum(D$yi > D$ycv), nomax = 1, sup = e$sup, ll = e$ll))); next }
  ll0 <- max.tau(0, D); llh <- max.d(0, D, near = e$d)
  sc <- sqrt(max(median(D$vi), var(D$yi)))                    # derivatives are taken in (d / sc, log tau2) and converted
  sgrad <- if (e$tau2 > 0) grad(function(q) loglik(q[1] * sc, exp(q[2]), D$yi, D$vi, D$ycv), c(e$d / sc, log(e$tau2))) / c(sc, e$tau2) else c(grad(function(u) loglik(u * sc, 0, D$yi, D$vi, D$ycv), e$d / sc) / sc, NA)
  o <- c(id, list(k = length(D$yi), ksig = sum(D$yi > D$ycv), est = f * e$d, tau2 = e$tau2, ll = e$ll, ll0 = ll0, llNoHet = llh, L.0 = 2 * (e$ll - ll0), pval.0 = pchisq(2 * (e$ll - ll0), 1, lower.tail = FALSE),
                 L.het = 2 * (e$ll - llh), pval.het = 0.5 * pchisq(2 * (e$ll - llh), 1, lower.tail = FALSE), grad.d = sgrad[1], grad.tau2 = sgrad[2], sup = e$sup))
  for (level in c(0.95, 0.8)) {
    L <- limits(D, e, level); tag <- if (level == 0.95) "95" else "80"
    lim <- list(if (f > 0) L$lb else -L$ub, if (f > 0) L$ub else -L$lb, L$tau2.lb, L$tau2.ub); names(lim) <- paste0(c("lb", "ub", "tau2.lb", "tau2.ub"), tag)
    o <- c(o, lim)
  }
  out("ALMPSX", o)
}
# ---- log-likelihood values at fixed points, for the engine's own function ----
for (n in intersect(names(sets), c("bcg", "sim3", "sim16", "large.scale"))) {
  S <- sets[[n]]; D <- prep(S$yi, S$vi, "right", 0.05)
  for (d in c(-1, 0, 0.3, 2) * (if (n == "large.scale") 1000 else 1)) for (t in c(0, 0.01, 0.5) * (if (n == "large.scale") 1e6 else 1))
    out("ALMPSLL", list(set = n, d = d, tau2 = t, ll = loglik(d, t, D$yi, D$vi, D$ycv)))
}
out("ALMPSINFO", list(R = R.version.string, puniform = if (nzchar(src)) "0.2.8 (CRAN source)" else as.character(packageVersion("puniform")), numDeriv = as.character(packageVersion("numDeriv")), ok = 1))
cat("ALMPSDONE\n")
