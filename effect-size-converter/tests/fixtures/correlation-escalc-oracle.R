## Reference fixtures for effect-size-converter/correlation-escalc.js (B8), from metafor::escalc.
## Run (cloud): cd effect-size-converter/tests/fixtures && Rscript correlation-escalc-oracle.R
##   (here via webR: R 4.5, metafor 4.8-0, mvtnorm, numDeriv).  Writes correlation-escalc-oracle.json.
## gsl is not installed in webR, so for UCOR escalc's internal .Fcalc (which calls gsl::hyperg_2F1) is replaced by a
## base-R evaluation of the same function (Euler's integral by integrate()); everything else in escalc runs unchanged.
## correlation-escalc-gsl-check.R (for a PC with gsl) checks that replacement against gsl::hyperg_2F1.
## RTET: besides escalc's own (Nelder-Mead) answer, a tight reference is written: the exact saturated-model MLE
## (uniroot on mvtnorm::pmvnorm) and the inverse of numDeriv's Hessian of the same log-likelihood.
suppressPackageStartupMessages({ library(metafor); library(mvtnorm); library(numDeriv) })
cat("metafor", as.character(packageVersion("metafor")), "\n")

F_base <- function(a, b, g, x) {
  res <- rep(NA_real_, max(length(g), length(x))); g <- rep(g, length.out = length(res)); x <- rep(x, length.out = length(res))
  for (i in seq_along(res)) if (!is.na(g[i]) && !is.na(x[i]) && g[i] > a + b) {
    f <- function(t) t^(b - 1) * (1 - t)^(g[i] - b - 1) * (1 - x[i] * t)^(-a)
    I <- integrate(f, 0, 1, rel.tol = 1e-13, subdivisions = 2000L, stop.on.error = FALSE)$value
    res[i] <- exp(lgamma(g[i]) - lgamma(b) - lgamma(g[i] - b)) * I
  }
  res
}
F_series <- function(a, b, g, x) { term <- 1; s <- 1; k <- 0
  repeat { term <- term * (a + k) * (b + k) / ((g + k) * (k + 1)) * x; s <- s + term; k <- k + 1
    if (abs(term) < 1e-18 * s || k > 1e6) break }; s }
assignInNamespace(".Fcalc", F_base, "metafor")

num <- function(x) if (length(x) == 1 && !is.na(x) && is.finite(x)) sprintf("%.17g", x) else "null"
obj <- function(lst) paste0("{", paste(sprintf('"%s": %s', names(lst), unlist(lst)), collapse = ", "), "}")
str <- function(s) sprintf('"%s"', s)
out <- character(0)
run <- function(measure, inputs, vtype = NULL, add = NULL, to = NULL, source = NULL, extra = list()) {
  args <- c(list(measure = measure), inputs)
  if (!is.null(vtype)) args$vtype <- vtype
  if (!is.null(add)) args$add <- add
  if (!is.null(to)) args$to <- to
  r <- tryCatch(suppressWarnings(do.call(escalc, args)), error = function(e) e)
  err <- inherits(r, "error")
  yi <- if (err) NA else as.numeric(r$yi); vi <- if (err) NA else as.numeric(r$vi)
  rec <- list(measure = str(measure), inputs = obj(lapply(inputs, num)),
    vtype = if (is.null(vtype)) "null" else str(vtype), add = if (is.null(add)) "null" else num(add),
    to = if (is.null(to)) "null" else str(to), source = if (is.null(source)) "null" else str(source),
    error = if (err) "true" else "false", yi = num(yi), vi = num(vi))
  for (k in names(extra)) rec[[k]] <- extra[[k]]
  out <<- c(out, obj(rec))
}

## ---- 2x2 tables ----
tabs <- list(c(20,10,5,25), c(12,8,9,11), c(1,2,2,1), c(3,1,1,3), c(7,3,2,8), c(500,300,200,1000), c(95,5,5,95),
  c(50,1,1,50), c(2,98,1,99), c(1,1,1,40), c(0,5,3,7), c(5,0,3,7), c(4,6,0,10), c(4,6,9,0), c(0,0,5,5), c(10,0,0,10),
  c(0,10,10,0), c(3,0,0,0), c(1,1,1,1))
addopts <- list(list(), list(add = 0.5, to = "all"), list(add = 0.5, to = "only0"), list(add = 0, to = "none"), list(add = 1, to = "if0all"))
for (tb in tabs) for (ao in addopts) {
  inp <- list(ai = tb[1], bi = tb[2], ci = tb[3], di = tb[4])
  for (m in c("PHI", "ZPHI")) for (vt in c("ST", "LS", "CS")) run(m, inp, vtype = vt, add = ao$add, to = ao$to)
  for (m in c("YUQ", "YUY", "RTET", "ZTET")) run(m, inp, add = ao$add, to = ao$to)
}

## ---- RTET tight reference (exact MLE) on tables with all cells positive ----
negll <- function(par, cnt) {   # par = (atanh(rho), row cut, column cut)
  rr <- tanh(par[1]); R <- matrix(c(1, rr, rr, 1), 2); cr <- par[2]; cc <- par[3]
  pa <- pmvnorm(upper = c(cc, cr), corr = R)[1]
  p <- c(pa, pnorm(cr) - pa, pnorm(cc) - pa, 1 - pnorm(cc) - pnorm(cr) + pa)
  -sum(cnt * log(p))
}
tet_exact <- function(cnt) {
  n <- sum(cnt); cr <- qnorm((cnt[1] + cnt[2]) / n); cc <- qnorm((cnt[1] + cnt[3]) / n)
  f <- function(r) pmvnorm(upper = c(cc, cr), corr = matrix(c(1, r, r, 1), 2))[1] - cnt[1] / n
  rho <- uniroot(f, c(-0.9999999, 0.9999999), tol = 1e-15, maxiter = 2000)$root
  ## Hessian in z = atanh(rho) (keeps Richardson steps inside (-1, 1)); the gradient is zero at the MLE, so
  ## var(rho) = var(z) * (1 - rho^2)^2 exactly.
  H <- numDeriv::hessian(negll, c(atanh(rho), cr, cc), cnt = cnt)
  c(rho = rho, vi = solve(H)[1, 1] * (1 - rho^2)^2)
}
ttabs <- list(c(20,10,5,25), c(12,8,9,11), c(1,2,2,1), c(3,1,1,3), c(7,3,2,8), c(500,300,200,1000), c(95,5,5,95),
  c(50,1,1,50), c(2,98,1,99), c(1,1,1,40), c(10.5,0.5,0.5,10.5), c(0.5,5.5,3.5,7.5), c(30,70,60,40), c(1000,1,2,3))
for (tb in ttabs) {
  ex <- tet_exact(tb)
  out <- c(out, obj(list(measure = str("RTET_EXACT"), inputs = obj(list(ai = num(tb[1]), bi = num(tb[2]), ci = num(tb[3]), di = num(tb[4]))),
    yi = num(ex[["rho"]]), vi = num(ex[["vi"]]))))
}
## bivariate normal CDF spot values (mvtnorm), for the JS Genz routine
for (h in c(-2.5, -0.7, 0, 0.3, 1.9)) for (k in c(-1.2, 0.4, 2.2)) for (r in c(-0.97, -0.5, -0.1, 0.2, 0.8, 0.95, 0.999)) {
  p <- pmvnorm(upper = c(h, k), corr = matrix(c(1, r, r, 1), 2))[1]
  out <- c(out, obj(list(measure = str("BVN"), inputs = obj(list(h = num(h), k = num(k), r = num(r))), yi = num(p))))
}

## ---- two groups: RPB, ZPB, RBIS, ZBIS ----
gm <- list(c(10,8,3,4,20,25), c(5,5,1,1,10,10), c(0,3,1,2,2,2), c(100,50,5,5,3,40), c(1,2,0,0,5,5), c(2.5,1.1,1.3,0.9,1,4),
  c(-1,2,2,2,100,7), c(3.2,2.9,1.1,1.4,400,380), c(1,0,1,1,1,1))
for (g in gm) {
  inp <- list(m1i = g[1], m2i = g[2], sd1i = g[3], sd2i = g[4], n1i = g[5], n2i = g[6])
  for (m in c("RPB", "ZPB")) for (vt in c("LS", "ST", "CS")) run(m, inp, vtype = vt, source = "means")
  for (m in c("RBIS", "ZBIS")) run(m, inp, source = "means")
}
gt <- list(c(2.1,15,17), c(-0.5,30,8), c(15,4,4), c(0,10,12), c(3.3,1,9))
for (g in gt) {
  inp <- list(ti = g[1], n1i = g[2], n2i = g[3])
  for (m in c("RPB", "ZPB")) for (vt in c("LS", "CS")) run(m, inp, vtype = vt, source = "t")
  for (m in c("RBIS", "ZBIS")) run(m, inp, source = "t")
}
gd <- list(c(0.5,30,30), c(3,10,50), c(-1.2,6,5), c(0.05,500,20))
for (g in gd) {
  inp <- list(di = g[1], n1i = g[2], n2i = g[3])
  for (m in c("RPB", "ZPB")) for (vt in c("LS", "CS")) run(m, inp, vtype = vt, source = "d")
  for (m in c("RBIS", "ZBIS")) run(m, inp, source = "d")
}

## ---- UCOR ----
for (n in c(4, 5, 6, 7, 10, 30, 200, 5000)) for (r in c(0, 0.001, 0.05, 0.3, -0.6, 0.95, 0.999, 1, -1))
  for (vt in c("LS", "UB")) run("UCOR", list(ri = r, ni = n), vtype = vt, source = "r")
for (g in list(c(2.2, 25), c(-0.8, 6), c(40, 12))) for (vt in c("LS", "UB")) run("UCOR", list(ti = g[1], ni = g[2]), vtype = vt, source = "t")
## base-R 2F1 vs series where the series converges quickly (reported, not stored)
xs <- c(0, 0.1, 0.5, 0.75, 0.9); d <- 0
for (g in c(1.5, 2, 2.5, 4, 14, 99)) for (x in xs) d <- max(d, abs(F_base(.5, .5, g, x) / F_series(.5, .5, g, x) - 1), abs(F_base(1, 1, g + 1, x) / F_series(1, 1, g + 1, x) - 1))
cat("max relative |integrate - series| for 2F1:", d, "\n")

## ---- PCOR, ZPCOR, SPCOR, ZSPCOR ----
pc <- list(c(2.5,3,50), c(-1.2,1,10), c(0,2,20), c(30,2,8), c(1,5,7), c(1,6,7), c(1,0,10), c(-4.4,4,400))
for (p in pc) for (m in c("PCOR", "ZPCOR")) run(m, list(ti = p[1], mi = p[2], ni = p[3]), source = "t")
for (p in list(c(0.4,2,30), c(0.99,1,5), c(-0.2,3,6), c(1,1,9))) for (m in c("PCOR", "ZPCOR")) run(m, list(ri = p[1], mi = p[2], ni = p[3]), source = "r")
sp <- list(c(2.5,3,50,0.3), c(-1.2,1,10,0), c(4,2,12,0.9), c(10,1,5,0.5), c(0.7,2,8,1), c(1.5,2,30,-0.1), c(-2,5,60,0.55))
for (p in sp) for (m in c("SPCOR", "ZSPCOR")) run(m, list(ti = p[1], mi = p[2], ni = p[3], r2i = p[4]), source = "t")
for (p in list(c(0.2,2,40,0.4), c(-0.5,1,12,0.6), c(0.3,2,25,0.05))) for (m in c("SPCOR", "ZSPCOR")) run(m, list(ri = p[1], mi = p[2], ni = p[3], r2i = p[4]), source = "r")

writeLines(c("[", paste(out, collapse = ",\n"), "]"), "correlation-escalc-oracle.json")
cat("cases:", length(out), "\n")
