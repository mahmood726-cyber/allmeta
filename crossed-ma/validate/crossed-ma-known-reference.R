# Reference results for the known-correlation extension of crossed-ma: metafor::rma.mv(..., random = list(~ 1 | a, ...),
# R = list(a = Rmat)): a random effect whose levels have a known correlation matrix (phylogeny, kinship, a user matrix).
#
# For every case this script saves
#   metafor : the rma.mv fit as printed (estimates, tests, variance components, fit statistics),
#   exact   : the optimum of the same (restricted) log-likelihood found independently, with the
#             exact matrix-form gradient and Fisher scoring, iterated until the gradient vanishes
#             (or the component sits on the zero boundary with a negative gradient),
#   confint : profile-likelihood intervals of the variance components (some cases).
#
# Run: Rscript crossed-ma-reference.R   (needs metafor and metadat; writes crossed-ma-reference.json)
suppressPackageStartupMessages({ library(metafor); library(metadat) })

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

# A term "a/b" means the two nested terms a and a:b (as metafor expands ~ 1 | a/b); "a:b" is one term.
expand_terms <- function(terms) {
  out <- list()
  for (tm in terms) {
    parts <- strsplit(tm, "/", fixed = TRUE)[[1]]
    for (i in seq_along(parts)) out[[length(out) + 1]] <- list(name = paste(parts[1:i], collapse = "/"), cols = unlist(strsplit(parts[1:i], ":", fixed = TRUE)))
  }
  out
}
term_factor <- function(dat, cols) factor(do.call(paste, c(lapply(cols, function(cl) as.character(dat[[cl]])), sep = "\r")))

# ---- independent likelihood, exact gradient, Fisher scoring --------------------------------
exact_fit <- function(y, v, X, D, method, start) {
  n <- length(y); p <- ncol(X); q <- length(D)
  parts <- function(s) {
    M <- diag(v, n); for (j in seq_len(q)) M <- M + s[j] * D[[j]]
    U <- chol(M); Mi <- chol2inv(U)
    XtMiX <- crossprod(X, Mi %*% X); Vb <- solve(XtMiX)
    P <- Mi - Mi %*% X %*% Vb %*% t(X) %*% Mi
    Py <- P %*% y
    ll <- -0.5 * (2 * sum(log(diag(U))) + sum(y * Py))
    if (method == "REML") ll <- ll - 0.5 * (n - p) * log(2 * pi) + 0.5 * as.numeric(determinant(crossprod(X))$modulus) - 0.5 * as.numeric(determinant(XtMiX)$modulus)
    else ll <- ll - 0.5 * n * log(2 * pi)
    A <- if (method == "REML") P else Mi
    g <- numeric(q); AD <- vector("list", q)
    for (j in seq_len(q)) { AD[[j]] <- A %*% D[[j]]; g[j] <- -0.5 * sum(diag(AD[[j]])) + 0.5 * sum(Py * (D[[j]] %*% Py)) }
    I <- matrix(0, q, q)
    for (j in seq_len(q)) for (l in seq_len(q)) I[j, l] <- 0.5 * sum(AD[[j]] * t(AD[[l]]))
    list(ll = ll, g = g, I = I, beta = as.vector(Vb %*% crossprod(X, Mi %*% y)), Vb = Vb)
  }
  s <- pmax(start, 0); cur <- parts(s); it <- 0
  repeat {
    it <- it + 1
    free <- !(s <= 0 & cur$g <= 0)
    if (!any(free) || max(abs(cur$g[free])) < 1e-12 || it > 200) break
    step <- numeric(q); step[free] <- solve(cur$I[free, free, drop = FALSE], cur$g[free])
    f <- 1; ok <- FALSE
    for (h in 1:60) {
      s2 <- pmax(s + f * step, 0); nw <- tryCatch(parts(s2), error = function(e) NULL)
      if (!is.null(nw) && is.finite(nw$ll) && nw$ll >= cur$ll - 1e-13 * abs(cur$ll)) { ok <- TRUE; break }
      f <- f / 2
    }
    if (!ok || max(abs(s2 - s)) < 1e-16) break
    s <- s2; cur <- nw
  }
  list(sigma2 = vec(s), logLik = cur$ll, gradient = vec(cur$g), iterations = it, beta = vec(cur$beta), se = vec(sqrt(diag(cur$Vb))), ll_at = function(sv) parts(sv)$ll, g_at = function(sv) parts(sv)$g)
}

# a term is a single column; its known matrix (if any) is Rs[[term]] with labels and matrix
run_case <- function(id, set, dat, terms, Rs, method = "REML", mods = NULL, test = "z", level = 95, profile = FALSE) {
  d <- data.frame(yi = dat$yi, vi = dat$vi)
  rnd <- list(); D <- list(); Rl <- list()
  for (j in seq_along(terms)) {
    f <- factor(as.character(dat[[terms[j]]]), levels = unique(as.character(dat[[terms[j]]]))); d[[paste0("g", j)]] <- f
    rnd[[j]] <- as.formula(paste0("~ 1 | g", j))
    Z <- model.matrix(~ 0 + f); lv <- levels(f)
    if (!is.null(Rs[[terms[j]]])) {
      Rm <- Rs[[terms[j]]]; Rl[[paste0("g", j)]] <- Rm
      D[[j]] <- Z %*% Rm[lv, lv, drop = FALSE] %*% t(Z)
    } else D[[j]] <- tcrossprod(Z)
  }
  X <- matrix(1, nrow(d), 1); fm <- "yi ~ 1"
  if (!is.null(mods)) { for (m in mods) { d[[m]] <- as.numeric(dat[[m]]); X <- cbind(X, d[[m]]) }; fm <- paste("yi ~", paste(mods, collapse = " + ")) }
  res <- rma.mv(as.formula(fm), vi, random = rnd, R = Rl, data = d, method = method, test = test, level = level, sparse = FALSE)
  fs <- fitstats(res)
  mf <- list(beta = vec(coef(res)), se = vec(res$se), zval = vec(res$zval), pval = vec(res$pval), ci.lb = vec(res$ci.lb), ci.ub = vec(res$ci.ub),
    sigma2 = vec(res$sigma2), logLik = fs[1, 1], deviance = fs[2, 1], AIC = fs[3, 1], BIC = fs[4, 1], AICc = fs[5, 1],
    QE = res$QE, QEp = res$QEp, QEdf = res$k - res$p, QM = res$QM, QMp = res$QMp, k = res$k, p = res$p, ddf = if (test == "t") vec(res$ddf) else NULL)
  e <- exact_fit(d$yi, d$vi, X, D, method, res$sigma2)
  exact <- list(sigma2 = e$sigma2, logLik = e$logLik, gradient = e$gradient, iterations = e$iterations, beta = e$beta, se = e$se,
    logLikAtMetafor = e$ll_at(res$sigma2), gradientAtMetafor = vec(e$g_at(res$sigma2)))
  out <- list(id = id, set = set, terms = vec(terms), withR = lapply(Rs[names(Rs) %in% terms], function(M) names(Rk)[vapply(Rk, function(z) identical(z, M), TRUE)][1]), method = method, mods = if (is.null(mods)) NULL else vec(mods), test = test, level = level / 100, metafor = mf, exact = exact)
  if (profile) out$confint <- lapply(seq_along(terms), function(j) { r <- confint(res, sigma2 = j)$random; list(lower = r[1, 2], upper = r[1, 3]) })
  cat("done", id, "\n")
  out
}

rm_json <- function(M) list(labels = vec(rownames(M)), matrix = lapply(seq_len(nrow(M)), function(i) vec(M[i, ])))
expcor <- function(labels, ell, seed) { set.seed(seed); P <- matrix(runif(2 * length(labels)), ncol = 2); D <- as.matrix(dist(P)); M <- exp(-D / ell); dimnames(M) <- list(labels, labels); M }
blockcor <- function(labels, fam, w) { M <- outer(fam, fam, function(a, b) ifelse(a == b, w, 0)); diag(M) <- 1; dimnames(M) <- list(labels, labels); M }
randcor <- function(labels, seed) { set.seed(seed); A <- matrix(rnorm(length(labels) * (length(labels) + 2)), length(labels)); M <- cov2cor(tcrossprod(A)); dimnames(M) <- list(labels, labels); M }

# ---- data -----------------------------------------------------------------------------------
k11 <- dat.konstantopoulos2011
as16 <- dat.assink2016
wh <- escalc(measure = "ZCOR", ri = r, ni = n, data = dat.white2020)
k11$district2 <- k11$district; as16$study2 <- as16$study; wh$species2 <- wh$species; wh$class2 <- wh$class
k11$yearc <- k11$year - 1990
# simulated species data with a covariance that follows a known matrix
set.seed(20261219)
sp <- paste0("sp", 1:24); fam <- rep(1:6, each = 4)
Rsp <- blockcor(sp, fam, 0.6)
Lc <- chol(Rsp); u <- as.vector(t(Lc) %*% rnorm(24, 0, 0.3))
sim <- data.frame(species = rep(sp, times = c(rep(c(3, 2, 4), 8))), stringsAsFactors = FALSE)
sim$species2 <- sim$species; sim$obs <- paste0("o", seq_len(nrow(sim)))
sim$vi <- round(runif(nrow(sim), 0.02, 0.1), 4)
sim$yi <- round(0.2 + u[match(sim$species, sp)] + rnorm(nrow(sim), 0, 0.15) + rnorm(nrow(sim), 0, sqrt(sim$vi)), 4)
sim$dose <- rep(c(1, 2, 3), length.out = nrow(sim))
# a component that is estimated as zero: no species signal
set.seed(99)
zr <- data.frame(species = rep(sp[1:10], each = 3), stringsAsFactors = FALSE); zr$species2 <- zr$species
zr$vi <- round(runif(30, 0.04, 0.09), 4); zr$yi <- round(0.1 + rnorm(30, 0, sqrt(zr$vi)), 4)
# a matrix with more labels than the data use, diagonal 2, labels unordered
Rbig <- expcor(c(rev(sp), paste0("extra", 1:6)), 0.4, 5) * 2

keep <- function(dat, cols) { o <- list(); for (cl in cols) o[[cl]] <- if (cl %in% c("yi", "vi", "dose", "yearc")) vec(as.numeric(dat[[cl]])) else vec(as.character(dat[[cl]])); o }
sets <- list(
  konstantopoulos2011 = keep(k11, c("yi", "vi", "district", "district2", "school", "yearc")),
  assink2016 = keep(as16, c("yi", "vi", "study", "study2", "esid")),
  white2020 = keep(wh, c("yi", "vi", "study_id", "species", "species2", "class", "class2", "obs")),
  sim = keep(sim, c("yi", "vi", "species", "species2", "obs", "dose")),
  zero = keep(zr, c("yi", "vi", "species", "species2")))
Rk <- list(
  k11 = expcor(sort(unique(as.character(k11$district))), 0.5, 11),
  as16 = randcor(sort(unique(as.character(as16$study))), 12),
  white_sp = expcor(sort(unique(as.character(wh$species))), 0.7, 13),
  white_cl = blockcor(sort(unique(as.character(wh$class))), seq_along(sort(unique(as.character(wh$class)))) %% 2, 0.5),
  sim = Rsp, big = Rbig, zero = Rsp)
mats <- lapply(Rk, rm_json)

cases <- list()
add <- function(...) cases[[length(cases) + 1]] <<- run_case(...)
for (m in c("REML", "ML")) {
  add(paste0("k11-district-R-", m), "konstantopoulos2011", k11, c("district", "district2"), list(district = Rk$k11), m, profile = (m == "REML"))
  add(paste0("k11-district-R+school-", m), "konstantopoulos2011", k11, c("district", "district2", "school"), list(district = Rk$k11), m)
  add(paste0("k11-district-R-mod-", m), "konstantopoulos2011", k11, c("district", "district2"), list(district = Rk$k11), m, mods = "yearc")
  add(paste0("assink-study-R-", m), "assink2016", as16, c("study", "study2", "esid"), list(study = Rk$as16), m)
  add(paste0("white-species-R-", m), "white2020", wh, c("species", "species2", "study_id"), list(species = Rk$white_sp), m, profile = (m == "REML"))
  add(paste0("white-two-R-", m), "white2020", wh, c("species", "species2", "class", "class2"), list(species = Rk$white_sp, class = Rk$white_cl), m)
  add(paste0("sim-species-R-", m), "sim", sim, c("species", "species2"), list(species = Rk$sim), m, profile = (m == "REML"))
  add(paste0("sim-species-R-obs-", m), "sim", sim, c("species", "species2", "obs"), list(species = Rk$sim), m)
  add(paste0("sim-species-R-mod-", m), "sim", sim, c("species", "species2"), list(species = Rk$sim), m, mods = "dose")
  add(paste0("sim-species-Ronly-", m), "sim", sim, c("species"), list(species = Rk$sim), m)
  add(paste0("sim-bigmatrix-", m), "sim", sim, c("species", "species2"), list(species = Rk$big), m)
  add(paste0("zero-R-", m), "zero", zr, c("species", "species2"), list(species = Rk$zero), m)
}
add("k11-district-R-t90", "konstantopoulos2011", k11, c("district", "district2"), list(district = Rk$k11), "REML", test = "t", level = 90)
add("sim-species-R-mod-t", "sim", sim, c("species", "species2"), list(species = Rk$sim), "REML", mods = "dose", test = "t")

out <- list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), metadat = as.character(packageVersion("metadat"))), sets = sets, matrices = mats, cases = cases)
writeLines(to_json(out), Sys.getenv("ALM_OUT", "crossed-ma-known-reference.json"))
cat("wrote", length(cases), "cases\n")
