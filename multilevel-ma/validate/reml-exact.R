# Three-level REML: is the optimum exact?  Independent R check of shared/multilevel-reml.js.
#
# Run (R >= 4.3 with metafor and metadat; also runs in the repo's bundled webR):
#   Rscript multilevel-ma/validate/reml-exact.R > multilevel-ma/validate/reml-exact.json
#
# Model: metafor::rma.mv(y, v, random = ~ 1 | cluster/id, method = "REML", test = "z").
# For every dataset the script reports
#   metafor   -- rma.mv with its default optimiser settings and with rel.tol = 1e-10
#                (the setting of hub/shared/tests/r/multilevel-ma-parity.R);
#   exact     -- the maximum of an independently written restricted log-likelihood
#                (dense block matrices) with its exact matrix-form gradient, found by nlminb
#                with bounds sigma2 >= 0 from several starts and refined by Newton steps. The
#                reported gradient of -logLik is ~0 for a component away from 0 and
#                positive for a component at 0 (Karush-Kuhn-Tucker conditions).
# With one cluster the between-cluster variance is not identifiable under REML and is fixed at
# 0, as metafor does.
# The page engine is compared with `exact` in hub/shared/tests/unit/multilevel-reml-exact.test.mjs.
#
# Data: the REML cases of hub/shared/tests/fixtures/multilevel-ma-rpar/input.json embedded
# below, plus metadat datasets built in the script.
suppressMessages({library(metafor); library(metadat); library(numDeriv)})
cases <- list(
  list(id="few_two_unbalanced",
    cluster=c("A","A","B","B","B"),
    y=c(-0.8,-0.1,0.6,0.9,1.3),
    v=c(0.04,0.09,0.04,0.0625,0.16)),
  list(id="few_three_interior",
    cluster=c("A","A","B","B","C","C"),
    y=c(-1.2,-0.7,0.2,0.7,1.7,2.2),
    v=c(0.0625,0.0625,0.0625,0.0625,0.0625,0.0625)),
  list(id="boundary_both",
    cluster=c("A","A","B","B","C","C"),
    y=c(0.1,0.11,0.09,0.1,0.12,0.08),
    v=c(0.04,0.09,0.04,0.09,0.04,0.09)),
  list(id="boundary_between",
    cluster=c("A","A","B","B","C","C"),
    y=c(-1,1,-0.9,0.9,-1.1,1.1),
    v=c(0.0625,0.0625,0.0625,0.0625,0.0625,0.0625)),
  list(id="boundary_within",
    cluster=c("A","A","B","B","C","C"),
    y=c(-1.01,-0.99,-0.01,0.01,0.99,1.01),
    v=c(0.0625,0.0625,0.0625,0.0625,0.0625,0.0625)),
  list(id="single_cluster",
    cluster=c("A","A","A","A","A","A"),
    y=c(-0.7,-0.4,0.1,0.3,0.8,1.1),
    v=c(0.0625,0.09,0.04,0.16,0.0625,0.09)),
  list(id="cr2_null",
    cluster=c("A","A","B","B","C","C"),
    y=c(-0.6,-0.4,-0.1,0.1,0.4,0.6),
    v=c(0.0625,0.0625,0.0625,0.0625,0.0625,0.0625))
)
add <- function(id, cluster, y, v) { ok <- is.finite(y) & is.finite(v) & v > 0
  cases[[length(cases) + 1]] <<- list(id = id, cluster = as.character(cluster)[ok], y = as.numeric(y)[ok], v = as.numeric(v)[ok]) }
d <- dat.konstantopoulos2011; add("dat.konstantopoulos2011 district/school", d$district, d$yi, d$vi)
d <- dat.assink2016; add("dat.assink2016 study/esid", d$study, d$yi, d$vi)
d <- dat.bornmann2007; d <- escalc(measure = "OR", ai = waward, n1i = wtotal, ci = maward, n2i = mtotal, data = d); add("dat.bornmann2007 study/obs", d$study, d$yi, d$vi)
d <- dat.crede2010; d <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = d); add("dat.crede2010 studyid/sampleid", d$studyid, d$yi, d$vi)
d <- dat.ishak2007; add("dat.ishak2007 study (long)", rep(d$study, 4), c(d$y1i, d$y2i, d$y3i, d$y4i), c(d$v1i, d$v2i, d$v3i, d$v4i))
d <- dat.knapp2017; add("dat.knapp2017 study/task", d$study, d$yi, d$vi)
d <- dat.obrien2003; d <- escalc(measure = "PR", xi = cases, ni = total, data = d); add("dat.obrien2003 study/bmi", d$study, d$yi, d$vi)

# Restricted log-likelihood and its exact gradient in (sigma2 within, sigma2 between), in
# matrix form with one dense block per cluster:
#   d(-logLik)/d theta_j = 1/2 [ tr(P Z_j) - y' P Z_j P y ],  P = V^-1 - V^-1 1 (1' V^-1 1)^-1 1' V^-1,
# with Z_within = I and Z_between = the block matrix of ones.
reml <- function(par, y, v, cl, gradient = FALSE) {
  k <- length(y); logdet <- 0; info <- 0; sy <- 0; blocks <- split(seq_len(k), cl); inv <- list()
  for (b in seq_along(blocks)) { ix <- blocks[[b]]
    V <- diag(v[ix] + par[1], length(ix)) + par[2]; L <- chol(V); Vi <- chol2inv(L); inv[[b]] <- Vi
    logdet <- logdet + 2 * sum(log(diag(L))); info <- info + sum(Vi); sy <- sy + sum(Vi %*% y[ix]) }
  mu <- sy / info; q <- 0; g <- c(0, 0); t1 <- c(0, 0)
  for (b in seq_along(blocks)) { Vi <- inv[[b]]; r <- y[blocks[[b]]] - mu; Pr <- Vi %*% r; q <- q + sum(r * Pr)
    if (gradient) { w <- rowSums(Vi)
      g <- g + c(sum(diag(Vi)) - sum(Pr^2), sum(Vi) - sum(Pr)^2); t1 <- t1 + c(sum(w^2), sum(w)^2) } }
  structure(-0.5 * ((k - 1) * log(2 * pi) - log(k) + logdet + log(info) + q), mu = mu, info = info,
    gradNegLogLik = 0.5 * (g - t1 / info))
}
vecs <- function(x) paste0("[", paste(sprintf("%.15g", x), collapse = ","), "]")
num <- function(x) sprintf("%.15g", x)
strs <- function(x) paste0("[", paste0('"', x, '"', collapse = ","), "]")
out <- character(0)
for (cs in cases) {
  y <- cs$y; v <- cs$v; cl <- cs$cluster; k <- length(y); J <- length(unique(cl)); id <- seq_len(k)
  fit <- function(...) suppressWarnings(rma.mv(y, v, random = ~ 1 | cl/id, method = "REML", test = "z", ...))
  m0 <- fit(); m1 <- fit(control = list(rel.tol = 1e-10))
  free <- if (J == 1) 1 else 1:2
  nll <- function(p) { par <- c(0, 0); par[free] <- p; -as.numeric(reml(par, y, v, cl)) }
  gr <- function(p) { par <- c(0, 0); par[free] <- p; attr(reml(par, y, v, cl, TRUE), "gradNegLogLik")[free] }
  s <- max(var(y) - mean(v), 0.01)
  starts <- list(c(s/2, s/2), c(s, 0), c(0, s), c(s/10, s), c(m1$sigma2[2], m1$sigma2[1]))
  best <- NULL
  for (st in starts) { o <- nlminb(st[free], nll, gr, lower = 0, control = list(rel.tol = 1e-15, x.tol = 1e-15, abs.tol = 0, iter.max = 2000, eval.max = 4000))
    if (is.null(best) || o$objective < best$objective) best <- o }
  p <- best$par
  for (it in 1:50) {             # Newton refinement on the components away from 0
    g <- gr(p); act <- which(!(p <= 1e-10 * s & g >= 0)); p[-act] <- 0; if (!length(act)) break
    H <- jacobian(function(q) { pp <- p; pp[act] <- q; gr(pp)[act] }, p[act], method.args = list(r = 6))
    step <- tryCatch(solve(H, gr(p)[act]), error = function(e) NULL); if (is.null(step)) break
    pn <- p; pn[act] <- pmax(0, p[act] - step)
    if (nll(pn) <= nll(p) + 1e-13 * (1 + abs(nll(p)))) p <- pn else break
    if (max(abs(step)) < 1e-14 * (s + max(p))) break
  }
  par <- c(0, 0); par[free] <- p
  gfull <- attr(reml(par, y, v, cl, TRUE), "gradNegLogLik")
  at <- reml(par, y, v, cl); mu <- attr(at, "mu"); info <- attr(at, "info")
  one <- function(m) sprintf('{"mu":%s,"se":%s,"sigma2Between":%s,"sigma2Within":%s,"logLik":%s}',
    num(as.numeric(coef(m))), num(as.numeric(m$se)), num(m$sigma2[1]), num(m$sigma2[2]), num(as.numeric(logLik(m))))
  out <- c(out, sprintf('  {"id":"%s","k":%d,"J":%d,"cluster":%s,"y":%s,"v":%s,\n   "metafor_default":%s,\n   "metafor_reltol1e-10":%s,\n   "exact":{"mu":%s,"se":%s,"sigma2Between":%s,"sigma2Within":%s,"logLik":%s,"gradientNegLogLik_within_between":%s}}',
    cs$id, k, J, strs(cl), vecs(y), vecs(v), one(m0), one(m1),
    num(mu), num(sqrt(1/info)), num(par[2]), num(par[1]), num(as.numeric(at)), vecs(gfull)))
}
cat(sprintf('{"metafor":"%s","R":"%s","cases":[\n', as.character(packageVersion("metafor")), paste(R.version$major, R.version$minor, sep = ".")))
cat(paste(out, collapse = ",\n")); cat("\n]}\n")
