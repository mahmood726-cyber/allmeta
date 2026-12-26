## Third, independent ELIR for the mapriors run: MPFR (256 bit) adaptive Gauss-Legendre (30 vs 61 nodes, bisection).
## Shares no code with the page (mapriors/index.html) or RBesT. Input: the stored RBesT mixtures in ../gmap_ref.json and the page/RBesT ELIR in ../compare_results.json.
## beta : ELIR = int_0^1 f(p) * (-d2 log f/dp2) * p(1-p) dp, evaluated on v = logit p (dp = p q dv), tails |v| > 50 on a log-spaced grid v = +/-(50 + e^w).
## normal: ELIR = sigma^2 * int f(x) * (-d2 log f/dx2) dx  (sigma = the priors$sigma stored for the config; RBesT's sigma(mix)).
## Also reports the beta integral restricted to |v| <= 745 (RBesT's reach: p or 1-p representable as doubles) to flag the constrain_gt1 floor case.
suppressMessages({ library(Rmpfr); library(jsonlite) })
PREC <- 256
args <- commandArgs(TRUE); only <- if (length(args)) as.integer(strsplit(args[1], ",")[[1]]) else NULL
out_json <- if (length(args) > 1) args[2] else "elir_third.json"
M <- function(x) mpfr(x, PREC)
## Gauss-Legendre nodes via Newton on P_n (double seeds, MPFR polish)
gl_nodes <- function(n) {
  k <- 1:n; x <- cos(pi * (k - 0.25) / (n + 0.5)); X <- M(x); W <- M(numeric(n))
  for (i in 1:n) {
    xi <- X[i]
    for (it in 1:12) { p0 <- M(1); p1 <- xi; for (j in 2:n) { p2 <- ((2*j - 1) * xi * p1 - (j - 1) * p0) / j; p0 <- p1; p1 <- p2 }
      dp <- n * (xi * p1 - p0) / (xi^2 - 1); xi <- xi - p1 / dp }
    p0 <- M(1); p1 <- xi; for (j in 2:n) { p2 <- ((2*j - 1) * xi * p1 - (j - 1) * p0) / j; p0 <- p1; p1 <- p2 }
    dp <- n * (xi * p1 - p0) / (xi^2 - 1); X[i] <- xi; W[i] <- 2 / ((1 - xi^2) * dp^2) }
  list(x = X, w = W) }
G30 <- gl_nodes(30); G61 <- gl_nodes(61)
gl <- function(f, a, b, G) { h <- (b - a) / 2; mid <- (a + b) / 2; sum(G$w * f(mid + h * G$x)) * h }
mx1 <- function(x) { a <- abs(x); if (a > 1) a else M(1) }
adapt <- function(f, a, b, tol = M("1e-14"), depth = 0, tot = NULL) {
  i30 <- gl(f, a, b, G30); i61 <- gl(f, a, b, G61)
  if (abs(i61 - i30) <= tol * mx1(i61) || depth >= 12) return(list(v = i61, err = abs(i61 - i30), bad = depth >= 12 && abs(i61 - i30) > tol * mx1(i61)))
  m <- (a + b) / 2; l <- adapt(f, a, m, tol, depth + 1); r <- adapt(f, m, b, tol, depth + 1)
  list(v = l$v + r$v, err = l$err + r$err, bad = l$bad || r$bad) }
## beta integrand on v (vectorised over mpfr vector v). comps: a, b, w ; returns f*I*p q * p q  (density in v of the ELIR integrand)
beta_integrand <- function(w, a, b) {
  lB <- lapply(seq_along(w), function(k) lbeta(M(a[k]), M(b[k]))); K <- seq_along(w); d1 <- M(a) - 1; d2 <- M(b) - 1
  function(v) {
    lp <- -log1pexp(-v); lq <- -log1pexp(v)            # log p, log q (exact; no p^d underflow issue because scaling below is in logs)
    p <- exp(lp); q <- exp(lq)
    lf <- lapply(K, function(k) log(M(w[k])) + d1[k] * lp + d2[k] * lq - lB[[k]])
    m <- lf[[1]]; for (k in K[-1]) m <- pmax(m, lf[[k]])
    f0 <- 0; fA <- 0; fB <- 0
    for (k in K) { fk <- exp(lf[[k]] - m); A <- d1[k] * q - d2[k] * p
      f0 <- f0 + fk; fA <- fA + fk * A; fB <- fB + fk * (A^2 - d1[k] * q^2 - d2[k] * p^2) }
    ## f*I*p^2 q^2 = e^m ( (sum fk A)^2 / sum fk - sum fk (A^2 - d1 q^2 - d2 p^2) )   [p q s = A, p^2 q^2 (s^2 + s') = A^2 - d1 q^2 - d2 p^2]
    exp(m) * (fA^2 / f0 - fB) } }
integ_beta <- function(w, a, b, vmax = 745) {
  f <- beta_integrand(w, a, b); bad <- FALSE; err <- M(0)
  acc <- function(a_, b_) { r <- adapt(f, M(a_), M(b_)); bad <<- bad || r$bad; err <<- err + r$err; r$v }
  core <- acc(-50, 50)
  tails <- function(sgn, wlo, whi) { ## v = sgn*(50 + e^w) ; dv = e^w dw
    g <- function(ww) { vv <- sgn * (50 + exp(ww)); f(vv) * exp(ww) }
    s <- M(0); ws <- unique(c(seq(wlo, floor(whi)), whi)); for (i in seq_len(length(ws) - 1)) { r <- adapt(g, M(ws[i]), M(ws[i + 1])); bad <<- bad || r$bad; err <<- err + r$err; s <- s + r$v }; s }
  ## w from log(1e-6) (v ~ +/-50) to log(1e13) (decay e^{-1e-8 * 1e13} = e^{-1e5})
  wlo <- -14; whi <- 31
  tl <- tails(-1, wlo, whi); tr <- tails(1, wlo, whi)
  ## restricted to |v| <= vmax : cut the tails at e^w = vmax - 50
  wc <- log(vmax - 50); tl745 <- tails(-1, wlo, wc); tr745 <- tails(1, wlo, wc)
  ## tails() integrates on integer grid; handle non-integer upper cut separately
  list(total = core + tl + tr, restricted = core + tl745 + tr745, err = err, bad = bad) }
integ_normal <- function(w, m, s, sigma) {
  w <- M(w); m <- M(m); s <- M(s)
  f <- function(x) { f0 <- 0; f1 <- 0; f2 <- 0
    for (k in seq_along(w)) { z <- (x - m[k]) / s[k]; fk <- w[k] * exp(-z^2 / 2) / (s[k] * sqrt(2 * Const("pi", PREC)))
      f0 <- f0 + fk; f1 <- f1 - fk * z / s[k]; f2 <- f2 + fk * (z^2 - 1) / s[k]^2 }
    -(f2) + f1^2 / f0 }   # f * (-(log f)'') = f1^2/f0 - f2
  lo <- min(m - 40 * s); hi <- max(m + 40 * s); bad <- FALSE; err <- M(0); tot <- M(0)
  pts <- seq(as.numeric(lo), as.numeric(hi), length.out = 41)
  for (i in 1:40) { r <- adapt(f, M(pts[i]), M(pts[i + 1])); bad <- bad || r$bad; err <- err + r$err; tot <- tot + r$v }
  list(total = tot * M(sigma)^2, restricted = NA, err = err, bad = bad) }
j <- read_json("../gmap_ref.json", simplifyVector = FALSE)
j$results <- unname(j$results)
cmp <- read_json("../compare_results.json", simplifyVector = FALSE)
pg <- list(); for (r in cmp$rows) for (c in r$checks) if (c$name %in% c("map.ess.elir", "robust.ess.elir")) pg[[paste(r$id, c$name)]] <- c
res <- list(); idx <- if (is.null(only)) seq_along(j$results) else only
for (i in idx) { cf <- j$results[[i]]; for (which in c("map", "robust0.2")) {
  mx <- cf$mixture[[which]]; if (is.null(mx)) next
  mx$w <- unlist(mx$w); mx$p1 <- unlist(mx$p1); mx$p2 <- unlist(mx$p2)
  nm <- if (which == "map") "map.ess.elir" else "robust.ess.elir"; chk <- pg[[paste(cf$id, nm)]]
  t0 <- Sys.time()
  r <- if (cf$family == "binary") integ_beta(mx$w, mx$p1, mx$p2) else integ_normal(mx$w, mx$p1, mx$p2, cf$priors$sigma)
  res[[length(res) + 1]] <- list(index = cf$index, id = cf$id, family = cf$family, mixture = which, k = length(mx$w),
    page = chk$page, rbest = chk$R, third = format(r$total, digits = 20), third_num = as.numeric(r$total),
    restricted745 = if (is.na(r$restricted)) NA else as.numeric(r$restricted), integ_err = as.numeric(r$err), integ_unconverged = r$bad,
    min_ab = if (cf$family == "binary") min(c(mx$p1, mx$p2)) else NA, secs = as.numeric(difftime(Sys.time(), t0, units = "secs")))
  cat(sprintf("[%d] %s %s third=%.10g page=%.10g rbest=%.10g err=%.1e %s (%.0fs)\n", cf$index, cf$id, which, as.numeric(r$total), chk$page, chk$rbest, as.numeric(r$err), if (r$bad) "UNCONVERGED" else "", as.numeric(difftime(Sys.time(), t0, units = "secs")))) } }
write_json(list(versions = list(R = R.version.string, Rmpfr = as.character(packageVersion("Rmpfr")), gmp = as.character(packageVersion("gmp")), precisionBits = PREC), rows = res), out_json, digits = NA, auto_unbox = TRUE, na = "null")
