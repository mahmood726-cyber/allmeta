## compare.R -- page engine (page.json from run-page.cjs) vs gsDesign and rpact over the pre-declared grid.
## Usage: Rscript compare.R <page.json> <result.json> [--plant]
## --plant shifts ONE page upper bound by +1e-3 (20x the tolerance) as a control: each count must drop by exactly 1.
## Env B7_RLIB: extra R library path. Tolerances are read from prereg.json (declared before the first run).
args <- commandArgs(trailingOnly = TRUE)
if (nzchar(Sys.getenv("B7_RLIB"))) .libPaths(c(Sys.getenv("B7_RLIB"), .libPaths()))
suppressPackageStartupMessages({ library(jsonlite); library(gsDesign); library(rpact) })
here <- dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1]))
P <- fromJSON(file.path(here, "prereg.json"), simplifyVector = FALSE)
TOL_B <- P$tolerances$bound_abs; TOL_I <- P$tolerances$inflation_abs
plant <- "--plant" %in% args
lim <- sub("^--limit=", "", grep("^--limit=", args, value = TRUE))
pg <- fromJSON(args[1], simplifyVector = FALSE)$designs
if (length(lim)) pg <- pg[seq_len(min(length(pg), as.integer(lim)))]   # control runs only: first N designs

new_acc <- function() list(n_total = 0L, n_match = 0L, mismatches = list(), max_diff = list(bound = 0, inflation = 0))
acc <- list(gsDesign = new_acc(), rpact = new_acc())
record <- function(who, id, what, page, ref, tol, planted = FALSE, kind = "bound", reason = NULL) {
  a <- acc[[who]]; a$n_total <- a$n_total + 1L
  d <- if (is.null(ref) || !is.finite(page) || !all(is.finite(ref))) NA_real_ else abs(page - ref)
  ok <- !is.na(d) && d <= tol
  if (!is.na(d)) a$max_diff[[kind]] <- max(a$max_diff[[kind]], d)
  if (ok) a$n_match <- a$n_match + 1L else
    a$mismatches[[length(a$mismatches) + 1L]] <- list(id = id, quantity = what, page = if (is.finite(page)) page else NULL,
      ref = if (is.null(ref) || !is.finite(ref)) NULL else ref, diff = if (is.na(d)) NULL else d, planted = planted, reason = reason)
  acc[[who]] <<- a
}
SFU <- list(obf = sfLDOF, pocock = sfLDPocock, landemets = sfPower, hsd = sfHSD)
for (i in seq_along(pg)) {
  d <- pg[[i]]; K <- length(d$timing); timing <- unlist(d$timing); two <- d$family == "T2"
  hasfut <- d$family %in% c("T3", "T4"); beta <- 1 - d$power
  eff <- d$efficacy; fut <- d$futility
  if (!is.null(d$error)) {   # a page refusal is a FAILED check for each quantity, never a dropped design
    nq <- K + (if (hasfut) K else 0) + 1
    for (w in c("gsDesign", "rpact")) { nq_w <- if (w == "rpact" && hasfut) nq - 1 else nq
      for (q in seq_len(nq_w)) record(w, d$id, paste0("q", q), NA_real_, NULL, TOL_B, reason = paste("page refused:", d$error)) }
    next
  }
  up <- unlist(d$upper); lo <- if (hasfut) unlist(d$lower) else NULL; infl <- d$inflation
  planted_here <- plant && i == 1L
  if (planted_here) up[1] <- up[1] + 1e-3
  alpha1 <- if (two) 0.025 else 0.025
  ## ---- gsDesign
  g <- tryCatch({
    tt <- switch(d$family, T1 = 1, T2 = 2, T3 = 3, T4 = 4)
    sfupar <- if (is.null(eff$param)) 1 else eff$param
    args_g <- list(k = K, test.type = tt, alpha = alpha1, beta = beta, timing = timing, sfu = SFU[[eff$spend]], sfupar = sfupar)
    if (hasfut) { args_g$sfl <- SFU[[fut$spend]]; args_g$sflpar <- if (is.null(fut$param)) 1 else fut$param }
    do.call(gsDesign, args_g)
  }, error = function(e) e)
  for (k in seq_len(K)) {
    record("gsDesign", d$id, paste0("upper", k), up[k], if (inherits(g, "error")) NULL else g$upper$bound[k], TOL_B,
           planted = planted_here && k == 1, reason = if (inherits(g, "error")) conditionMessage(g))
    if (hasfut) record("gsDesign", d$id, paste0("lower", k), lo[k], if (inherits(g, "error")) NULL else g$lower$bound[k], TOL_B)
  }
  record("gsDesign", d$id, "inflation", infl, if (inherits(g, "error")) NULL else g$n.I[K], TOL_I, kind = "inflation")
  ## ---- rpact
  r <- tryCatch({
    toD <- switch(eff$spend, obf = "asOF", pocock = "asP", landemets = "asKD", hsd = "asHSD")
    a <- list(kMax = K, alpha = if (two) 0.05 else 0.025, sided = if (two) 2 else 1, informationRates = timing,
              typeOfDesign = toD, beta = beta)
    if (eff$spend %in% c("landemets", "hsd")) a$gammaA <- eff$param
    if (hasfut) {
      a$typeBetaSpending <- switch(fut$spend, obf = "bsOF", hsd = "bsHSD")
      if (fut$spend == "hsd") a$gammaB <- fut$param
      a$bindingFutility <- d$family == "T3"
    }
    des <- do.call(getDesignGroupSequential, a)
    list(crit = des$criticalValues, fb = if (hasfut) des$futilityBounds else NULL,
         infl = getDesignCharacteristics(des)$inflationFactor)
  }, error = function(e) e)
  rerr <- inherits(r, "error")
  for (k in seq_len(K)) {
    record("rpact", d$id, paste0("upper", k), up[k], if (rerr) NULL else r$crit[k], TOL_B,
           planted = planted_here && k == 1, reason = if (rerr) conditionMessage(r))
    if (hasfut && k < K) record("rpact", d$id, paste0("lower", k), lo[k], if (rerr) NULL else r$fb[k], TOL_B)
  }
  record("rpact", d$id, "inflation", infl, if (rerr) NULL else r$infl, TOL_I, kind = "inflation")
}
out <- list(tolerances = list(bound_abs = TOL_B, inflation_abs = TOL_I), planted = plant,
  versions = list(R = R.version.string, gsDesign = as.character(packageVersion("gsDesign")), rpact = as.character(packageVersion("rpact"))),
  n_designs = length(pg), gsDesign = acc$gsDesign, rpact = acc$rpact)
write(toJSON(out, auto_unbox = TRUE, digits = 12, null = "null", pretty = TRUE), args[2])
for (w in c("gsDesign", "rpact")) cat(sprintf("%s: %d of %d checks within tolerance (max|diff| bound %.2e, inflation %.2e)\n", w,
  acc[[w]]$n_match, acc[[w]]$n_total, acc[[w]]$max_diff$bound, acc[[w]]$max_diff$inflation))
