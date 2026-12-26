## mapriors-r-validation.R -- R reference for the mapriors page's RBesT-model engine (MAPEngine in mapriors/index.html).
##
## Part A  mixture priors against RBesT 1.12-2, its pure-R mixture code loaded from the CRAN source (no Stan needed):
##         summary(), pmix(), dmix(), qmix(), robustify(), postmix(), ess(method = moment | morita | elir) for
##         10 beta and 10 normal mixtures. Next to RBesT's numbers the script prints exact ones: quantiles by
##         uniroot to 1e-15, the Morita ESS at a mode located to 1e-13, the ELIR integral to 1e-12. RBesT's own
##         defaults are looser (qmix and the mode to eps^0.25, the ELIR by integrate()), and its ELIR integration
##         is wrong for a beta component with a parameter between 1 and 2 (Beta(1.2, 40): 48.57, exact 41.2).
## Part B  the MAP model itself. RBesT::gMAP fits it by Stan MCMC, which cannot run here and has Monte Carlo error,
##         so the reference is an INDEPENDENT DETERMINISTIC R QUADRATURE of the same model (intercept only):
##           theta_i ~ N(beta, tau^2), beta ~ N(bm, bs^2), tau ~ HalfNormal(scale)
##           normal: y_i ~ N(theta_i, se_i^2);  binomial: r_i ~ Bin(n_i, expit(theta_i))
##         giving the MAP prior (predictive distribution of a new theta, on the response scale): mean, SD and
##         2.5 / 50 / 97.5 % quantiles, and the posterior of beta and tau. 11 normal and 5 binomial datasets.
##         For 4 normal datasets bayesmeta 3.5 (a package that integrates the same normal model) is printed too.
## Part C  the mixture fit: RBesT's EM (mixfit(), the engine of automixfit(), AIC with k = 6) run on the page's own
##         1,000 stratified predictive draws (mapriors-r-validation-draws.R, written by
##         mapriors-r-validation-draws.mjs), for Nc = 1..4: log-likelihood, AIC and components.
##
## Run: Rscript mapriors-r-validation.R > mapriors-r-validation.json
##   RBEST_SRC      folder R/ of the RBesT CRAN source (github.com/cran/RBesT), default /host/cran/rbest/R
##   BAYESMETA_SRC  bayesmeta's R/bayesmeta.R if the package is not installed
##   MAPRIORS_DRAWS the draws file of part C (default: mapriors-r-validation-draws.R in the working directory)
##   MAPRIORS_PART  any of "A", "B", "C" (default "ABC"). In webR the parts take about 15, 12 and 2 minutes, so
##                  the archived JSON was produced part by part and merged; a full run prints the same object.
PART <- if (exists("PART")) PART else Sys.getenv("MAPRIORS_PART", "ABC")
num <- function(x) paste(ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null"), collapse = ",")
secA <- secB <- secBM <- secC <- NULL
if (grepl("[AC]", PART)) {
## ---- RBesT 1.12-2 from source: checkmate / assertthat / matrixStats calls are replaced by base-R stand-ins ----
RBEST_SRC <- Sys.getenv("RBEST_SRC", "/host/cran/rbest/R")
assert_that <- function(..., msg = NULL) { ok <- all(vapply(list(...), function(x) isTRUE(all(x)), TRUE)); if (!ok) stop(if (is.null(msg)) "assertion failed" else msg); invisible(TRUE) }
assert_number <- assert_int <- assert_integerish <- assert_matrix <- assert_vector <- assert_set_equal <- assert_numeric <- assert_logical <- assert_flag <- assert_count <- assert_choice <- assert_class <- assert_function <- assert_list <- assert_string <- assert_character <- assert_true <- assert_names <- assert_subset <- assert_scalar <- assert_data_frame <- assert_array <- assert_factor <- assert_tibble <- function(...) invisible(TRUE)
is.scalar <- function(x) length(x) == 1
assert_multi_class <- assert_namespace <- function(...) invisible(TRUE)
check_choice <- function(...) TRUE
test_multi_class <- function(x, classes, ...) inherits(x, classes)
test_numeric <- function(x, ...) is.numeric(x)
matrixStats_logSumExp <- function(lx, ...) { m <- max(lx); if (!is.finite(m)) return(m); m + log(sum(exp(lx - m))) }
matrixStats_colLogSumExps <- function(lx, ...) apply(as.matrix(lx), 2, matrixStats_logSumExp)
matrixStats_rowLogSumExps <- function(lx, ...) apply(as.matrix(lx), 1, matrixStats_logSumExp)
matrixStats_colSums <- function(x, ...) colSums(x)
matrixStats_colSums2 <- function(x, ...) colSums(x)
matrixStats_rowSums2 <- function(x, ...) rowSums(x)
rbest_source <- function(f) { tx <- readLines(file.path(RBEST_SRC, f)); tx <- gsub("matrixStats::", "matrixStats_", tx, fixed = TRUE); tx <- gsub("(assertthat|checkmate|RBesT)::", "", tx)
  eval(parse(text = tx), envir = globalenv()) }
for (f in c("Curry.R", "mixdist3.R", "support.R", "mixjson.R", "knn.R", "lodds.R", "log_inv_logit.R", "dlink.R", "mix.R", "mixbeta.R", "mixnorm.R", "mixgamma.R", "mixcombine.R", "robustify.R", "likelihood.R", "sigma_from_family.R", "postmix.R", "dBetaBinomial.R", "preddist.R", "integrate_logit_log.R", "mixmode.R", "mixess.R", "uniroot_int.R")) {
  r <- try(rbest_source(f), silent = TRUE); if (inherits(r, "try-error")) cat("LOADFAIL", f, conditionMessage(attr(r, "condition")), "\n") }
logSumExp <- matrixStats_logSumExp; colLogSumExps <- matrixStats_colLogSumExps; rowLogSumExps <- matrixStats_rowLogSumExps
colSums2 <- matrixStats_colSums2; rowSums2 <- matrixStats_rowSums2
matrixStats_rowRanks <- function(x, ties.method = "average", ...) matrix(apply(x, 1, rank, ties.method = ties.method), nrow = nrow(x), byrow = TRUE)
}
if (grepl("A", PART)) {
P <- c(0.001, 0.025, 0.1, 0.5, 0.9, 0.975, 0.999)
beta_mix <- list(
  list(c(1, 10, 30)), list(c(.7, 10, 30), c(.3, 3, 3)), list(c(.5, 2, 8), c(.3, 20, 60), c(.2, 1, 1)),
  list(c(.6, 1.5, 12), c(.25, 4, 40), c(.1, 30, 200), c(.05, 1, 1)), list(c(.9, 80, 20), c(.1, 1, 1)),
  list(c(.45, 5, 5), c(.55, 50, 50)), list(c(.8, 1.2, 40), c(.2, 3, 60)), list(c(1, 1, 1)), list(c(.3, 200, 800), c(.7, 2, 6)),
  list(c(.25, 3, 97), c(.25, 9, 91), c(.25, 20, 80), c(.25, 45, 55)))
norm_mix <- list(
  list(s = 1, c(1, 0, 1)), list(s = 2, c(.8, 0, 1), c(.2, 1, 3)), list(s = 1, c(.5, -1, .2), c(.3, 0.5, .5), c(.2, 0, 2)),
  list(s = 10, c(.7, 50, 3), c(.2, 55, 8), c(.1, 50, 10)), list(s = .5, c(.9, 1.2, .1), c(.1, 1.2, .5)),
  list(s = 88, c(.6, -50, 12), c(.3, -40, 30), c(.05, -60, 6), c(.05, -50, 88)), list(s = 1, c(.4, -2, .3), c(.6, 2, .3)),
  list(s = 0.01, c(.75, 0.012, .002), c(.25, 0.012, .01)), list(s = 1000, c(1, 12000, 400)), list(s = 3, c(.55, 0, .5), c(.45, .3, 1.5)))
## ---- exact ESS references (independent of RBesT's numerical settings) ----------------------------------------
## RBesT finds the mode with optimise(tol = eps^0.25) and integrates the ELIR with integrate()'s default tolerance.
## mode_exact: the same search to tol 1e-13. morita_exact: RBesT's Morita formula evaluated at that mode.
## elir_exact: the defining integral E[ i(p) / i_F(p) ] integrated piecewise on the logit scale (beta) or the
## identity scale (normal) to relative tolerance 1e-12.
mode_exact <- function(m) { ex <- sapply(seq_len(ncol(m)), function(j) { mc <- m[[j]]; mc[1, ] <- 1
  optimise(function(x) dmix(m, x, log = TRUE), qmix(mc, c(0.005, 0.995)), maximum = TRUE, tol = 1e-13)$maximum }); ex[which.max(dmix(m, ex))] }
morita_exact <- function(m, fam, s) { x <- mode_exact(m)
  if (fam == "beta") { pd0 <- dmix(preddist(m, n = 1), 0)
    (betaMixInfo(m, x) - betaInfo(x, x / 100, (1 - x) / 100)) / (binomialInfo(0, x, 1) * pd0 + binomialInfo(1, x, 1) * (1 - pd0))
  } else (normMixInfo(m, x) - 1 / (100 * max(m[3, ]^2))) * s^2 }
elir_exact <- function(m, fam, s) {
  if (fam == "beta") {
    if (any(m[2, ] < 1) || any(m[3, ] < 1)) return(NA)
    f <- function(x) { p <- plogis(x); sapply(seq_along(p), function(i) { pp <- p[i]; q <- plogis(-x[i]); l <- log(m[1, ]) + dbeta(pp, m[2, ], m[3, ], log = TRUE); mx <- max(l); w <- exp(l - mx); z <- sum(w)
      g <- (m[2, ] - 1) / pp - (m[3, ] - 1) / q; h <- -(m[2, ] - 1) / pp^2 - (m[3, ] - 1) / q^2; gm <- sum(w * g) / z; hm <- sum(w * (h + g^2)) / z
      v <- exp(mx) * z * (gm^2 - hm) * (pp * q)^2; if (is.finite(v)) v else 0 }) }
    br <- seq(-300, 300, by = 2)
  } else {
    f <- function(x) sapply(x, function(xx) { l <- log(m[1, ]) + dnorm(xx, m[2, ], m[3, ], log = TRUE); mx <- max(l); w <- exp(l - mx); z <- sum(w)
      g <- -(xx - m[2, ]) / m[3, ]^2; h <- -1 / m[3, ]^2; gm <- sum(w * g) / z; hm <- sum(w * (h + g^2)) / z; v <- exp(mx) * z * (gm^2 - hm) * s^2; if (is.finite(v)) v else 0 })
    br <- seq(min(m[2, ] - 14 * m[3, ]), max(m[2, ] + 14 * m[3, ]), length.out = 241) }
  tot <- 0; for (i in seq_len(length(br) - 1)) tot <- tot + integrate(f, br[i], br[i + 1], rel.tol = 1e-12, abs.tol = 0, subdivisions = 500L, stop.on.error = FALSE)$value
  tot }
exact_q <- function(m, p, lo, hi) vapply(p, function(pp) uniroot(function(x) pmix(m, x) - pp, c(lo, hi), tol = 1e-15, maxiter = 1000)$root, 0)
one <- function(m, fam, s, id) {
  if (fam == "beta") { lo <- 0; hi <- 1 } else { lo <- min(m[2, ] - 40 * m[3, ]); hi <- max(m[2, ] + 40 * m[3, ]) }
  q <- exact_q(m, P, lo, hi); sm <- summary(m)
  ess3 <- sapply(c("moment", "morita", "elir"), function(me) { r <- try(suppressWarnings(if (fam == "beta") ess(m, method = me) else ess(m, method = me, sigma = s)), silent = TRUE); if (inherits(r, "try-error")) NA else as.numeric(r) })
  rw <- c(0.2, 0.5)[1 + (id %% 2)]
  if (fam == "beta") { rm <- robustify(m, weight = rw, mean = 0.5); dat <- list(c(3, 20), c(0, 15), c(40, 40), c(17, 60)); pm <- lapply(dat, function(d) postmix(rm, r = d[1], n = d[2]))
    dtxt <- paste(sprintf('{"r":%d,"n":%d}', sapply(dat, `[`, 1), sapply(dat, `[`, 2)), collapse = ",")
  } else { rm <- robustify(m, weight = rw, mean = sm[["mean"]], sigma = s); dat <- list(c(sm[["mean"]] + s / 3, 9), c(sm[["mean"]] - 4 * s, 25), c(q[4], 1), c(q[7] + s, 100))
    pm <- lapply(dat, function(d) suppressMessages(postmix(rm, m = d[1], n = d[2], se = s / sqrt(d[2]))))
    dtxt <- paste(sprintf('{"m":%s,"n":%d}', sapply(dat, function(d) num(d[1])), sapply(dat, function(d) as.integer(d[2]))), collapse = ",") }
  mat <- function(x) paste0("[", paste(apply(unclass(x)[1:3, , drop = FALSE], 2, function(cc) paste0("[", num(cc), "]")), collapse = ","), "]")
  sprintf('{"id":"%s%d","family":"%s","sigma":%s,"comps":%s,"mean":%s,"sd":%s,"p":[%s],"q":[%s],"q_rbest":[%s],"cdf":[%s],"dens":[%s],"ess":{"moment":%s,"morita":%s,"elir":%s},"ess_exact":{"morita":%s,"elir":%s},"robust":{"weight":%s,"comps":%s},"data":[%s],"post":[%s]}',
    fam, id, fam, if (fam == "beta") "null" else num(s), mat(m), num(sm[["mean"]]), num(sm[["sd"]]), num(P), num(q), num(qmix(m, P)), num(pmix(m, q)), num(dmix(m, q)),
    num(ess3[1]), num(ess3[2]), num(ess3[3]), num(morita_exact(m, fam, s)), num(elir_exact(m, fam, s)), num(rw), mat(rm), dtxt, paste(sapply(pm, mat), collapse = ","))
}
out <- character(0)
for (i in seq_along(beta_mix)) out <- c(out, one(do.call(mixbeta, beta_mix[[i]]), "beta", NA, i))
for (i in seq_along(norm_mix)) { s <- norm_mix[[i]]$s; m <- do.call(mixnorm, c(norm_mix[[i]][-1], list(sigma = s))); out <- c(out, one(m, "normal", s, i)) }
secA <- paste0("[", paste(out, collapse = ",\n"), "]")
}
if (grepl("B", PART)) {
## ---- Part B: the gMAP hierarchical model by independent deterministic quadrature -----------------------------
## Model (RBesT gMAP, intercept only): theta_i ~ N(beta, tau^2), beta ~ N(bm, bs^2), tau ~ HalfNormal(scale);
## normal: y_i ~ N(theta_i, se_i^2); binomial: r_i ~ Bin(n_i, expit(theta_i)). MAP prior = predictive of theta_new.
gl_nodes <- function(n) { i <- seq_len(n - 1); b <- i / sqrt(4 * i^2 - 1); J <- matrix(0, n, n); J[cbind(i, i + 1)] <- b; J[cbind(i + 1, i)] <- b
  e <- eigen(J, symmetric = TRUE); list(x = rev(e$values), w = rev(2 * e$vectors[1, ]^2)) }
GL <- gl_nodes(96)
pieces <- function(br) { x <- w <- numeric(0); for (i in seq_len(length(br) - 1)) { a <- br[i]; b <- br[i + 1]; x <- c(x, (a + b) / 2 + (b - a) / 2 * GL$x); w <- c(w, (b - a) / 2 * GL$w) }; list(x = x, w = w) }
gmap_normal <- function(y, se, scale, bm, bs) {
  ## tau nodes: fine near 0 and out to 60 x the prior scale (the half-normal density there is exp(-1800))
  tn <- pieces(scale * c(0, 0.02, 0.1, 0.3, 0.6, 1, 1.5, 2, 3, 4, 6, 9, 12, 20, 40, 60)); t <- tn$x
  lw <- log(tn$w) - 0.5 * (t / scale)^2; b <- bv <- numeric(length(t))
  for (j in seq_along(t)) { v <- se^2 + t[j]^2; prec <- 1 / bs^2 + sum(1 / v); h <- bm / bs^2 + sum(y / v)
    bv[j] <- 1 / prec; b[j] <- h / prec
    lw[j] <- lw[j] - 0.5 * (sum(log(v)) + log(prec) + sum((y - b[j])^2 / v) + (b[j] - bm)^2 / bs^2) }
  w <- exp(lw - max(lw)); w <- w / sum(w); s <- sqrt(t^2 + bv)
  mean <- sum(w * b); sd <- sqrt(sum(w * (b^2 + s^2)) - mean^2)
  cdf <- function(x) sum(w * pnorm((x - b) / s))
  q <- vapply(c(.025, .5, .975), function(p) uniroot(function(x) cdf(x) - p, mean + c(-1, 1) * 60 * max(s[w > 1e-300]), tol = 1e-15, maxiter = 1000)$root, 0)
  ct <- cumsum(w[order(t)]); ts <- sort(t)
  ## tau median: root of the posterior CDF of tau, the CDF integrated with the same nodes restricted to [0, x]
  taucdf <- function(x) { tn2 <- pieces(seq(0, x, length.out = 41)); t2 <- tn2$x; l2 <- log(tn2$w) - 0.5 * (t2 / scale)^2
    for (j in seq_along(t2)) { v <- se^2 + t2[j]^2; prec <- 1 / bs^2 + sum(1 / v); h <- bm / bs^2 + sum(y / v); bb <- h / prec
      l2[j] <- l2[j] - 0.5 * (sum(log(v)) + log(prec) + sum((y - bb)^2 / v) + (bb - bm)^2 / bs^2) }
    sum(exp(l2 - max(lw))) / sum(exp(lw - max(lw))) }
  tmed <- uniroot(function(x) taucdf(x) - 0.5, c(1e-9 * scale, 60 * scale), tol = 1e-14)$root
  list(mean = mean, sd = sd, q = q, bmean = mean, bsd = sqrt(sum(w * (b^2 + bv)) - mean^2), tmean = sum(w * t), tmed = tmed)
}
gmap_binomial <- function(r, n, scale, bm, bs) {
  k <- length(r); z <- seq(-14, 14, length.out = 561); hz <- z[2] - z[1]
  ## log of the integral over theta of Bin(r | n, expit(theta)) N(theta | beta, tau^2), for a vector of beta:
  ## the integrand is log-concave in theta; its mode is found by bisection of the score, then a trapezoid rule on
  ## 561 points over +-14 curvature SDs about the mode (spectrally accurate for a smooth integrand with dead tails).
  lmarg <- function(ri, ni, beta, tau) {
    lo <- beta - (ni - ri) * tau^2 - 1e-12; hi <- beta + ri * tau^2 + 1e-12
    for (it in 1:70) { m <- (lo + hi) / 2; g <- ri - ni * plogis(m) - (m - beta) / tau^2; up <- g > 0; lo[up] <- m[up]; hi[!up] <- m[!up] }
    m <- (lo + hi) / 2; p <- plogis(m); s <- 1 / sqrt(ni * p * (1 - p) + 1 / tau^2)
    f <- function(th, be) ri * th - ni * (pmax(0, th) + log1p(exp(-abs(th)))) - 0.5 * ((th - be) / tau)^2
    fm <- f(m, beta); TH <- outer(s, z) + m
    FV <- f(TH, matrix(beta, length(beta), length(z))) - fm
    log(rowSums(exp(FV)) * hz * s) + fm - log(tau) - 0.5 * log(2 * pi) }
  g <- function(b, tau) { v <- -0.5 * ((b - bm) / bs)^2; for (i in seq_len(k)) v <- v + lmarg(r[i], n[i], b, tau); v }
  GL <<- gl_nodes(48); tn <- pieces(scale * c(0, 0.05, 0.2, 0.5, 1, 1.5, 2.5, 4, 6, 9, 14)); t <- tn$x; GB <- gl_nodes(64)
  FINE <- 6001; cdfs <- vector("list", length(t))
  coarse <- seq(bm - 14 * bs, bm + 14 * bs, length.out = 281); rows <- vector("list", length(t))
  for (j in seq_along(t)) { tau <- t[j]; gc <- g(coarse, tau); ok <- which(gc > max(gc) - 45)
    lo <- coarse[max(1, min(ok) - 1)]; hi <- coarse[min(length(coarse), max(ok) + 1)]
    bb <- (lo + hi) / 2 + (hi - lo) / 2 * GB$x
    gb <- g(bb, tau)
    rows[[j]] <- cbind(tau, bb, log(tn$w[j]) - 0.5 * (tau / scale)^2 + log((hi - lo) / 2 * GB$w) + gb)
    ## conditional CDF of beta given tau on a fine grid: spline through the log density at the Gauss-Legendre nodes,
    ## cumulative trapezoid. Used for the predictive CDF, where a sum of kernels over beta nodes would be a staircase
    ## for small tau.
    xf <- seq(lo, hi, length.out = FINE); df <- exp(spline(bb, gb - max(gb), xout = xf, method = "fmm")$y); df[xf < min(bb) | xf > max(bb)] <- 0
    cf <- c(0, cumsum((df[-1] + df[-FINE]) / 2)); cdfs[[j]] <- list(lo = lo, hi = hi, cf = cf / cf[FINE], lw = log(tn$w[j]) - 0.5 * (tau / scale)^2 + log(sum((hi - lo) / 2 * GB$w * exp(gb - max(gb)))) + max(gb)) }
  M <- do.call(rbind, rows); w <- exp(M[, 3] - max(M[, 3])); keep <- w > 1e-25 * max(w); w <- w[keep] / sum(w[keep]); tt <- M[keep, 1]; be <- M[keep, 2]
  ## predictive of p_new = expit(theta_new), theta_new ~ N(beta, tau^2)
  zz <- seq(-9, 9, length.out = 361); dz <- dnorm(zz) * (zz[2] - zz[1]); PP <- plogis(outer(tt, zz) + be)
  m1 <- sum(w * (PP %*% dz)); m2 <- sum(w * (PP^2 %*% dz))
  lwt <- vapply(cdfs, function(z) z$lw, 0); wt <- exp(lwt - max(lwt)); wt <- wt / sum(wt)
  zc <- seq(-9, 9, length.out = 721); dzc <- dnorm(zc) * (zc[2] - zc[1])
  cdf <- function(x) { lx <- qlogis(x); s <- 0
    for (j in seq_along(t)) { if (wt[j] < 1e-22) next; cj <- cdfs[[j]]; u <- (lx - t[j] * zc - cj$lo) / (cj$hi - cj$lo) * (FINE - 1) + 1
      i0 <- pmin(pmax(floor(u), 1), FINE - 1); fr <- pmin(pmax(u - i0, 0), 1); s <- s + wt[j] * sum(dzc * (cj$cf[i0] * (1 - fr) + cj$cf[i0 + 1] * fr)) }
    s }
  q <- vapply(c(.025, .5, .975), function(p) uniroot(function(x) cdf(x) - p, c(1e-12, 1 - 1e-12), tol = 1e-15, maxiter = 1000)$root, 0)
  bmean <- sum(w * be)
  list(mean = m1, sd = sqrt(m2 - m1^2), q = q, bmean = bmean, bsd = sqrt(sum(w * be^2) - bmean^2), tmean = sum(w * tt), tmed = NA)
}
ncase <- list(
  list(id = "n-single", y = 0, se = 1, scale = .5, bm = 0, bs = 10),
  list(id = "n-three", y = c(1, 1.4, .2), se = c(.5, .3, .4), scale = .5, bm = 0, bs = 10),
  list(id = "n-homog", y = c(.2, .21, .19, .2, .22, .18), se = c(.1, .12, .15, .09, .2, .08), scale = .25, bm = 0, bs = 5),
  list(id = "n-hetero", y = c(-.8, .9, .1, 1.6, -.3, .7, 1.1), se = c(.15, .2, .1, .25, .18, .12, .3), scale = 1, bm = 0, bs = 10),
  list(id = "n-crohn", y = c(-51, -49, -36, -47, -76, -38), se = 88 / sqrt(c(107, 44, 51, 39, 139, 20)), scale = 44, bm = -50, bs = 88),
  list(id = "n-large-units", y = c(120, 95, 160, 140, 80, 110), se = c(20, 25, 30, 15, 35, 22), scale = 30, bm = 100, bs = 600),
  list(id = "n-small-units", y = c(.012, .004, .02, .009, .015), se = c(.004, .005, .006, .003, .007), scale = .005, bm = 0, bs = .1),
  list(id = "n-informative-beta", y = c(2.1, 1.7, 2.6, 2.2), se = c(.4, .5, .6, .3), scale = .5, bm = 0, bs = .5),
  list(id = "n-k12", y = c(.31, .02, .44, .18, -.12, .27, .36, .09, .51, .22, .15, -.05), se = c(.11, .14, .2, .09, .16, .12, .18, .1, .22, .13, .15, .17), scale = .5, bm = 0, bs = 10),
  list(id = "n-two-precise", y = c(1, 1.02), se = c(.01, .01), scale = 1, bm = 0, bs = 100),
  list(id = "n-conflict", y = c(0, 6), se = c(.1, .1), scale = .5, bm = 0, bs = 10))
bcase <- list(
  list(id = "b-as", r = c(0, 1, 3, 0, 0, 0, 1, 0), n = c(43, 12, 20, 16, 6, 17, 16, 14), scale = 1, bm = 0, bs = 2),
  list(id = "b-single", r = 5, n = 100, scale = 1, bm = 0, bs = 2),
  list(id = "b-zero", r = 0, n = 50, scale = 1, bm = 0, bs = 2),
  list(id = "b-three", r = c(12, 30, 9), n = c(60, 110, 35), scale = .5, bm = 0, bs = 2),
  list(id = "b-colitis", r = c(6, 9, 5, 6), n = c(87, 78, 111, 121), scale = 1, bm = 0, bs = 2))
outB <- vapply(ncase, function(cs) { g <- gmap_normal(cs$y, cs$se, cs$scale, cs$bm, cs$bs)
  sprintf('{"id":"%s","family":"normal","y":[%s],"se":[%s],"tauScale":%s,"betaMean":%s,"betaSD":%s,"pred":{"mean":%s,"sd":%s,"q":[%s]},"beta":{"mean":%s,"sd":%s},"tau":{"mean":%s,"median":%s}}',
    cs$id, num(cs$y), num(cs$se), num(cs$scale), num(cs$bm), num(cs$bs), num(g$mean), num(g$sd), num(g$q), num(g$bmean), num(g$bsd), num(g$tmean), num(g$tmed)) }, "")
for (cs in bcase) { g <- gmap_binomial(cs$r, cs$n, cs$scale, cs$bm, cs$bs)
  outB <- c(outB, sprintf('{"id":"%s","family":"binomial","r":[%s],"n":[%s],"tauScale":%s,"betaMean":%s,"betaSD":%s,"pred":{"mean":%s,"sd":%s,"q":[%s]},"beta":{"mean":%s,"sd":%s},"tau":{"mean":%s,"median":null}}',
    cs$id, num(cs$r), num(cs$n), num(cs$scale), num(cs$bm), num(cs$bs), num(g$mean), num(g$sd), num(g$q), num(g$bmean), num(g$bsd), num(g$tmean))) }
secB <- paste0("[", paste(outB, collapse = ",\n"), "]")
suppressMessages({ library(metafor); library(mvtnorm); library(numDeriv) })
if (!suppressWarnings(requireNamespace("bayesmeta", quietly = TRUE))) source(Sys.getenv("BAYESMETA_SRC", "/host/cran/bayesmeta/R/bayesmeta.R")) else library(bayesmeta)
outBM <- character(0)
cs <- list(list(id = "n-three", y = c(1, 1.4, .2), se = c(.5, .3, .4), scale = .5, bm = 0, bs = 10),
  list(id = "n-crohn", y = c(-51, -49, -36, -47, -76, -38), se = 88 / sqrt(c(107, 44, 51, 39, 139, 20)), scale = 44, bm = -50, bs = 88),
  list(id = "n-informative-beta", y = c(2.1, 1.7, 2.6, 2.2), se = c(.4, .5, .6, .3), scale = .5, bm = 0, bs = .5),
  list(id = "n-hetero", y = c(-.8, .9, .1, 1.6, -.3, .7, 1.1), se = c(.15, .2, .1, .25, .18, .12, .3), scale = 1, bm = 0, bs = 10))
for (c1 in cs) { sc <- c1$scale; bm <- bayesmeta(y = c1$y, sigma = c1$se, mu.prior.mean = c1$bm, mu.prior.sd = c1$bs, tau.prior = function(t) dhalfnormal(t, scale = sc)); S <- bm$summary
  outBM <- c(outBM, sprintf('"%s":{"pred":{"mean":%s,"sd":%s,"q":[%s]},"beta":{"mean":%s,"sd":%s},"tau":{"mean":%s,"median":%s}}', c1$id, num(S["mean","theta"]), num(S["sd","theta"]), num(bm$qposterior(mu.p = c(.025,.5,.975), predict = TRUE)), num(S["mean","mu"]), num(S["sd","mu"]), num(S["mean","tau"]), num(S["median","tau"]))) }
secBM <- paste0("{", paste(outBM, collapse = ",\n"), "}")
}
if (grepl("C", PART)) {
suppressMessages(library(mvtnorm)); dmvt <- mvtnorm::dmvt
for (f in c("colVars.R", "nsamples.R", "EM_logLik.R", "EM_plot.R", "EM_bmm_ab.R", "EM_mnmm.R", "EM_msmm.R", "EM_gmm.R", "mixfit.R", "automixfit.R", "mixmvnorm.R")) { r <- try(rbest_source(f), silent = TRUE); if (inherits(r, "try-error")) cat("LOADFAIL", f, conditionMessage(attr(r, "condition")), "\n") }
source(Sys.getenv("MAPRIORS_DRAWS", "mapriors-r-validation-draws.R"))   # run from this folder, or name the file
outC <- character(0)
for (id in c("c_crohn", "c_three", "c_bin")) { x <- get(id); ty <- if (id == "c_bin") "beta" else "norm"; fits <- character(0)
  for (K in 1:4) { r <- suppressMessages(if (ty == "beta") mixfit(x, type = ty, Nc = K, constrain_gt1 = TRUE) else mixfit(x, type = ty, Nc = K))
    fits <- c(fits, sprintf('{"K":%d,"logLik":%s,"aic":%s,"comps":[%s]}', K, num(as.numeric(logLik(r))), num(AIC(r, k = 6)), paste(apply(unclass(r)[1:3, , drop = FALSE], 2, function(cc) paste0("[", num(cc), "]")), collapse = ","))) }
  a <- suppressMessages(if (ty == "beta") automixfit(x, type = ty, constrain_gt1 = TRUE) else automixfit(x, type = ty))
  outC <- c(outC, sprintf('{"id":"%s","type":"%s","n":%d,"automixfit_K":%d,"fits":[%s]}', id, ty, length(x), ncol(a), paste(fits, collapse = ","))) }
secC <- paste0("[", paste(outC, collapse = ",\n"), "]")
}
sec <- c(if (!is.null(secA)) paste0('"mixtures":', secA), if (!is.null(secB)) paste0('"gmap":', secB), if (!is.null(secBM)) paste0('"gmap_bayesmeta":', secBM), if (!is.null(secC)) paste0('"mixfit":', secC))
cat(sprintf('{"reference":"R %s; RBesT 1.12-2 (CRAN source); bayesmeta 3.5; independent R quadrature of the gMAP model",\n%s}\n', paste(R.version$major, R.version$minor, sep = "."), paste(sec, collapse = ",\n")))
