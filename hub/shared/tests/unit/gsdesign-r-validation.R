# gsdesign-r-validation.R
#
# Independent R reference for shared/gsdesign.js (the gsdesign page).
#
# Two references:
#
# (A) the gsDesign package itself (section 1b). Its numerical kernel is compiled C, which the repository's WebR
#     cannot load, so gsdesign-4.0.0-c-shim.R transcribes that kernel into R and the package's own R code runs on
#     top of it. Source the shim first (it needs GSDESIGN_SRC, a checkout of github.com/cran/gsDesign):
#       GSDESIGN_SRC <- "..."; source("gsdesign-4.0.0-c-shim.R"); source("gsdesign-r-validation.R")
#     Without it the "package" array is empty and "gsDesign" is null.
#
# (B) an INDEPENDENT R IMPLEMENTATION of the published method, not a call into the package (section 1):
#
#   * joint law of the sequential Z statistics by the Armitage-McPherson-Rowe
#     recursion (Jennison & Turnbull 2000, ch. 19), integrated with composite
#     16-point Gauss-Legendre panels (the page and gsDesign use the
#     Jennison-Turnbull Simpson grid, r = 18) - so the quadrature is different;
#   * boundaries from the Lan-DeMets error-spending definition by stats::uniroot
#     (the page and gsDesign use Newton steps to tol = 1e-6);
#   * maximum information from the power equation by stats::uniroot;
#   * test.type 1 (one-sided), 2 (two-sided symmetric), 3 (binding beta-spending
#     futility), 4 (non-binding beta-spending futility) as defined in the
#     gsDesign manual;
#   * a cross-check of the recursion itself against mvtnorm::pmvnorm (Miwa) for
#     2- and 3-look designs;
#   * exact operating characteristics of the simulated two-group means trial
#     (rpact getSimulationMeans rules): group-sequential / inverse-normal without
#     re-estimation for any number of looks, and conditional-power sample-size
#     re-estimation for two-look designs by one-dimensional quadrature.
#
# It prints one JSON document (cases + reference values). Regenerate with
#   Rscript gsdesign-r-validation.R > gsdesign-r-validation.json
# (or the repository's WebR). Base R + mvtnorm; the exact designs take about half an hour in WebR, so
# GSD_CHUNK <- c(i, n) splits them over n runs and GSD_PACKAGE_ONLY <- TRUE skips them.

options(digits = 17)

# ---------- Gauss-Legendre (Golub-Welsch) ----------
gl_rule <- function(n) {
  i <- seq_len(n - 1); b <- i / sqrt(4 * i^2 - 1)
  J <- matrix(0, n, n); J[cbind(i, i + 1)] <- b; J[cbind(i + 1, i)] <- b
  e <- eigen(J, symmetric = TRUE)
  o <- order(e$values)
  list(x = e$values[o], w = 2 * e$vectors[1, o]^2)
}
GL <- gl_rule(16)
NPANEL <- 40
nodes <- function(lo, hi) {
  ed <- seq(lo, hi, length.out = NPANEL + 1); hw <- (ed[2] - ed[1]) / 2
  mid <- (ed[-1] + ed[-(NPANEL + 1)]) / 2
  list(z = as.vector(outer(GL$x * hw, mid, "+")), w = rep(GL$w * hw, NPANEL))
}
SPAN <- 10  # integrate each look over mean +- SPAN (unit-variance Z): tail < 1e-22

# ---------- recursion ----------
# state after look k-1: nodes z, masses h (sub-density x weight), information Iprev
gs_start <- function(theta) list(k = 0, theta = theta)
# crossing probabilities at the next look for candidate bounds (vectorised over neither)
gs_cross <- function(st, I, a, b) {
  th <- st$theta
  if (st$k == 0) {
    mu <- th * sqrt(I)
    return(c(lo = pnorm(a - mu), up = pnorm(b - mu, lower.tail = FALSE)))
  }
  dI <- I - st$I; s <- sqrt(dI / I); m <- (st$z * sqrt(st$I) + th * dI) / sqrt(I)
  c(lo = sum(st$h * pnorm((a - m) / s)), up = sum(st$h * pnorm((b - m) / s, lower.tail = FALSE)))
}
gs_advance <- function(st, I, a, b) {
  th <- st$theta; mu <- th * sqrt(I)
  lo <- max(a, mu - SPAN); hi <- min(b, mu + SPAN)
  if (!(hi > lo)) return(list(k = st$k + 1, theta = th, I = I, z = numeric(0), h = numeric(0)))
  nd <- nodes(lo, hi)
  if (st$k == 0) h <- nd$w * dnorm(nd$z - mu)
  else {
    dI <- I - st$I; s <- sqrt(dI / I); m <- (st$z * sqrt(st$I) + th * dI) / sqrt(I)
    h <- nd$w * as.vector(dnorm(outer(nd$z, m, "-") / s) %*% st$h) / s
  }
  list(k = st$k + 1, theta = th, I = I, z = nd$z, h = h)
}
gs_prob <- function(theta, I, a, b) {
  K <- length(I); st <- gs_start(theta); lo <- up <- numeric(K)
  for (k in seq_len(K)) {
    p <- if (k > 1 && length(st$z) == 0) c(lo = 0, up = 0) else gs_cross(st, I[k], a[k], b[k])
    lo[k] <- p[["lo"]]; up[k] <- p[["up"]]
    if (k < K) st <- gs_advance(st, I[k], a[k], b[k])
  }
  list(lo = lo, up = up)
}
root <- function(f, lo, hi) uniroot(f, c(lo, hi), tol = 1e-13, maxiter = 1000)$root
solve_up <- function(st, I, a, target) {   # upper bound with P(cross up) = target
  if (!(target > 0)) return(Inf)
  root(function(b) gs_cross(st, I, a, b)[["up"]] - target, -30, 30)
}
solve_lo <- function(st, I, b, target) {   # lower bound with P(cross lo) = target
  if (!(target > 0)) return(-Inf)
  root(function(a) gs_cross(st, I, a, b)[["lo"]] - target, -30, 30)
}

# root of an increasing f(Imax): bracket upwards from 0.4 (Imax is in units of the fixed design)
root_up <- function(f) {
  lo <- 0.4; hi <- 0.5
  while (f(hi) < 0) { lo <- hi; hi <- hi * 1.25; if (hi > 50) stop("no information solves the power equation") }
  root(f, lo, hi)
}

# ---------- spending functions (definitions from the gsDesign manual) ----------
spend <- function(fam, par, total, t) switch(fam,
  LDOF = 2 * pnorm(qnorm(total / 2, lower.tail = FALSE) / sqrt(t), lower.tail = FALSE),
  LDPocock = total * log(1 + (exp(1) - 1) * t),
  Power = total * t^par,
  HSD = if (par == 0) total * t else total * (1 - exp(-t * par)) / (1 - exp(-par)))

# ---------- designs ----------
# one-sided upper bounds under H0, no lower bound (type 1, and type 4's non-binding upper)
upper_h0 <- function(timing, fp) {
  K <- length(timing); st <- gs_start(0); b <- numeric(K)
  for (k in seq_len(K)) {
    b[k] <- solve_up(st, timing[k], -Inf, fp[k])
    if (k < K) st <- gs_advance(st, timing[k], -Inf, b[k])
  }
  b
}
sym_h0 <- function(timing, fp) {            # type 2: a = -b, each tail spends fp
  K <- length(timing); st <- gs_start(0); b <- numeric(K)
  for (k in seq_len(K)) {
    b[k] <- if (k == 1) qnorm(fp[1], lower.tail = FALSE)
            else root(function(x) gs_cross(st, timing[k], -x, x)[["up"]] - fp[k], 0, 30)
    if (k < K) st <- gs_advance(st, timing[k], -b[k], b[k])
  }
  b
}
# lower bounds under H1 (theta = delta) spending fn, given upper bounds b (type 4),
# or upper and lower solved together look by look (type 3, binding)
bounds_34 <- function(I, delta, fp, fn, bfix) {
  K <- length(I); s0 <- gs_start(0); s1 <- gs_start(delta); a <- b <- numeric(K)
  for (k in seq_len(K)) {
    b[k] <- if (is.null(bfix)) solve_up(s0, I[k], -Inf, fp[k]) else bfix[k]
    a[k] <- solve_lo(s1, I[k], Inf, fn[k])
    if (k < K) { if (is.null(bfix)) s0 <- gs_advance(s0, I[k], a[k], b[k]); s1 <- gs_advance(s1, I[k], a[k], b[k]) }
  }
  list(a = a, b = b)
}
design <- function(tt, alpha, beta, timing, sfu, sfupar, sfl = NULL, sflpar = NULL) {
  K <- length(timing)
  fp <- diff(c(0, spend(sfu, sfupar, alpha, timing)))
  delta <- qnorm(alpha, lower.tail = FALSE) + qnorm(beta, lower.tail = FALSE)  # n.fix = 1
  if (tt == 1 || tt == 2) {
    b <- if (tt == 1) upper_h0(timing, fp) else sym_h0(timing, fp)
    a <- if (tt == 1) rep(-Inf, K) else -b
    Imax <- root_up(function(x) sum(gs_prob(delta, x * timing, a, b)$up) - (1 - beta))
  } else {
    fn <- diff(c(0, spend(sfl, sflpar, beta, timing)))
    bfix <- if (tt == 4) upper_h0(timing, fp) else NULL
    f <- function(x) { ab <- bounds_34(x * timing, delta, fp, fn, bfix); sum(gs_prob(delta, x * timing, ab$a, ab$b)$up) - (1 - beta) }
    Imax <- root_up(f)
    ab <- bounds_34(Imax * timing, delta, fp, fn, bfix); a <- ab$a; b <- ab$b
    a[K] <- b[K]   # at the solution the last futility bound meets the efficacy bound
  }
  I <- Imax * timing
  p0 <- gs_prob(0, I, a, b); p1 <- gs_prob(delta, I, a, b)
  en <- function(p) { stopk <- p$lo + p$up; sum(I[-K] * stopk[-K]) + I[K] * (1 - sum(stopk[-K])) }
  list(delta = delta, nI = I, upper = b, lower = a, up0 = p0$up, up1 = p1$up, lo0 = p0$lo, lo1 = p1$lo,
       en0 = en(p0), en1 = en(p1), fp = fp)
}

# ---------- JSON ----------
num <- function(x) paste0("[", paste(ifelse(is.finite(x), formatC(x, digits = 17, format = "g"),
  ifelse(is.na(x), "null", ifelse(x > 0, "\"Inf\"", "\"-Inf\""))), collapse = ","), "]")
num1 <- function(x) formatC(x, digits = 17, format = "g")
out <- character(0)

# ---------- (0) recursion against mvtnorm::pmvnorm ----------
suppressWarnings(suppressMessages(library(mvtnorm)))
mv <- character(0); mvmax <- 0
for (cs in list(list(I = c(1, 2), a = c(-0.5, -Inf), b = c(2.5, 2), th = 0.7),
                list(I = c(0.3, 0.6, 1), a = c(-1, 0, 1), b = c(3, 2.5, 2.1), th = 2.5),
                list(I = c(2, 3, 9), a = c(-Inf, -Inf, -Inf), b = c(2.8, 2.4, 2), th = 1),
                list(I = c(1, 4, 5), a = c(-2.5, -2.2, -2), b = c(2.5, 2.2, 2), th = 0))) {
  K <- length(cs$I); S <- outer(seq_len(K), seq_len(K), function(i, j) sqrt(pmin(cs$I[i], cs$I[j]) / pmax(cs$I[i], cs$I[j])))
  mu <- cs$th * sqrt(cs$I); mine <- gs_prob(cs$th, cs$I, cs$a, cs$b); ref <- numeric(K)
  for (k in seq_len(K)) {
    lower <- c(cs$a[seq_len(k - 1)], cs$b[k]); upper <- c(cs$b[seq_len(k - 1)], Inf)
    ref[k] <- if (k == 1) pnorm(cs$b[1] - mu[1], lower.tail = FALSE)
      else pmvnorm(lower = lower, upper = upper, mean = mu[1:k], sigma = S[1:k, 1:k], algorithm = Miwa(steps = 4097))[1]
  }
  mvmax <- max(mvmax, abs(ref - mine$up))
  mv <- c(mv, sprintf("{\"I\":%s,\"a\":%s,\"b\":%s,\"theta\":%s,\"up_recursion\":%s,\"up_pmvnorm\":%s}",
    num(cs$I), num(cs$a), num(cs$b), num1(cs$th), num(mine$up), num(ref)))
}

# ---------- (1) designs ----------
timings <- list(
  k1 = 1, k2 = c(0.5, 1), k2e = c(0.2, 1), k2l = c(0.9, 1), k3 = (1:3) / 3, k3u = c(0.3, 0.6, 1),
  k3x = c(0.1, 0.85, 1), k4 = (1:4) / 4, k4u = c(0.15, 0.4, 0.7, 1), k5 = (1:5) / 5,
  k6u = c(0.1, 0.25, 0.45, 0.6, 0.8, 1), k8 = (1:8) / 8, k10 = (1:10) / 10)
sfs <- list(c("LDOF", 1), c("LDPocock", 1), c("Power", 1), c("Power", 2), c("Power", 3.5), c("Power", 0.5),
            c("HSD", -4), c("HSD", -2), c("HSD", 1), c("HSD", 0), c("HSD", 3))
ab <- list(c(0.025, 0.1), c(0.025, 0.2), c(0.05, 0.1), c(0.005, 0.05), c(0.1, 0.3), c(0.001, 0.5), c(0.2, 0.01))
des <- character(0); id <- 0
# GSD_CHUNK <- c(i, n) (set before sourcing) computes only the designs with id %% n == i, so that the
# fixture can be generated by n parallel runs whose "designs" arrays are then concatenated in id order.
# GSD_OUT (a file path) additionally appends each design as it is finished.
add <- function(tt, alpha, beta, tn, su, sl) {
  id <<- id + 1; timing <- timings[[tn]]
  if (exists("GSD_PACKAGE_ONLY") || (exists("GSD_CHUNK") && id %% GSD_CHUNK[2] != GSD_CHUNK[1])) return(invisible())
  r <- tryCatch(design(tt, alpha, beta, timing, su[1], as.numeric(su[2]), sl[1], as.numeric(sl[2])), error = function(e) NULL)
  if (is.null(r)) return(invisible())
  des <<- c(des, sprintf(paste0("{\"id\":%d,\"testType\":%d,\"alpha\":%s,\"beta\":%s,\"timing\":%s,\"timingName\":\"%s\",",
    "\"sfu\":{\"family\":\"%s\",\"param\":%s},\"sfl\":{\"family\":\"%s\",\"param\":%s},",
    "\"delta\":%s,\"nI\":%s,\"upper\":%s,\"lower\":%s,\"up0\":%s,\"up1\":%s,\"lo0\":%s,\"lo1\":%s,\"en0\":%s,\"en1\":%s}"),
    id, tt, num1(alpha), num1(beta), num(timing), tn, su[1], su[2], sl[1], sl[2],
    num1(r$delta), num(r$nI), num(r$upper), num(r$lower), num(r$up0), num(r$up1), num(r$lo0), num(r$lo1), num1(r$en0), num1(r$en1)))
  if (exists("GSD_OUT")) cat(des[length(des)], "\n", file = GSD_OUT, append = TRUE)
}
# design type x timing x a rotating subset of the efficacy spending functions (a third for types 1-2,
# a sixth for the futility designs, which cost a nested root search), default error rates
for (tt in 1:4) for (tn in names(timings)) for (i in seq_along(sfs)) {
  if ((i + match(tn, names(timings)) + tt) %% (if (tt <= 2) 3 else 6) != 0) next
  sl <- sfs[[c(8, 7, 3, 9, 10, 1, 2, 4, 8, 6, 5)[i]]]
  add(tt, 0.025, 0.1, tn, sfs[[i]], sl)
}
# other error rates on a rotating subset
j <- 0
for (e in ab[-1]) for (tt in 1:4) for (tn in c("k2", "k4u", "k5")) {
  j <- j + 1; add(tt, e[1], e[2], tn, sfs[[1 + j %% length(sfs)]], sfs[[1 + (3 * j + 1) %% length(sfs)]])
}

# ---------- (1b) the gsDesign package itself ----------
# Runs when gsdesign-4.0.0-c-shim.R has been sourced first (GSDESIGN_SRC set to a checkout of the CRAN source):
# gsDesign's own R code on an R transcription of its C kernel. A wider grid than (1), because it is cheap:
# every second (design type x timing x efficacy spending function), and six other error-rate pairs on seven timings.
# A design the package refuses is recorded with its error message - the page must refuse it too.
pkg <- character(0); have_gsd <- exists("gsDesign") && exists("GSDESIGN_VERSION")
if (have_gsd) {
  sff <- list(LDOF = sfLDOF, LDPocock = sfLDPocock, Power = sfPower, HSD = sfHSD); pid <- 0
  padd <- function(tt, alpha, beta, tn, su, sl) {
    pid <<- pid + 1; timing <- timings[[tn]]
    if (exists("GSD_PCHUNK") && pid %% GSD_PCHUNK[2] != GSD_PCHUNK[1]) return(invisible())
    par <- function(s) if (s[1] %in% c("LDOF", "LDPocock")) NULL else as.numeric(s[2])
    args <- list(k = length(timing), test.type = tt, alpha = alpha, beta = beta, sfu = sff[[su[1]]], sfupar = par(su), sfl = sff[[sl[1]]], sflpar = par(sl))
    if (length(timing) > 1) args$timing <- timing        # a single analysis takes no timing argument
    x <- tryCatch(do.call(gsDesign, args), error = function(e) conditionMessage(e))
    head <- sprintf("{\"id\":%d,\"testType\":%d,\"alpha\":%s,\"beta\":%s,\"timing\":%s,\"timingName\":\"%s\",\"sfu\":{\"family\":\"%s\",\"param\":%s},\"sfl\":{\"family\":\"%s\",\"param\":%s},",
                    pid, tt, num1(alpha), num1(beta), num(timing), tn, su[1], su[2], sl[1], sl[2])
    body <- if (is.character(x)) sprintf("\"error\":\"%s\"}", gsub("[\"\\\\\n]", " ", x)) else
      sprintf("\"delta\":%s,\"nI\":%s,\"upper\":%s,\"lower\":%s,\"up0\":%s,\"up1\":%s,\"lo0\":%s,\"lo1\":%s,\"en0\":%s,\"en1\":%s}",
        num1(x$delta), num(x$n.I), num(x$upper$bound), num(if (tt == 1) rep(-Inf, x$k) else x$lower$bound), num(x$upper$prob[, 1]), num(x$upper$prob[, 2]),
        num(if (tt == 1) rep(0, x$k) else x$lower$prob[, 1]), num(if (tt == 1) rep(0, x$k) else x$lower$prob[, 2]), num1(x$en[1]), num1(x$en[2]))
    pkg <<- c(pkg, paste0(head, body))
    if (exists("GSD_OUT")) cat(pkg[length(pkg)], "\n", file = GSD_OUT, append = TRUE)
  }
  for (tt in 1:4) for (tn in names(timings)) for (i in seq_along(sfs)) {
    if ((i + match(tn, names(timings)) + tt) %% 2 != 0) next
    padd(tt, 0.025, 0.1, tn, sfs[[i]], sfs[[c(8, 7, 3, 9, 10, 1, 2, 4, 8, 6, 5)[i]]])
  }
  j <- 0
  for (e in ab[-1]) for (tt in 1:4) for (tn in c("k2", "k2e", "k3u", "k4u", "k5", "k6u", "k10")) {
    j <- j + 1; padd(tt, e[1], e[2], tn, sfs[[1 + j %% length(sfs)]], sfs[[1 + (3 * j + 1) %% length(sfs)]])
  }
}

# ---------- (2) simulation operating characteristics ----------
# two-group means, allocation 1:1, known sd: stage-wise z_k ~ N(alt sqrt(n_k) / (2 sd), 1)
sim <- character(0)
sim_gs <- function(name, ir, cv, fb, sd, nmax, alts) {
  K <- length(ir); planned <- ir * nmax
  for (alt in alts) {
    I <- planned / (4 * sd^2); a <- c(ifelse(is.na(fb), -Inf, fb), -Inf)[1:K]
    p <- gs_prob(alt, I, a, cv); stopk <- p$lo + p$up
    reach <- c(1, 1 - cumsum(stopk)[-K]); en <- sum(diff(c(0, planned)) * reach)
    sim <<- c(sim, sprintf(paste0("{\"name\":\"%s\",\"kind\":\"gs\",\"ir\":%s,\"cv\":%s,\"fb\":%s,\"sd\":%s,\"planned\":%s,",
      "\"alt\":%s,\"reject\":%s,\"futility\":%s,\"expectedN\":%s}"), name, num(ir), num(cv), num(fb), num1(sd), num(planned),
      num1(alt), num(p$up), num(p$lo[-K]), num1(en)))
  }
}
sim_ssr <- function(name, ir, cv, fb1, sd, n1, cp, minN2, maxN2, thetaH1, alts, method) {
  for (alt in alts) {
    nz1 <- alt * sqrt(n1) / (2 * sd); lo <- if (is.na(fb1)) nz1 - SPAN else max(fb1, nz1 - SPAN); hi <- min(cv[1], nz1 + SPAN)
    nd <- nodes(lo, hi); z1 <- nd$z; f <- nd$w * dnorm(z1 - nz1)
    ccv <- (cv[2] * sqrt(ir[2]) - z1 * sqrt(ir[1])) / sqrt(ir[2] - ir[1])
    eff <- z1 * sqrt(4 / n1) * sd
    thStd <- (if (is.na(thetaH1)) eff else rep(thetaH1, length(z1))) / (2 * sd)
    n2 <- pmin(pmax(minN2, pmax(0, ccv + qnorm(cp))^2 / pmax(1e-12, thStd)^2), maxN2)
    nz2 <- alt * sqrt(n2) / (2 * sd)
    # inverse normal: reject iff z2 >= ccv. pooled ("groupSequential"): overall z over the realised n
    crit <- if (method == "inverseNormal") ccv else (cv[2] * sqrt(n1 + n2) - sqrt(n1) * z1) / sqrt(n2)
    rej2 <- sum(f * pnorm(crit - nz2, lower.tail = FALSE))
    rej1 <- pnorm(cv[1] - nz1, lower.tail = FALSE); fut1 <- if (is.na(fb1)) 0 else pnorm(fb1 - nz1)
    cpAch <- sum(f * pnorm(ccv - thStd * sqrt(n2), lower.tail = FALSE)) / sum(f)
    sim <<- c(sim, sprintf(paste0("{\"name\":\"%s\",\"kind\":\"ssr\",\"method\":\"%s\",\"ir\":%s,\"cv\":%s,\"fb\":%s,\"sd\":%s,\"n1\":%s,",
      "\"cp\":%s,\"minN2\":%s,\"maxN2\":%s,\"thetaH1\":%s,\"alt\":%s,\"reject\":%s,\"futility\":%s,\"expectedN\":%s,",
      "\"meanStage2N\":%s,\"cpAchieved\":%s}"), name, method, num(ir), num(cv), num(fb1), num1(sd), num1(n1), num1(cp),
      num1(minN2), num1(maxN2), if (is.na(thetaH1)) "null" else num1(thetaH1), num1(alt), num(c(rej1, rej2)), num(fut1),
      num1(n1 + sum(f * n2)), num1(sum(f * n2) / sum(f)), num1(cpAch)))
  }
}
sim_gs("obf4", (1:4) / 4, c(4.3326, 2.9631, 2.3590, 2.0141), c(NA, NA, NA), 1, 200, c(0, 0.2, 0.4, 0.6))
sim_gs("poc3fut", c(0.3, 0.6, 1), c(2.31, 2.29, 2.27), c(-0.5, 0.6), 2.5, 150, c(-0.5, 0, 0.8, 1.5))
sim_gs("k2", c(0.5, 1), c(2.8, 1.98), c(0), 1, 100, c(0, 0.3, 0.56))
sim_gs("k5mix", (1:5) / 5, c(3.5, 3.0, 2.6, 2.3, 2.05), c(NA, -0.2, NA, 1.0), 10, 400, c(0, 2, 4))
sim_gs("k1", 1, 1.96, numeric(0), 1, 80, c(0, 0.5))
sim_ssr("ssr-in", c(0.5, 1), c(2.797, 1.977), NA, 1, 100, 0.9, 50, 400, NA, c(0, 0.2, 0.4), "inverseNormal")
sim_ssr("ssr-in-fut", c(0.5, 1), c(2.797, 1.977), 0, 1, 100, 0.8, 100, 300, 0.4, c(0, 0.25, 0.4), "inverseNormal")
sim_ssr("ssr-in-uneq", c(0.3, 1), c(3.2, 1.97), -0.3, 2, 60, 0.9, 20, 500, NA, c(0, 0.6, 1.0), "inverseNormal")
sim_ssr("ssr-pooled", c(0.5, 1), c(2.797, 1.977), NA, 1, 100, 0.9, 50, 400, NA, c(0, 0.3), "groupSequential")

# ---------- (3) conditional power closed form ----------
cpw <- character(0)
for (z in c(-1, 0, 0.5, 1.2, 2, 3.5)) for (t in c(0.05, 0.25, 0.5, 0.8, 0.99)) for (zK in c(1.96, 2.2, 3)) for (th in c(NA, 0, 1.5, 3.2415)) {
  # B-value form (Proschan, Lan & Wittes 2006): B(1) | B(t) ~ N(B(t) + theta (1 - t), 1 - t)
  thv <- if (is.na(th)) z / sqrt(t) else th
  v <- pnorm(zK, mean = z * sqrt(t) + thv * (1 - t), sd = sqrt(1 - t), lower.tail = FALSE)
  cpw <- c(cpw, sprintf("[%s,%s,%s,%s,%s]", num1(z), num1(t), num1(zK), if (is.na(th)) "null" else num1(th), num1(v)))
}

cat("{\n\"reference\":\"independent R implementation (Armitage-McPherson-Rowe recursion, Gauss-Legendre; error-spending bounds by uniroot); not the gsDesign package\",\n")
cat(sprintf("\"R\":\"%s\",\"mvtnorm\":\"%s\",\n", R.version.string, as.character(packageVersion("mvtnorm"))))
cat(sprintf("\"pmvnorm_max_abs_diff\":%s,\n\"pmvnorm\":[\n%s\n],\n", num1(mvmax), paste(mv, collapse = ",\n")))
cat(sprintf("\"designs\":[\n%s\n],\n", paste(des, collapse = ",\n")))
cat(sprintf("\"gsDesign\":%s,\"package\":[\n%s\n],\n", if (have_gsd) paste0("\"", GSDESIGN_VERSION, "\"") else "null", paste(pkg, collapse = ",\n")))
cat(sprintf("\"sim\":[\n%s\n],\n", paste(sim, collapse = ",\n")))
cat(sprintf("\"condPower\":[\n%s\n]\n}\n", paste(cpw, collapse = ",\n")))
