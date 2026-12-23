# Reference for the "Multimodel inference" panel of the meta-regression page.
# What is run here:
#   metafor 4.8-0   rma() for every subset of the moderators (ML and REML)
#   MuMIn 1.48.19   dredge(), model.sel(), model.avg() (revised.var TRUE and FALSE), sw()
#                   sourced from the CRAN source (pure R; set MUMIN_SRC to its R/ folder)
#   glmulti 1.0.9   coef.glmulti() (Buckland and Johnson variance), the function text taken from
#                   the CRAN source (GLMULTI_SRC = path of R/glmulti.r) and applied to a hand-built
#                   "glmulti" object. glmulti() itself (the Java search) is NOT run.
#   base R          an exact optimum of every fit: Newton steps on the analytic score of tau2,
#                   and the weights and averages from the published formulas.
# Run: Rscript multimodel-reference.R > multimodel-reference.json   (ALM_OUT=file also works)
suppressMessages({library(metafor); library(stats4); library(Matrix); library(nlme)})
msrc <- Sys.getenv("MUMIN_SRC", "/host/cran/MuMIn/R")
gsrc <- Sys.getenv("GLMULTI_SRC", "/host/cran/glmulti/R/glmulti.r")
for (f in list.files(msrc, full.names = TRUE)) try(sys.source(f, envir = globalenv(), keep.source = FALSE), silent = TRUE)
# the helper metafor ships for MuMIn (help page "metafor.news"/write-up: eval(metafor:::.MuMIn));
# the MuMIn::: prefix is dropped because the package is sourced, not installed
eval(eval(parse(text = gsub("MuMIn:::?", "", deparse(metafor:::.MuMIn)))))
options(na.action = "na.fail")

# glmulti: class, getfit generic and coef method from the package source
setClass("glmulti", representation(name = "character", params = "list", nbmods = "integer", crits = "numeric",
  K = "integer", formulas = "list", call = "call", adi = "list", objects = "list"))
setOldClass(c("rma.uni", "rma"))
setGeneric("getfit", function(object, ...) standardGeneric("getfit"))
# getfit for rma objects exactly as in the metafor write-up on glmulti
setMethod("getfit", "rma.uni", function(object, ...) {
  if (object$test == "z") cbind(estimate = coef(object), se = sqrt(diag(vcov(object))), df = Inf)
  else cbind(estimate = coef(object), se = sqrt(diag(vcov(object))), df = object$k - object$p)
})
gl <- readLines(gsrc)
a <- grep("^coef.glmulti <- function", gl); b <- a + which(gl[a:length(gl)] == "}")[1] - 1
eval(parse(text = gl[a:b]))

# ---------- exact optimum ----------
exactfit <- function(y, v, X, method, t0) {
  k <- length(y); p <- ncol(X)
  parts <- function(t2) {
    w <- 1 / (v + t2); A <- crossprod(X, w * X); Ai <- solve(A)
    b <- Ai %*% crossprod(X, w * y); e <- as.vector(y - X %*% b)
    A2 <- crossprod(X, w^2 * X); A3 <- crossprod(X, w^3 * X)
    if (method == "ML") { sc <- -0.5 * sum(w) + 0.5 * sum(w^2 * e^2); info <- 0.5 * sum(w^2)
      ll <- -0.5 * (k * log(2 * pi) + sum(log(v + t2)) + sum(w * e^2)) }
    else { trP <- sum(w) - sum(diag(Ai %*% A2)); sc <- -0.5 * trP + 0.5 * sum(w^2 * e^2)
      info <- 0.5 * (sum(w^2) - 2 * sum(diag(Ai %*% A3)) + sum(diag(Ai %*% A2 %*% Ai %*% A2)))
      ll <- -0.5 * ((k - p) * log(2 * pi) - as.numeric(determinant(crossprod(X))$modulus) + sum(log(v + t2)) +
                    as.numeric(determinant(A)$modulus) + sum(w * e^2)) }
    list(b = as.vector(b), se = sqrt(diag(Ai)), sc = sc, info = info, ll = ll)
  }
  t2 <- t0
  for (i in 1:200) { q <- parts(t2); new <- t2 + q$sc / q$info; if (new < 0) new <- 0
    if (abs(new - t2) <= 1e-15 * max(1, abs(t2)) * 0 + 0 && i > 1) break; if (new == t2) break; t2 <- new }
  q <- parts(t2); q$tau2 <- t2; q$sc0 <- parts(t0)$sc; q
}
ic <- function(ll, df, n) c(AIC = -2 * ll + 2 * df, BIC = -2 * ll + df * log(n), AICc = -2 * ll + 2 * df * n / (n - df - 1))

# ---------- JSON ----------
num <- function(x) ifelse(is.na(x), "null", ifelse(is.infinite(x), ifelse(x > 0, '"Inf"', '"-Inf"'), formatC(x, digits = 17, format = "g")))
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (is.null(names(x))) return(paste0("[", paste(vapply(x, js, ""), collapse = ","), "]"))
    return(paste0("{", paste(sprintf('"%s":%s', names(x), vapply(x, js, "")), collapse = ","), "}")) }
  if (is.character(x)) { s <- paste0('"', x, '"'); return(if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) x <- as.numeric(x)
  if (length(x) == 1 && is.null(names(x))) return(num(x))
  if (!is.null(names(x))) return(paste0("{", paste(sprintf('"%s":%s', names(x), num(x)), collapse = ","), "}"))
  paste0("[", paste(num(x), collapse = ","), "]")
}
vec <- function(x) as.list(unname(x))   # always an array

# ---------- one data set, one method ----------
one <- function(y, v, M, method) {
  terms <- colnames(M); p <- length(terms)
  dat <<- data.frame(yi = y, vi = v, M, check.names = FALSE)
  ctrl <<- list(threshold = 1e-12 * max(1, var(y)), maxiter = 10000, stepadj = 0.5)
  meth <<- method
  full <- eval(parse(text = sprintf("rma(yi, vi, mods = ~ %s, data = dat, method = meth, control = ctrl)", paste(terms, collapse = " + "))))
  ms <- suppressMessages(dredge(full, rank = "AICc", trace = 0))
  models <- get.models(ms, subset = TRUE)
  if (length(models) != 2^p) stop("dredge returned ", length(models), " of ", 2^p, " models")
  mods <- lapply(models, function(m) {
    cn <- rownames(m$b); mask <- as.numeric(terms %in% cn)
    ord <- match(c("intrcpt", terms[mask == 1]), cn)          # dredge sorts the terms by name: back to the column order
    X <- cbind(1, as.matrix(M[, terms[mask == 1], drop = FALSE]))
    ex <- exactfit(y, v, X, method, m$tau2)
    fs <- fitstats(m)[, 1]; nobs <- attr(logLik(m), "nobs"); df <- attr(logLik(m), "df")
    list(mask = vec(mask), tau2 = m$tau2, ll = as.numeric(logLik(m)), df = df, nobs = nobs, b = vec(m$b[ord, 1]), se = vec(m$se[ord]),
         fitstats = c(AIC = unname(fs[3]), BIC = unname(fs[4]), AICc = unname(fs[5])),
         mumin = c(AIC = AIC(m), BIC = BIC(m), AICc = AICc(m)),
         ex_tau2 = ex$tau2, ex_ll = ex$ll, ex_b = vec(ex$b), ex_se = vec(ex$se), score_at_metafor = ex$sc0, score_exact = ex$sc,
         ex_ic = ic(ex$ll, df, nobs))
  })
  names(mods) <- NULL
  crit <- list()
  for (cr in c("AICc", "AIC", "BIC")) {
    sel <- model.sel(models, rank = cr)
    av1 <- model.avg(sel); av0 <- model.avg(sel, revised.var = FALSE)
    # summary() honours revised.var; coefTable() of an averaging object always uses the revised formula
    cf <- function(av, full) { sm <- summary(av); ct <- (if (full) sm$coefmat.full else sm$coefmat.subset)[c("intrcpt", terms), , drop = FALSE]
      list(est = vec(ct[, 1]), se = vec(ct[, 2])) }
    ci <- confint(av1, full = TRUE)[c("intrcpt", terms), , drop = FALSE]
    imp <- sw(sel)
    # glmulti object in the order of the criterion
    icv <- sapply(models, function(m) fitstats(m)[c(AICc = 5, AIC = 3, BIC = 4)[[cr]], 1])   # metafor's own values
    o <- order(icv)
    go <- new("glmulti", name = "x", params = list(), nbmods = length(o), crits = unname(icv[o]), K = integer(0),
              formulas = lapply(models[o], function(m) formula(m)), call = quote(f(data = dat)), adi = list(), objects = unname(models[o]))
    gB <- coef.glmulti(go, varweighting = "Buckland"); gJ <- coef.glmulti(go, varweighting = "Johnson")
    gB <- gB[c("intrcpt", terms), , drop = FALSE]; gJ <- gJ[c("intrcpt", terms), , drop = FALSE]
    # exact answer from the refined fits and the published formulas
    exic <- sapply(mods, function(m) m$ex_ic[[cr]]); w <- exp(-(exic - min(exic)) / 2); w <- w / sum(w)
    B <- t(sapply(mods, function(m) { z <- rep(NA_real_, p + 1); z[c(TRUE, unlist(m$mask) == 1)] <- unlist(m$ex_b); z }))
    S <- t(sapply(mods, function(m) { z <- rep(NA_real_, p + 1); z[c(TRUE, unlist(m$mask) == 1)] <- unlist(m$ex_se); z }))
    avg <- function(full, revised) sapply(1:(p + 1), function(j) {
      b <- B[, j]; s <- S[, j]; ww <- w
      if (full) { b[is.na(b)] <- 0; s[is.na(s)] <- 0 } else { ok <- !is.na(b); b <- b[ok]; s <- s[ok]; ww <- ww[ok] / sum(ww[ok]) }
      est <- sum(ww * b); c(est, if (revised) sqrt(sum(ww * (s^2 + (b - est)^2))) else sum(ww * sqrt(s^2 + (b - est)^2))) })
    ex <- list(weights = vec(w), importance = vec(sapply(1:p, function(j) sum(w[sapply(mods, function(m) m$mask[[j]] == 1)]))))
    for (nm in c("full_revised", "full_buckland", "subset_revised", "subset_buckland")) {
      a <- avg(grepl("^full", nm), grepl("revised", nm)); ex[[nm]] <- list(est = vec(a[1, ]), se = vec(a[2, ])) }
    crit[[cr]] <- list(
      mumin = list(weights = vec(as.numeric(Weights(sel))[match(seq_along(models), match(rownames(sel), names(models)))]),
                   importance = vec(as.numeric(imp[terms])), full_revised = cf(av1, TRUE), subset_revised = cf(av1, FALSE),
                   full_buckland = cf(av0, TRUE), subset_buckland = cf(av0, FALSE), coeftable_se_revisedvar_false = vec(coefTable(av0, full = TRUE)[c("intrcpt", terms), 2]), ci_full_lo = vec(ci[, 1]), ci_full_hi = vec(ci[, 2])),
      glmulti = list(est = vec(gB[, 1]), var_buckland = vec(gB[, 2]), var_johnson = vec(gJ[, 2]), nb = vec(gB[, 3]),
                     importance = vec(gB[, 4]), half_width = vec(gB[, 5])),
      exact = ex)
  }
  list(method = method, k = length(y), terms = vec(terms), models = mods, crit = crit)
}

# ---------- data ----------
sets <- list()
add <- function(id, y, v, M, note = "") sets[[length(sets) + 1]] <<- list(id = id, note = note, y = y, v = v, M = as.matrix(M))
d <- dat.bangertdrowns2004; mv <- c("length", "wic", "feedback", "info", "pers", "imag", "meta")
d <- d[!apply(d[, mv], 1, anyNA), ]; add("bangertdrowns2004", d$yi, d$vi, d[, mv], "the example of the metafor write-up")
d <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
add("bcg", d$yi, d$vi, cbind(ablat = d$ablat, year = d$year, random = as.numeric(d$alloc == "random"), systematic = as.numeric(d$alloc == "systematic")))
d <- dat.raudenbush1985; add("raudenbush1985", d$yi, d$vi, cbind(weeks = d$weeks, setting = as.numeric(d$setting == "group"), tester = as.numeric(d$tester == "blind")))
d <- escalc("ZCOR", ri = ri, ni = ni, data = dat.mcdaniel1994); d <- d[!is.na(d$type) & !is.na(d$struct), ]
add("mcdaniel1994", d$yi, d$vi, cbind(job = as.numeric(d$type == "j"), psych = as.numeric(d$type == "p"), structured = as.numeric(d$struct == "s"), logn = log(d$ni)))
d <- escalc("ROM", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.curtis1998)
add("curtis1998", d$yi, d$vi, cbind(time = d$time, pot = as.numeric(d$method == "GH"), n2fix = as.numeric(d$fungrp == "N2FIX"), gymno = as.numeric(d$fungrp == "GYMNO"), logn = log(d$n1i + d$n2i)))
d <- dat.konstantopoulos2011; add("konstantopoulos2011", d$yi, d$vi, cbind(year = d$year, district = d$district, school = d$school))
d <- escalc("OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.linde2005); d <- d[!is.na(d$yi) & !is.na(d$duration) & !is.na(d$dosage) & !is.na(d$baseline), ]
add("linde2005", d$yi, d$vi, cbind(duration = d$duration, dosage = d$dosage / 100, baseline = d$baseline, major = d$major, year = d$year - 1990))
d <- escalc("OR", ai = waward, n1i = wtotal, ci = maward, n2i = mtotal, data = dat.bornmann2007)
add("bornmann2007", d$yi, d$vi, cbind(year = d$year - 1990, grants = as.numeric(d$type == "Grant"), logtotal = log(d$wtotal + d$mtotal), obs = d$obs))
sim <- function(id, seed, k, p, tau2, beta, vscale = 1, yscale = 1, rho = 0, note = "") {
  set.seed(seed); Z <- matrix(rnorm(k * p), k, p); if (rho > 0) Z <- sqrt(1 - rho) * Z + sqrt(rho) * rnorm(k)
  colnames(Z) <- paste0("x", 1:p); v <- vscale * runif(k, 0.01, 0.2)
  y <- as.vector(0.3 + Z %*% rep_len(beta, p)) + rnorm(k, 0, sqrt(tau2)) + rnorm(k, 0, sqrt(v))
  add(id, y * yscale, v * yscale^2, round(Z, 6), note)
}
sim("sim-3mods-k12", 101, 12, 3, 0.05, c(0.3, 0, 0))
sim("sim-4mods-tau0", 102, 30, 4, 0, c(0.2, 0, -0.1, 0), note = "no heterogeneity: tau2 on the boundary in most models")
sim("sim-5mods-k25", 103, 25, 5, 0.10, c(0.4, 0, 0, -0.3, 0))
sim("sim-6mods-k60", 104, 60, 6, 0.04, c(0.15, 0.1, 0, 0, 0, -0.1))
sim("sim-8mods-k80", 105, 80, 8, 0.08, c(0.2, 0, 0.1, 0, 0, -0.2, 0, 0))
sim("sim-collinear", 106, 35, 4, 0.06, c(0.3, 0.2, 0, 0), rho = 0.9, note = "moderators correlated about 0.9")
sim("sim-large-units", 107, 28, 4, 0.05, c(0.3, 0, 0.2, 0), yscale = 1000, note = "effects in units 1000 times larger")
sim("sim-small-units", 108, 28, 4, 0.05, c(0.3, 0, 0.2, 0), yscale = 0.001, note = "effects in units 1000 times smaller")
sim("sim-null", 109, 40, 5, 0.03, 0, note = "no moderator has an effect")
sim("sim-k-small", 110, 9, 3, 0.02, c(0.5, 0, 0), note = "nine studies, three moderators")
only <- Sys.getenv("MMI_ONLY", "")
out <- list()
for (s in sets) { if (nzchar(only) && s$id != only) next
  r <- list(id = s$id, note = s$note, y = vec(s$y), v = vec(s$v), M = lapply(seq_len(ncol(s$M)), function(j) vec(s$M[, j])))
  for (m in c("ML", "REML")) r[[m]] <- one(s$y, s$v, s$M, m)
  out[[length(out) + 1]] <- r; message(s$id, " done") }
txt <- js(list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), MuMIn = "1.48.19 (CRAN source)", glmulti = "1.0.9 (coef.glmulti only)"), sets = out))
o <- Sys.getenv("ALM_OUT", ""); if (nzchar(o)) writeLines(txt, o) else cat(txt, "\n")
