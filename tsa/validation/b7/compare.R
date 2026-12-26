## compare.R -- sequential boundaries vs RTSA, ldbounds, gsDesign; cumulative pooling and RIS vs metafor.
## Usage: Rscript compare.R <page.json> <result.json> [--plant]
args <- commandArgs(trailingOnly = TRUE)
if (nzchar(Sys.getenv("B7_RLIB"))) .libPaths(c(Sys.getenv("B7_RLIB"), .libPaths()))
suppressPackageStartupMessages({ library(jsonlite); library(RTSA); library(ldbounds); library(gsDesign); library(metafor) })
here <- dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1]))
P <- fromJSON(file.path(here, "prereg.json"), simplifyVector = FALSE); plant <- "--plant" %in% args
pg <- fromJSON(args[1], simplifyVector = FALSE)
mk <- function() list(n_total = 0L, n_match = 0L, max_diff = 0, mismatches = list())
acc <- list(RTSA = mk(), ldbounds = mk(), gsDesign = mk(), metafor = mk(), RTSA_perside = mk(), ldbounds_perside = mk(), gsDesign_perside = mk())
rec <- function(w, id, what, page, ref, tol, rel = FALSE, planted = FALSE, reason = NULL) {
  a <- acc[[w]]; a$n_total <- a$n_total + 1L; num <- function(x) !is.null(x) && length(x) == 1 && is.numeric(x) && is.finite(x)
  ok <- FALSE; d <- NA_real_
  if (num(page) && num(ref)) { d <- abs(page - ref); ok <- d <= tol * (if (rel) max(1, abs(ref)) else 1); a$max_diff <- max(a$max_diff, d) }
  if (ok) a$n_match <- a$n_match + 1L else a$mismatches[[length(a$mismatches) + 1L]] <- list(id = id, quantity = what,
    page = if (num(page)) page else NULL, ref = if (num(ref)) ref else NULL, diff = if (is.na(d)) NULL else d, planted = planted, reason = reason)
  acc[[w]] <<- a
}
TB <- P$boundaries$tolerance_abs; first <- TRUE
for (cs in pg$boundaries) {
  t <- unlist(cs$t); K <- length(t); a <- cs$alpha; sd <- cs$sided; pof <- cs$family == "OBF"
  why <- if (!is.null(cs$error)) paste("page refused:", cs$error)
  getv <- function(pp) if (is.null(pp)) rep(NA_real_, K) else sapply(pp, function(x) if (is.null(x)) NA_real_ else x)
  pgv <- getv(cs$page); pgv2 <- getv(cs$page_perside)
  rt <- tryCatch(RTSA::boundaries(timing = t, alpha = a, side = sd, es_alpha = if (pof) "esOF" else "esPoc")$alpha_ubound, error = function(e) e)
  ld <- tryCatch(if (sd == 2) ldBounds(t = t, iuse = c(if (pof) 1 else 2, if (pof) 1 else 2), alpha = c(a / 2, a / 2), sides = 2)$upper.bounds
                 else ldBounds(t = t, iuse = if (pof) 1 else 2, alpha = a, sides = 1)$upper.bounds, error = function(e) e)
  gs <- tryCatch(gsDesign(k = K, test.type = if (sd == 2) 2 else 1, alpha = if (sd == 2) a / 2 else a, timing = t, sfu = if (pof) sfLDOF else sfLDPocock)$upper$bound, error = function(e) e)
  for (k in 1:K) {
    pl <- plant && first && k == 1; first <- FALSE; pv <- pgv[k]; if (pl) pv <- pv + 1e-3
    for (nm in c("RTSA", "ldbounds", "gsDesign")) { r <- get(c(RTSA = "rt", ldbounds = "ld", gsDesign = "gs")[[nm]])
      bad <- inherits(r, "error"); rr <- if (bad || length(r) < k) NULL else r[k]; rs <- if (!is.null(why)) why else if (bad) conditionMessage(r)
      rec(nm, cs$id, paste0("look", k), pv, rr, TB[[nm]], planted = pl, reason = rs)
      rec(paste0(nm, "_perside"), cs$id, paste0("look", k), pgv2[k], rr, TB[[nm]], reason = rs) }
  }
}
TC <- P$cumulative$tolerance_rel
for (cs in pg$cumulative) {
  y <- sapply(cs$studies, function(s) s$est); se <- sapply(cs$studies, function(s) s$se); n <- length(y); why <- if (!is.null(cs$error)) paste("page refused:", cs$error)
  for (model in c("FE", "DL")) {
    pc <- cs$page[[model]]
    for (k in 1:n) {
      f <- tryCatch(rma(y[1:k], sei = se[1:k], method = model), error = function(e) e); bad <- inherits(f, "error")
      pk <- if (is.null(pc)) NULL else pc$cumulative[[k]]
      g <- function(x) if (is.null(pk) || is.null(pk[[x]])) NA_real_ else pk[[x]]
      rec("metafor", cs$id, sprintf("%s.k%d.mu", model, k), g("cumMu"), if (bad) NULL else as.numeric(f$beta), TC, rel = TRUE, reason = why)
      rec("metafor", cs$id, sprintf("%s.k%d.se", model, k), g("cumSE"), if (bad) NULL else f$se, TC, rel = TRUE, reason = why)
      rec("metafor", cs$id, sprintf("%s.k%d.z", model, k), g("z"), if (bad) NULL else f$zval, TC, rel = TRUE, reason = why)
      if (model == "DL") rec("metafor", cs$id, sprintf("DL.k%d.tau2", k), g("tau2"), if (bad) NULL else f$tau2, TC, rel = TRUE, reason = why)
    }
    f <- tryCatch(rma(y, sei = se, method = model), error = function(e) e); bad <- inherits(f, "error")
    za <- qnorm(1 - cs$alpha / 2); zb <- qnorm(cs$power)
    D2 <- if (bad) NA else { fe <- rma(y, sei = se, method = "FE"); 1 - fe$se^2 / f$se^2 }
    ris <- (za + zb)^2 / cs$delta^2 * (if (model == "DL") 1 / (1 - D2) else cs$D)
    rec("metafor", cs$id, paste0(model, ".RIS"), if (is.null(pc)) NA_real_ else pc$ris, if (bad) NULL else ris, TC, rel = TRUE, reason = why)
  }
}
out <- list(planted = plant, tolerances = list(boundaries = TB, cumulative_rel = TC),
  versions = list(R = R.version.string, RTSA = as.character(packageVersion("RTSA")), ldbounds = as.character(packageVersion("ldbounds")),
                  gsDesign = as.character(packageVersion("gsDesign")), metafor = as.character(packageVersion("metafor"))))
out <- c(out, acc); write(toJSON(out, auto_unbox = TRUE, digits = 12, null = "null", pretty = TRUE), args[2])
for (w in names(acc)) cat(sprintf("%s: %d of %d (max|diff| %.2e)\n", w, acc[[w]]$n_match, acc[[w]]$n_total, acc[[w]]$max_diff))
