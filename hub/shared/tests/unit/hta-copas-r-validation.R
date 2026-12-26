## hta-copas-r-validation.R -- reference values for the Copas selection model on
## the HTA page (AdvancedPublicationBias.copasModel, which runs shared/copas-core.js).
##
## Reference: metasens::copas() 1.5-3 on a meta::metagen() object (REML, the default).
## Uses the installed metasens if there is one; otherwise set METASENS_SRC to a
## clone of github.com/cran/metasens and its R files are sourced on top of meta.
##
##   Rscript hub/shared/tests/unit/hta-copas-r-validation.R > hta-copas-r-validation.json
##
## Writes JSON to stdout (or to the file named in COPAS_OUT).
## Stored fixture: R 4.5.1, meta 8.3-0, metafor 4.8-0, metasens 1.5-3 (sourced).
suppressMessages({ library(meta); library(metafor); library(metadat) })
if (requireNamespace("metasens", quietly = TRUE)) {
  suppressMessages(library(metasens)); msv <- as.character(packageVersion("metasens"))
} else {
  src <- Sys.getenv("METASENS_SRC"); if (src == "") stop("install metasens or set METASENS_SRC")
  for (f in list.files(file.path(src, "R"), full.names = TRUE)) source(f)
  msv <- sub("Version: *", "", grep("^Version:", readLines(file.path(src, "DESCRIPTION")), value = TRUE))
}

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
sim <- function(k, mu, tau, b) { y <- se <- numeric(0)
  while (length(y) < k) { s <- runif(1, .05, .6); x <- rnorm(1, mu, sqrt(tau^2 + s^2)); if (x / s >= 1.96 || runif(1) < b) { y <- c(y, x); se <- c(se, s) } }
  list(y = y, se = se) }
set.seed(20261217)
for (it in 1:12) sets[[sprintf("sim%02d", it)]] <- sim(sample(8:40, 1), runif(1, -0.2, 0.6), runif(1, 0, 0.4), runif(1, 0.05, 1))

out <- list(versions = list(R = R.version.string, meta = as.character(packageVersion("meta")),
                            metafor = as.character(packageVersion("metafor")), metasens = msv), cases = list())
for (nm in names(sets)) {
  y <- sets[[nm]]$y; se <- sets[[nm]]$se
  r <- tryCatch({
    m <- metagen(TE = y, seTE = se)
    nw <- 0
    cp <- withCallingHandlers(copas(m), warning = function(w) { nw <<- nw + 1; invokeRestart("muffleWarning") })
    list(TE_random = m$TE.random, seTE_random = m$seTE.random, tau = m$tau,
         TE_adjust = cp$TE.adjust, seTE_adjust = cp$seTE.adjust, lower_adjust = cp$lower.adjust, upper_adjust = cp$upper.adjust,
         tau_adjust = cp$tau.adjust, pval_rsb_adj = cp$pval.rsb.adj, N_unpubl_adj = cp$N.unpubl.adj,
         publprob = V(cp$publprob), TE_slope = V(cp$TE.slope), seTE_slope = V(cp$seTE.slope),
         lower_slope = V(cp$lower.slope), upper_slope = V(cp$upper.slope),
         pval_rsb = V(cp$pval.rsb), N_unpubl = V(cp$N.unpubl), TE_contour = V(as.vector(cp$TE.contour)), warnings = nw)
  }, error = function(e) list(error = conditionMessage(e)))
  out$cases[[length(out$cases) + 1]] <- list(data = nm, y = V(y), se = V(se), copas = r)
}
dest <- Sys.getenv("COPAS_OUT")
if (dest == "") cat(toJ(out), "\n") else writeLines(toJ(out), dest)
