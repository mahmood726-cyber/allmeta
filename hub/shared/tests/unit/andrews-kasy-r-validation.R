## andrews-kasy-r-validation.R -- reference values for shared/andrews-kasy.js
## (the Andrews-Kasy model on the HTA page, publication-bias panel).
##
## References, all run here:
##   1. The authors' own code, github.com/maxkasy/MetaStudiesApp
##      (metastudies_estimation(), model = "normal"; licence CC BY-NC-SA 4.0, so
##      it is NOT copied into this repository: clone it and point AK_SRC at it).
##      Commit used for the stored fixture: 34ef39aa1a1b6561c15cfbbe251280342ee9f83d.
##   2. metafor::selmodel(type = "stepfun")   -- asymmetric cutoffs only
##   3. weightr::weightfunct() 2.0.2          -- asymmetric cutoffs only
##      (source files; WEIGHTR_SRC points at a clone of github.com/cran/weightr)
##
##   AK_SRC=/path/MetaStudiesApp WEIGHTR_SRC=/path/weightr \
##     Rscript hub/shared/tests/unit/andrews-kasy-r-validation.R > andrews-kasy-r-validation.json
##
## Self-contained apart from metafor and metadat; writes JSON to stdout (or to
## the file named in AK_OUT). Stored fixture: R 4.5.1, metafor 4.8-0.
suppressMessages({ library(metafor); library(metadat) })
ak_src <- Sys.getenv("AK_SRC"); wr_src <- Sys.getenv("WEIGHTR_SRC")
if (ak_src == "" || wr_src == "") stop("set AK_SRC and WEIGHTR_SRC (see the header of this file)")
owd <- getwd(); setwd(ak_src); source("metastudiesfunctions.r"); setwd(owd)
for (f in c("misc.func.hidden.R", "weightfunct.R")) source(file.path(wr_src, "R", f))

toJ <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (is.null(names(x))) return(paste0("[", paste(vapply(x, toJ, ""), collapse = ","), "]"))
    return(paste0("{", paste(sprintf("%s:%s", vapply(names(x), function(n) encodeString(n, quote = '"'), ""), vapply(x, toJ, "")), collapse = ","), "}"))
  }
  f <- function(v) { if (is.character(v)) encodeString(v, quote = '"') else if (is.logical(v)) { if (is.na(v)) "null" else if (v) "true" else "false" } else if (!is.finite(v)) "null" else sprintf("%.17g", v) }
  if (length(x) == 1 && is.null(attr(x, "vec"))) return(f(x))
  paste0("[", paste(vapply(as.vector(x), f, ""), collapse = ","), "]")
}
V <- function(x) { attr(x, "vec") <- TRUE; x }

sets <- list()
add <- function(name, yi, vi) { ok <- is.finite(yi) & is.finite(vi) & vi > 0; sets[[name]] <<- list(y = as.numeric(yi[ok]), se = sqrt(as.numeric(vi[ok]))) }
d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); add("bcg", d$yi, d$vi)
add("hackshaw1998", dat.hackshaw1998$yi, dat.hackshaw1998$vi)
add("baskerville2012", dat.baskerville2012$smd, dat.baskerville2012$se^2)
add("bangertdrowns2004", dat.bangertdrowns2004$yi, dat.bangertdrowns2004$vi)
add("lehmann2018", dat.lehmann2018$yi, dat.lehmann2018$vi)
d <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.molloy2014); add("molloy2014", d$yi, d$vi)
d <- escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.egger2001); add("egger2001", d$yi, d$vi)
add("raudenbush1985", dat.raudenbush1985$yi, dat.raudenbush1985$vi)

## the eight studies of HTA/tests/engine/frontierMeta.test.js
sets$hta_unit <- list(y = c(0.5, 0.3, 0.8, 0.1, 0.6, 0.45, 0.35, 0.55), se = c(0.15, 0.20, 0.10, 0.25, 0.12, 0.18, 0.22, 0.14))

## simulated meta-analyses with selection on two-sided significance at 5%
sim <- function(k, mu, tau, b) { y <- se <- numeric(0)
  while (length(y) < k) { s <- runif(1, .05, .6); x <- rnorm(1, mu, sqrt(tau^2 + s^2)); if (abs(x / s) >= 1.96 || runif(1) < b) { y <- c(y, x); se <- c(se, s) } }
  list(y = y, se = se) }
set.seed(20261217)
sets$sim_a <- sim(40, 0.2, 0.2, 0.2); sets$sim_b <- sim(80, 0, 0.3, 0.1); sets$sim_c <- sim(25, 0.4, 0.1, 0.5); sets$sim_d <- sim(150, 0.1, 0.15, 0.3)
set.seed(424242)
for (it in 1:60) sets[[sprintf("probe%02d", it)]] <- sim(sample(8:40, 1), runif(1, -0.3, 0.6), runif(1, 0, 0.4), runif(1, 0.02, 1))

specs <- list(sym196 = list(sym = TRUE, cut = 1.96), sym_two = list(sym = TRUE, cut = c(1.645, 1.96)),
              asym = list(sym = FALSE, cut = c(-1.96, 0, 1.96)), asym1 = list(sym = FALSE, cut = 1.96))

ak_fit <- function(X, s, cut, sym) {
  nw <- 0
  tryCatch({
    e <- withCallingHandlers(metastudies_estimation(X, s, cut, sym, model = "normal"),
                             warning = function(w) { nw <<- nw + 1; invokeRestart("muffleWarning") })
    Tp <- Tpowers_fun(X / s, cut, sym)
    LLH <- function(Psi) VariationVarianceLogLikelihood(Psi[1], Psi[2], c(Psi[-c(1, 2)], 1), cut, sym, X, s, Tp)
    ll <- suppressWarnings(-LLH(e$Psihat)$LLH)
    ## the authors' own variance function with a larger step: their default step
    ## of 1e-6 leaves rounding error of about 1e-16 * |logLik| / 1e-12 in every
    ## entry of the information matrix
    se4 <- tryCatch(suppressWarnings(sqrt(diag(RobustVariance(1e-4, length(X), e$Psihat, LLH, seq_along(X))))),
                    error = function(e) rep(NA_real_, length(cut) + 2))
    list(psi = V(e$Psihat), se = V(e$SE), se_step1e4 = V(se4), logLik = ll, warnings = nw)
  }, error = function(e) list(error = conditionMessage(e), warnings = nw))
}

out <- list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
                            metadat = as.character(packageVersion("metadat")), weightr = "2.0.2",
                            MetaStudiesApp = "34ef39aa1a1b6561c15cfbbe251280342ee9f83d"), cases = list())
for (nm in names(sets)) for (sp in names(specs)) {
  if (grepl("^probe", nm) && sp %in% c("sym_two", "asym1")) next
  X <- sets[[nm]]$y; s <- sets[[nm]]$se; S <- specs[[sp]]
  cs <- list(data = nm, spec = sp, y = V(X), se = V(s), cutoffs = V(S$cut), symmetric = S$sym, ak = ak_fit(X, s, S$cut, S$sym))
  if (!S$sym && !grepl("^probe", nm)) {
    steps <- sort(pnorm(S$cut, lower.tail = FALSE))
    cs$steps <- V(steps)
    cs$selmodel <- tryCatch({ m <- rma(X, s^2, method = "ML"); sm <- suppressWarnings(selmodel(m, type = "stepfun", steps = steps))
      list(mu = as.numeric(sm$beta), se = sm$se, tau2 = sm$tau2, delta = V(sm$delta), se_delta = V(sm$se.delta),
           logLik = as.numeric(logLik(sm)), LRT = sm$LRT, LRTp = sm$LRTp) },
      error = function(e) list(error = conditionMessage(e)))
    cs$weightr <- tryCatch({ w <- suppressWarnings(weightfunct(X, s^2, steps = c(steps, 1))); p <- w[[2]]$par
      ## weightr's objective omits the constant -k/2 log(2 pi)
      list(tau2 = p[1], mu = p[2], weights = V(p[-(1:2)]), logLik = -w[[2]]$value - length(X) * log(2 * pi) / 2) },
      error = function(e) list(error = conditionMessage(e)))
  }
  out$cases[[length(out$cases) + 1]] <- cs
}
dest <- Sys.getenv("AK_OUT")
if (dest == "") cat(toJ(out), "\n") else writeLines(toJ(out), dest)
