# Reference for the "Hybrid method" panel of the p-curve page: conventional studies (published when significant) with
# replications (published whatever the result). van Aert & van Assen 2018; puniform::hybrid() 0.2.8.
# 1. hybrid() as shipped: the default maximum-likelihood implementation (Wald, and type = "profile") and
#    control = list(implementation = "two") (hybrid, hybrid^0, hybrid^R, fixed effect, replications only);
# 2. an independent maximisation of the same log-likelihood (nlminb from several starts, Newton steps on numDeriv
#    derivatives, standard errors from the numDeriv jacobian of the written-out gradient at that maximum, one-sided
#    in tau2 when the estimate is at 0, profile limits by uniroot at 1e-13), and
#    the hybrid estimating equations solved by uniroot at 1e-13 on brackets that grow.
# Prints one JSON object per line, tagged. Run: Rscript hybrid-reference.R > out.txt, then
# node hybrid-reference-build.mjs out.txt   (PUNIFORM_SRC = the package's R directory when it is not installed)
suppressMessages({ library(metafor); library(numDeriv) })
options(digits = 17, warn = 1)
src <- Sys.getenv("PUNIFORM_SRC")
if (nzchar(src)) {
  for (f in setdiff(list.files(src, pattern = "[.]R$"), c("RcppExports.R", "zzz.R", "data.R"))) source(file.path(src, f))
} else {
  suppressMessages(library(puniform))
  # get_cv_P() is internal to puniform (not exported), so an installed copy needs it from the namespace
  if (!exists("get_cv_P", mode = "function")) get_cv_P <- getFromNamespace("get_cv_P", "puniform")
}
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

# ---- data sets: yi, vi and conventional (1) or replication (0); the page mirrors them for side = "left" ----
sets <- list()
add <- function(name, yi, vi, conv) sets[[name]] <<- list(yi = as.numeric(yi), vi = as.numeric(vi), conv = as.numeric(conv))
zc <- qnorm(0.975)
# one original and one replication: clear, modest, hybrid^0 (average conditional probability above 0.5), hybrid^R (original between p = .025 and .05)
add("pair.clear", c(0.60, 0.15), c(0.04, 0.02), c(1, 0))
add("pair.strong", c(0.90, 0.55), c(0.04, 0.01), c(1, 0))
add("pair.null.replication", c(0.45, -0.02), c(0.04, 0.01), c(1, 0))
add("pair.negative.replication", c(0.50, -0.30), c(0.05, 0.02), c(1, 0))
add("pair.barely", c(round(zc * 0.2 * 1.03, 4), 0.10), c(0.04, 0.01), c(1, 0))
add("pair.large.replication", c(0.42, 0.40), c(0.04, 0.001), c(1, 0))
add("pair.small.replication", c(0.80, 0.20), c(0.02, 0.30), c(1, 0))
add("pair.huge.original", c(3.50, 0.10), c(0.04, 0.02), c(1, 0))
add("pair.days", c(12.5, 3.1), c(25, 9), c(1, 0))                    # effects in days, not standardised
add("pair.thousandths", c(0.0006, 0.00015), c(4e-8, 2e-8), c(1, 0))
# several of each
add("three.three", c(0.62, 0.48, 0.95, 0.21, 0.10, 0.33), c(0.04, 0.02, 0.09, 0.02, 0.03, 0.015), c(1, 1, 1, 0, 0, 0))
add("three.four", c(0.62, 0.48, 0.95, 0.21, 0.10, 0.33, -0.05), c(0.04, 0.02, 0.09, 0.02, 0.03, 0.015, 0.05), c(1, 1, 1, 0, 0, 0, 0))
add("one.five", c(0.55, 0.12, 0.30, 0.02, 0.18, 0.25), c(0.05, 0.02, 0.04, 0.03, 0.01, 0.02), c(1, 0, 0, 0, 0, 0))
add("five.one", c(0.55, 0.62, 0.71, 0.49, 0.93, 0.12), c(0.05, 0.06, 0.09, 0.04, 0.12, 0.004), c(1, 1, 1, 1, 1, 0))
add("nonsignificant.conventional", c(0.62, 0.20, 0.95, 0.21, 0.10, 0.33), c(0.04, 0.02, 0.09, 0.02, 0.03, 0.015), c(1, 1, 1, 0, 0, 0))   # study 2 is conventional but not significant
d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
add("bcg.mirrored", -d$yi, d$vi, as.numeric(-d$yi / sqrt(d$vi) > zc))   # significant trials as conventional, the others as replications
set.seed(20261217)
for (s in 1:12) {
  kc <- c(3, 5, 8, 10, 4, 6, 12, 20, 2, 15, 30, 6)[s]; kr <- c(3, 5, 4, 10, 8, 2, 12, 5, 9, 15, 30, 6)[s]
  mu <- c(0, 0.2, 0.5, 0.1, 0.3, 0, 0.4, 0.2, 0.1, 0, 0.25, 0.6)[s]; tau <- c(0, 0.1, 0.3, 0, 0.15, 0.4, 0.05, 0.2, 0.1, 0, 0.3, 0)[s]
  yi <- numeric(0); vi <- numeric(0)
  while (length(yi) < kc) { v <- runif(1, 0.01, 0.25); y <- rnorm(1, mu, sqrt(v + tau^2)); if (y / sqrt(v) > zc) { yi <- c(yi, y); vi <- c(vi, v) } }
  for (j in seq_len(kr)) { v <- runif(1, 0.005, 0.1); yi <- c(yi, rnorm(1, mu, sqrt(v + tau^2))); vi <- c(vi, v) }
  add(paste0("sim", s), round(yi, 4), round(vi, 5), c(rep(1, kc), rep(0, kr)))
}
only <- Sys.getenv("ALMHY_ONLY")
if (nzchar(only)) sets <- sets[intersect(names(sets), strsplit(only, ",")[[1]])]
for (n in names(sets)) out("ALMHYDATA", c(list(set = n), sets[[n]]))

# ---- the log-likelihood, written out independently of puniform (in d and tau2) ----
CONV <- NULL   # set per analysis: TRUE for conventional studies (truncated density), FALSE for replications
loglik <- function(d, tau2, yi, vi, ycv) {
  s <- sqrt(vi + tau2); sig <- yi > ycv
  sum(dnorm(yi, d, s, log = TRUE) - ifelse(CONV, ifelse(sig, pnorm(ycv, d, s, lower.tail = FALSE, log.p = TRUE), pnorm(ycv, d, s, log.p = TRUE)), 0))
}
prep <- function(yi, vi, side, alpha) { if (side == "left") yi <- -yi; list(yi = yi, vi = vi, ycv = qnorm(alpha / 2, lower.tail = FALSE) * sqrt(vi)) }
# When every study is significant (or none is) the log-likelihood has a ridge: effect to -Inf (+Inf) with tau2 growing in
# proportion; there it tends to sup = k log(k / gap) - k, gap = sum |y - ycv| (a common exponential distribution).
ridge <- function(D) { k <- length(D$yi); sig <- D$yi > D$ycv; if (!all(CONV) || !(all(sig) || !any(sig))) return(NULL); gap <- sum(abs(D$yi - D$ycv)); list(dir = if (all(sig)) -1 else 1, rate = k / gap, sup = k * log(k / gap) - k) }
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


# ---- the hybrid estimating equations, written out independently ----
qvals <- function(d, D) ifelse(CONV, exp(pnorm(D$yi, d, sqrt(D$vi), lower.tail = FALSE, log.p = TRUE) - pnorm(D$ycv, d, sqrt(D$vi), lower.tail = FALSE, log.p = TRUE)), pnorm(D$yi, d, sqrt(D$vi), lower.tail = FALSE))
# sum(q) - target without cancellation. With one study far above the others (pair.huge.original, z = 17.5) its q is
# about 1e-16 where the q of the other is 1 - 1e-16, and sum(qvals) is exactly k/2 over a whole stretch of d (1.27 to
# 1.86; uniroot then stops anywhere on it: 1.390, where the root is 1.508). A q above 1/2 therefore enters as its
# complement, and the whole numbers are added apart. Complements: P(Y <= y) for a replication, and
# -expm1(log Q(y) - log Q(ycv)) for a conventional study (pnorm(log.p = TRUE) keeps the small lower tail far to the left).
qparts <- function(d, D) {
  s <- sqrt(D$vi); lq <- pnorm(D$yi, d, s, lower.tail = FALSE, log.p = TRUE) - pnorm(D$ycv, d, s, lower.tail = FALSE, log.p = TRUE)
  list(q = qvals(d, D), c = ifelse(CONV, -expm1(lq), pnorm(D$yi, d, s)))
}
solve.q <- function(target, D) {
  f <- function(d) { p <- qparts(d, D); big <- p$q > 0.5; (sum(big) - target) + sum(p$q[!big]) - sum(p$c[big]) }
  w <- max(sqrt(D$vi)); lo <- min(D$yi) - w; hi <- max(D$yi) + w; st <- w
  for (it in 1:200) { if (f(lo) <= 0) break; lo <- lo - st; st <- 2 * st }
  st <- w; for (it in 1:200) { if (f(hi) >= 0) break; hi <- hi + st; st <- 2 * st }
  uniroot(f, c(lo, hi), tol = 1e-13 * max(abs(c(lo, hi))))$root
}
irwin.hall <- function(x, k) { j <- 0:floor(x); sum((-1)^j * choose(k, j) * (x - j)^k) / factorial(k) }
fe <- function(yi, vi) { w <- 1 / vi; est <- sum(w * yi) / sum(w); se <- sqrt(1 / sum(w)); list(est = est, se = se, z = est / se, p = 2 * pnorm(abs(est / se), lower.tail = FALSE)) }
grab <- function(r, names) { o <- list(); for (n in names) { v <- r[[n]]; o[[n]] <- if (is.null(v) || length(v) == 0) NA else as.numeric(v[1]) }; o }
shipped <- function(tag, id, expr) {
  w <- character(0)
  r <- withCallingHandlers(try(suppressMessages(expr), silent = TRUE), warning = function(c) { w <<- c(w, conditionMessage(c)); invokeRestart("muffleWarning") })
  if (inherits(r, "try-error")) { out(tag, c(id, list(error = as.character(r)))); return(invisible(NULL)) }
  o <- if (tag == "ALMHYTWO") grab(r, c("est", "ci.lb", "ci.ub", "L.0", "pval.0", "est.hyr", "ci.lb.hyr", "ci.ub.hyr", "L.0.hyr", "pval.0.hyr", "pval.o", "est.hy0", "ci.lb.hy0", "ci.ub.hy0", "L.0.hy0", "pval.0.hy0",
                                             "est.fe", "se.fe", "ci.lb.fe", "ci.ub.fe", "zval.fe", "pval.fe", "est.repl", "se.repl", "ci.lb.repl", "ci.ub.repl", "stat.repl", "pval.repl"))
       else c(grab(r, c("est", "tau2", "L.0", "pval.0", "L.het", "pval.het", "ci.lb", "ci.ub", "tau2.lb", "tau2.ub")), list(se = r$se[1], se.tau2 = r$se[2], convergence = r$optim.info$convergence))
  out(tag, c(id, o, list(warnings = paste(unique(w), collapse = " | "))))
}

for (n in names(sets)) for (side in c("right", "left")) {
  S <- sets[[n]]; f <- if (side == "left") -1 else 1; yi <- f * S$yi   # the left analysis is the mirrored data with side = "left"
  CONV <- S$conv == 1; D <- prep(yi, S$vi, side, 0.05); id <- list(set = n, side = side)
  allsig <- all(D$yi[CONV] > D$ycv[CONV])
  # ---- hybrid() as shipped ----
  shipped("ALMHYML", id, hybrid(yi = yi, vi = S$vi, conventional = S$conv, side = side))
  shipped("ALMHYPROF", id, hybrid(yi = yi, vi = S$vi, conventional = S$conv, side = side, control = list(type = "profile")))
  shipped("ALMHYTWO", id, hybrid(yi = yi, vi = S$vi, conventional = S$conv, side = side, control = list(implementation = "two")))
  # ---- independent: maximum likelihood ----
  e <- exact(D); ll0 <- max.tau(0, D); llh <- max.d(0, D, near = e$d)
  sc <- sqrt(max(median(D$vi), var(D$yi)))
  # observed information in (d / sc, tau2 / sc^2): Richardson derivatives of the gradient written out below, taken
  # one-sidedly (upwards) in tau2 when the estimate is at or near 0
  gradll <- function(q) {
    d <- q[1] * sc; t <- q[2] * sc^2; v <- D$vi + t; s <- sqrt(v); r <- D$yi - d; u <- (D$ycv - d) / s; sig <- D$yi > D$ycv
    G1 <- ifelse(CONV, ifelse(sig, -exp(dnorm(u, log = TRUE) - pnorm(u, lower.tail = FALSE, log.p = TRUE)), exp(dnorm(u, log = TRUE) - pnorm(u, log.p = TRUE))), 0)
    c(sum(r / v + G1 / s) * sc, sum(0.5 * (r^2 / v - 1) / v + G1 * u / (2 * v)) * sc^2)
  }
  q0 <- c(e$d / sc, e$tau2 / sc^2)
  H <- if (q0[2] > 1e-3) jacobian(gradll, q0) else jacobian(gradll, q0, side = c(NA, 1)); H <- (H + t(H)) / 2
  V <- try(solve(-H), silent = TRUE)
  se <- if (inherits(V, "try-error")) c(NA, NA) else suppressWarnings(sqrt(diag(V))) * c(sc, sc^2)
  o <- c(id, list(k = length(D$yi), kconv = sum(CONV), allsig = allsig, est = f * e$d, tau2 = e$tau2, ll = e$ll, se = se[1], se.tau2 = se[2], zWald = f * e$d / se[1], pWald = 2 * pnorm(abs(e$d / se[1]), lower.tail = FALSE),
                 L.0 = 2 * (e$ll - ll0), pval.0 = pchisq(2 * (e$ll - ll0), 1, lower.tail = FALSE), L.het = 2 * (e$ll - llh), pval.het = 0.5 * pchisq(2 * (e$ll - llh), 1, lower.tail = FALSE)))
  L <- limits(D, e, 0.95); o <- c(o, list(lb = if (f > 0) L$lb else -L$ub, ub = if (f > 0) L$ub else -L$lb, tau2.lb = L$tau2.lb, tau2.ub = L$tau2.ub))
  out("ALMHYX", o)
  # ---- independent: hybrid, hybrid^0, hybrid^R ----
  if (allsig && any(!CONV)) {
    k <- length(D$yi); cv <- get_cv_P(k); est <- solve.q(k / 2, D); lo <- solve.q(cv, D); hi <- solve.q(k - cv, D); q0 <- qvals(0, D); x <- sum(q0)
    cdf <- if (x <= k / 2) irwin.hall(x, k) else 1 - irwin.hall(k - x, k)
    fa <- fe(D$yi, D$vi); fr <- fe(D$yi[!CONV], D$vi[!CONV]); fc <- fe(D$yi[CONV], D$vi[CONV])
    out("ALMHYQ", c(id, list(est = f * est, lb = if (f > 0) lo else -hi, ub = if (f > 0) hi else -lo, sumq = x, ave = x / k, p.exact = 2 * min(cdf, 1 - cdf), q0 = q0,
                             fe.est = f * fa$est, fe.se = fa$se, fe.z = f * fa$z, fe.p = fa$p, repl.est = f * fr$est, repl.se = fr$se, repl.z = f * fr$z, repl.p = fr$p, conv.p = fc$p)))
  }
}
out("ALMHYINFO", list(R = R.version.string, puniform = if (nzchar(src)) "0.2.8 (CRAN source)" else as.character(packageVersion("puniform")), numDeriv = as.character(packageVersion("numDeriv")), ok = 1))
cat("ALMHYDONE\n")
