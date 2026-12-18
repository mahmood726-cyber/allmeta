# Reference results for the allmeta page crossed-ma: meta-analysis with several random-intercept
# terms, nested and crossed (metafor::rma.mv with random = list(~ 1 | a, ~ 1 | b, ...)).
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

run_case <- function(id, set, dat, terms, method = "REML", mods = NULL, test = "z", level = 95, profile = FALSE) {
  ex <- expand_terms(terms)
  d <- data.frame(yi = dat$yi, vi = dat$vi)
  rnd <- list(); D <- list()
  for (j in seq_along(ex)) {
    f <- term_factor(dat, ex[[j]]$cols); d[[paste0("g", j)]] <- f
    rnd[[j]] <- as.formula(paste0("~ 1 | g", j))
    Z <- model.matrix(~ 0 + f); D[[j]] <- tcrossprod(Z)
  }
  X <- matrix(1, nrow(d), 1)
  fm <- "yi ~ 1"
  if (!is.null(mods)) { for (m in mods) { d[[m]] <- as.numeric(dat[[m]]); X <- cbind(X, d[[m]]) }; fm <- paste("yi ~", paste(mods, collapse = " + ")) }
  res <- rma.mv(as.formula(fm), vi, random = rnd, data = d, method = method, test = test, level = level, sparse = FALSE)
  fs <- fitstats(res)
  mf <- list(beta = vec(coef(res)), se = vec(res$se), zval = vec(res$zval), pval = vec(res$pval), ci.lb = vec(res$ci.lb), ci.ub = vec(res$ci.ub),
    sigma2 = vec(res$sigma2), nlvls = vec(res$s.nlevels), logLik = fs[1, 1], deviance = fs[2, 1], AIC = fs[3, 1], BIC = fs[4, 1], AICc = fs[5, 1],
    QE = res$QE, QEp = res$QEp, QEdf = res$k - res$p, QM = res$QM, QMp = res$QMp, k = res$k, p = res$p, ddf = if (test == "t") vec(res$ddf) else NULL)
  if (is.null(mods)) { pr <- predict(res); mf$pi.lb <- pr$pi.lb; mf$pi.ub <- pr$pi.ub }
  # multilevel I2 (Higgins-Thompson typical variance generalised to rma.mv; Nakagawa and Santos 2012)
  W <- diag(1 / d$vi); Pm <- W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W
  typ <- (res$k - res$p) / sum(diag(Pm))
  mf$I2 <- vec(100 * res$sigma2 / (sum(res$sigma2) + typ)); mf$I2total <- 100 * sum(res$sigma2) / (sum(res$sigma2) + typ)
  e <- exact_fit(d$yi, d$vi, X, D, method, res$sigma2)
  exact <- list(sigma2 = e$sigma2, logLik = e$logLik, gradient = e$gradient, iterations = e$iterations, beta = e$beta, se = e$se,
    logLikAtMetafor = e$ll_at(res$sigma2), gradientAtMetafor = vec(e$g_at(res$sigma2)))
  out <- list(id = id, set = set, terms = vec(terms), expanded = vec(vapply(ex, function(z) z$name, "")), method = method, mods = if (is.null(mods)) NULL else vec(mods), test = test, level = level / 100,
    metafor = mf, exact = exact)
  if (profile) {
    ci <- lapply(seq_along(ex), function(j) { r <- confint(res, sigma2 = j)$random; list(lower = r[1, 2], upper = r[1, 3]) })
    out$confint <- ci
  }
  cat("done", id, "\n")
  out
}

# ---- data -----------------------------------------------------------------------------------
k11 <- dat.konstantopoulos2011
as16 <- dat.assink2016
cr <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.crede2010)
wh <- escalc(measure = "ZCOR", ri = r, ni = n, data = dat.white2020)
set.seed(20261215)
raters <- paste0("R", 1:6); sites <- paste0("S", 1:5)
cx <- expand.grid(rater = raters, site = sites, stringsAsFactors = FALSE)
cx$vi <- round(runif(nrow(cx), 0.02, 0.12), 4)
cx$yi <- round(0.3 + rnorm(6, 0, 0.25)[match(cx$rater, raters)] + rnorm(5, 0, 0.15)[match(cx$site, sites)] + rnorm(nrow(cx), 0, sqrt(cx$vi)), 4)
cx$dose <- rep(c(1, 2, 4), length.out = nrow(cx))
# a set where one component is estimated as zero
set.seed(7)
bd <- data.frame(lab = rep(paste0("L", 1:8), each = 3), batch = rep(paste0("B", 1:4), times = 6), stringsAsFactors = FALSE)
bd$vi <- round(runif(24, 0.03, 0.09), 4)
bd$yi <- round(0.1 + rnorm(8, 0, 0.3)[match(bd$lab, paste0("L", 1:8))] + rnorm(24, 0, sqrt(bd$vi)), 4)
bd$obs <- paste0("o", 1:24)

keep <- function(dat, cols) { o <- list(); for (cl in cols) o[[cl]] <- if (is.numeric(dat[[cl]]) && !(cl %in% c("yi", "vi"))) vec(as.numeric(dat[[cl]])) else if (cl %in% c("yi", "vi")) vec(as.numeric(dat[[cl]])) else vec(as.character(dat[[cl]])); o }
sets <- list(
  konstantopoulos2011 = keep(k11, c("yi", "vi", "district", "school", "study", "year")),
  assink2016 = keep(as16, c("yi", "vi", "study", "esid", "year", "deltype")),
  crede2010 = keep(cr, c("yi", "vi", "studyid", "sampleid", "year", "source")),
  white2020 = keep(wh, c("yi", "vi", "study_id", "obs", "species", "class")),
  crossed = keep(cx, c("yi", "vi", "rater", "site", "dose")),
  boundary = keep(bd, c("yi", "vi", "lab", "batch", "obs")))
# grouping columns are labels even when they look like numbers
for (s in names(sets)) for (cl in setdiff(names(sets[[s]]), c("yi", "vi", "dose"))) if (!(s == "konstantopoulos2011" && cl == "year") && !(s == "assink2016" && cl == "year")) sets[[s]][[cl]] <- vec(as.character(sets[[s]][[cl]]))
k11$yearc <- k11$year - 1990; sets$konstantopoulos2011$yearc <- vec(k11$yearc)
as16$yearc <- as16$year; sets$assink2016$yearc <- vec(as16$yearc)
sets$konstantopoulos2011$year <- vec(as.character(k11$year)); sets$assink2016$year <- NULL

cases <- list()
add <- function(...) cases[[length(cases) + 1]] <<- run_case(...)
for (m in c("REML", "ML")) {
  add(paste0("k11-district-", m), "konstantopoulos2011", k11, "district", m)
  add(paste0("k11-nested-", m), "konstantopoulos2011", k11, "district/school", m, profile = (m == "REML"))
  add(paste0("k11-crossed-", m), "konstantopoulos2011", k11, c("district", "year"), m, profile = (m == "REML"))
  add(paste0("k11-nested+year-", m), "konstantopoulos2011", k11, c("district/school", "year"), m)
  add(paste0("k11-nested-mod-", m), "konstantopoulos2011", k11, "district/school", m, mods = "yearc")
  add(paste0("assink-nested-", m), "assink2016", as16, "study/esid", m)
  add(paste0("assink-nested-mod-", m), "assink2016", as16, "study/esid", m, mods = "yearc")
  add(paste0("crede-nested-", m), "crede2010", cr, "studyid/sampleid", m)
  add(paste0("crede-nested+year-", m), "crede2010", cr, c("studyid/sampleid", "year"), m)
  add(paste0("white-crossed-", m), "white2020", wh, c("study_id", "species"), m)
  add(paste0("white-crossed+obs-", m), "white2020", wh, c("study_id", "species", "obs"), m, profile = (m == "REML"))
  add(paste0("crossed-", m), "crossed", cx, c("rater", "site"), m, profile = (m == "REML"))
  add(paste0("crossed-interaction-", m), "crossed", cx, c("rater", "site", "rater:site"), m)
  add(paste0("crossed-mod-", m), "crossed", cx, c("rater", "site"), m, mods = "dose")
  add(paste0("boundary-", m), "boundary", bd, c("lab", "batch"), m)
  add(paste0("boundary-3-", m), "boundary", bd, c("lab/obs", "batch"), m)
}
add("k11-nested-t90", "konstantopoulos2011", k11, "district/school", "REML", test = "t", level = 90)
add("crossed-mod-t", "crossed", cx, c("rater", "site"), "REML", mods = "dose", test = "t")
add("white-crossed-t99", "white2020", wh, c("study_id", "species"), "REML", test = "t", level = 99)

out <- list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), metadat = as.character(packageVersion("metadat"))), sets = sets, cases = cases)
writeLines(to_json(out), Sys.getenv("ALM_OUT", "crossed-ma-reference.json"))
cat("wrote", length(cases), "cases\n")
