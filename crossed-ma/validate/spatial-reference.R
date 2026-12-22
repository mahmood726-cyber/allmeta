# Reference results for the spatial structures of the crossed-ma page (crossed-ma/struct.js):
# metafor::rma.mv(yi, vi, random = ~ x + y | outer, struct = "SPEXP" | "SPGAU" | "SPLIN" | "SPRAT" | "SPSPH", dist = ...).
# For every case this script saves
#   metafor : the rma.mv fit as printed (coefficient, tau2, rho = range, fit statistics),
#   ll_at   : the log-likelihood of an independent implementation at metafor's estimates (same function),
#   exact   : the optimum of that log-likelihood, nlminb from many starts followed by a polish with numerical gradients.
# Run: ALM_OUT=spatial-reference.json Rscript spatial-reference.R   (metafor 4.8-0, metadat, numDeriv)
suppressPackageStartupMessages({ library(metafor); library(numDeriv) })
to_json <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', vapply(x, to_json, ""), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, to_json, ""), collapse = ","), "]"))
  }
  one <- function(v) {
    if (is.character(v)) return(paste0('"', gsub('"', '\\\\"', v), '"'))
    if (is.logical(v)) return(if (is.na(v)) '"NA"' else if (v) "true" else "false")
    if (is.na(v) && !is.nan(v)) return('"NA"')
    if (is.nan(v)) return('"NaN"')
    if (is.infinite(v)) return(if (v > 0) '"Inf"' else '"-Inf"')
    sprintf("%.17g", v)
  }
  if (length(x) == 1 && is.null(attr(x, "vec"))) return(one(x))
  paste0("[", paste(vapply(x, one, ""), collapse = ","), "]")
}
vec <- function(x) { x <- as.vector(x); attr(x, "vec") <- TRUE; x }

SPF <- list(
  SPEXP = function(D, r) exp(-D / r),
  SPGAU = function(D, r) exp(-D^2 / r^2),
  SPLIN = function(D, r) (1 - D / r) * (D < r),
  SPRAT = function(D, r) 1 - (D / r)^2 / (1 + (D / r)^2),
  SPSPH = function(D, r) (1 - 1.5 * D / r + 0.5 * (D / r)^3) * (D < r))

# independent likelihood; M = V + tau2 * f(D / rho) restricted to the same outer level (D is row by row)
make_ll <- function(y, v, X, D, same, struct, method) {
  n <- length(y); p <- ncol(X)
  const <- if (method == "REML") -0.5 * (n - p) * log(2 * pi) + 0.5 * as.numeric(determinant(crossprod(X))$modulus) else -0.5 * n * log(2 * pi)
  function(th) {
    M <- diag(v, n) + th[1] * SPF[[struct]](D, th[2]) * same
    U <- tryCatch(chol(M), error = function(e) NULL); if (is.null(U)) return(-Inf)
    Mi <- chol2inv(U); XtMiX <- crossprod(X, Mi %*% X); beta <- solve(XtMiX, crossprod(X, Mi %*% y)); r <- y - X %*% beta
    const - sum(log(diag(U))) - 0.5 * sum(r * (Mi %*% r)) - (if (method == "REML") 0.5 * as.numeric(determinant(XtMiX)$modulus) else 0)
  }
}
exact_opt <- function(f, rho0, t20) {
  best <- list(ll = -Inf)
  for (a in c(0.3, 1, 3)) for (b in c(0.2, 0.5, 1, 2, 5)) for (c0 in c(1, 6)) {
    st <- c(t20 * a, rho0 * b * c0 / 2)
    o <- tryCatch(nlminb(st, function(th) { v <- -f(th); if (is.finite(v)) v else 1e300 }, lower = c(0, rho0 * 1e-4), upper = c(Inf, rho0 * 1e3),
                         control = list(rel.tol = 1e-15, x.tol = 1e-12, eval.max = 2000, iter.max = 1000)), error = function(e) NULL)
    if (!is.null(o) && -o$objective > best$ll) best <- list(ll = -o$objective, th = o$par)
  }
  best
}

sets <- list()
mk <- function(name, seed, regions, per, dim = 2, dup = FALSE, tau2 = 0.3, range = 1.5, scale = 3) {
  set.seed(seed)
  rows <- list()
  for (g in seq_len(regions)) {
    pts <- matrix(runif(per * dim, 0, scale), per, dim)
    if (dup) pts <- rbind(pts, pts[1:2, , drop = FALSE])
    D <- as.matrix(dist(pts)); Sg <- tau2 * exp(-D / range)
    u <- as.vector(t(chol(Sg + diag(1e-10, nrow(D)))) %*% rnorm(nrow(D)))
    v <- round(runif(nrow(D), 0.02, 0.1), 4)
    rows[[g]] <- data.frame(region = paste0("r", g), pts, yi = round(0.3 + u + rnorm(nrow(D), 0, sqrt(v)), 4), vi = v)
  }
  d <- do.call(rbind, rows); names(d)[2:(1 + dim)] <- c("x", "y", "z")[1:dim]
  d$site <- paste0("s", seq_len(nrow(d)))
  sets[[name]] <<- d
}
mk("plane3", 1, 3, 9)
mk("plane5", 2, 5, 6, range = 0.8)
mk("line6", 3, 6, 7, dim = 1, scale = 10, range = 3)
mk("dup4", 4, 4, 6, dup = TRUE)
mk("one", 5, 1, 24, scale = 5, range = 2)
mk("flat", 6, 4, 6, tau2 = 0.0001)

cases <- list()
run <- function(set, struct, method, dcols, distance = "euclidean", usemat = FALSE, test = "z") {
  d <- sets[[set]]; n <- nrow(d)
  Cm <- as.matrix(d[, dcols, drop = FALSE])
  Dr <- as.matrix(dist(Cm, method = distance))
  same <- outer(d$region, d$region, "==") * 1
  X <- matrix(1, n, 1)
  fm <- as.formula(paste("~", paste(dcols, collapse = " + "), "| region"))
  if (usemat) { Dl <- Dr; dimnames(Dl) <- list(d$site, d$site); d$loc <- d$site; fm <- ~ loc | region }
  res <- tryCatch(if (usemat) rma.mv(yi, vi, random = fm, struct = struct, data = d, dist = list(Dl), method = method, test = test, sparse = FALSE)
                  else rma.mv(yi, vi, random = fm, struct = struct, data = d, dist = distance, method = method, test = test, sparse = FALSE), error = function(e) e)
  f <- make_ll(d$yi, d$vi, X, Dr, same, struct, method)
  if (inherits(res, "error")) {                       # metafor stops with an error: keep the case with the independent optimum only
    lowd <- Dr[lower.tri(Dr)]; lowd <- lowd[same[lower.tri(same)] == 1]; lowd <- lowd[lowd > 0]
    ex <- exact_opt(f, if (length(lowd)) median(lowd) else 1, max(var(d$yi) - mean(d$vi), 0.01))
    id <- paste(set, struct, method, if (usemat) "dist" else distance, test, sep = "-")
    cat("metafor error", id, conditionMessage(res), "\n")
    return(list(id = id, set = set, struct = struct, method = method, dcols = vec(dcols), distance = distance, usemat = usemat, test = test, metafor = NULL, metaforError = conditionMessage(res),
                exact = list(tau2 = ex$th[1], rho = ex$th[2], logLik = ex$ll)))
  }
  th_mf <- c(res$tau2, res$rho)
  fs <- fitstats(res)
  lowd <- Dr[lower.tri(Dr)]; lowd <- lowd[same[lower.tri(same)] == 1]; lowd <- lowd[lowd > 0]
  rho0 <- if (length(lowd)) median(lowd) else 1
  ex <- exact_opt(f, rho0, max(var(d$yi) - mean(d$vi), 0.01))
  ci <- NULL
  if (method == "REML" && !usemat && test == "z" && set %in% c("plane3", "plane5", "line6") && struct %in% c("SPEXP", "SPGAU", "SPRAT") && distance == "euclidean")
    ci <- tryCatch({ a <- confint(res, tau2 = 1)$random; b <- confint(res, rho = 1)$random; list(tau2 = list(lower = a[1, 2], upper = a[1, 3]), rho = list(lower = b[1, 2], upper = b[1, 3])) }, error = function(e) NULL)
  id <- paste(set, struct, method, if (usemat) "dist" else distance, test, sep = "-")
  cat("done", id, "\n")
  list(id = id, set = set, struct = struct, method = method, dcols = vec(dcols), distance = distance, usemat = usemat, test = test,
       metafor = list(beta = res$beta[1], se = res$se, tau2 = res$tau2, rho = res$rho, logLik = fs[1, 1], AIC = fs[3, 1], BIC = fs[4, 1], AICc = fs[5, 1], QE = res$QE, QEp = res$QEp, k = res$k, ddf = if (test == "t") vec(res$ddf) else NULL, pval = res$pval),
       ll_at_metafor = f(th_mf), exact = list(tau2 = ex$th[1], rho = ex$th[2], logLik = ex$ll), confint = ci)
}
add <- function(...) { r <- run(...); if (!is.null(r)) cases[[length(cases) + 1]] <<- r }
for (m in c("REML", "ML")) for (st in names(SPF)) {
  add("plane3", st, m, c("x", "y"))
  add("plane5", st, m, c("x", "y"))
  add("line6", st, m, "x")
  if (m == "REML") { add("dup4", st, m, c("x", "y")); add("one", st, m, c("x", "y")); add("flat", st, m, c("x", "y")); add("plane3", st, m, c("x", "y"), usemat = TRUE) }
}
for (st in c("SPEXP", "SPGAU")) { add("plane3", st, "REML", c("x", "y"), distance = "manhattan"); add("plane3", st, "REML", c("x", "y"), distance = "maximum"); add("plane5", st, "REML", c("x", "y"), test = "t") }

out <- list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor"))), sets = lapply(sets, function(d) lapply(as.list(d), function(col) if (is.numeric(col)) vec(col) else vec(as.character(col)))), cases = cases)
writeLines(to_json(out), Sys.getenv("ALM_OUT", "spatial-reference.json"))
cat("wrote", length(cases), "cases\n")
