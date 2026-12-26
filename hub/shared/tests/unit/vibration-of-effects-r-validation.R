# Wider R check of shared/vibration-of-effects.js: every specification of 14 new datasets against metafor.
#
# The app's own oracle (vibration-of-effects/tests/oracle.R) covers 7 cases / 749 fitted specifications at an absolute
# tolerance of 1e-6. This script reuses the same independent R definition (vibration-of-effects/voe-oracle-core.R:
# the specification grid, quantile(type = 7) percentiles and per-level summaries; metafor::escalc + metafor::rma per
# specification, with the REML / ML tau2 checked against the exact likelihood optimum, see below) on a new, seeded corpus
# built to reach what that corpus does not: all six tau2 estimators x all three CI methods together, both effect
# measures x all four zero-cell rules on data with single-zero, double-zero and all-event arms, tags with missing
# values under both `exclude` and `only`, levels that leave k = 0, 1 or 2 studies, homogeneous data (tau2 = 0),
# extreme heterogeneity, and effects on very small and very large scales. The node test compares at 1e-8.
#
# Needs metafor. Run from the repository root; prints JSON to stdout:
#   Rscript hub/shared/tests/unit/vibration-of-effects-r-validation.R > hub/shared/tests/unit/vibration-of-effects-r-validation.json
suppressMessages(library(metafor))
core <- if (exists(".VOE_CORE")) .VOE_CORE else "vibration-of-effects/voe-oracle-core.R"
source(core)
# ---- reference fit of one specification -------------------------------------------------------------------------
# voe_fit_one of the core is replaced here by a version that (1) does not also record the default-control rma() fit
# used by the app's "beats R" tests, (2) fits in standardised units, and (3) does not take metafor's REML / ML tau2 on
# trust: the (restricted) log-likelihood is maximised exactly (every local maximum found on a fine grid is refined to
# a root of the exact score by uniroot at 1e-15; tau2 = 0 is a candidate) and the reference is rma(tau2 = that
# optimum), so the estimate, SE, CI and test are still metafor's; likewise the Paule-Mandel tau2 is the exact root of
# its estimating equation. `ref` records whether rma()'s own iteration agreed
# ("rma agrees"), stopped at a lower likelihood, or did not converge; `ll_gain_over_rma` and `rma_tau2` say by how much.
ll_tau <- function(t, y, v, reml) { w <- 1 / (v + t); mu <- sum(w * y) / sum(w); -0.5 * (sum(log(v + t)) + (if (reml) log(sum(w)) else 0) + sum(w * (y - mu)^2)) }
sc_tau <- function(t, y, v, reml) { w <- 1 / (v + t); mu <- sum(w * y) / sum(w); -0.5 * (sum(w) - (if (reml) sum(w^2) / sum(w) else 0) - sum(w^2 * (y - mu)^2)) }
exact_tau2 <- function(y, v, reml) {
  g <- c(0, median(v) * 10^seq(-10, 6, by = 0.05)); l <- vapply(g, ll_tau, 0, y = y, v = v, reml = reml)
  cand <- 0
  for (i in 2:(length(g) - 1)) if (l[i] >= l[i - 1] && l[i] >= l[i + 1]) {
    lo <- g[i - 1]; hi <- g[i + 1]
    if (sc_tau(lo, y, v, reml) > 0 && sc_tau(hi, y, v, reml) < 0) cand <- c(cand, uniroot(sc_tau, c(lo, hi), y = y, v = v, reml = reml, tol = 1e-15 * hi)$root)
  }
  cand[which.max(vapply(cand, ll_tau, 0, y = y, v = v, reml = reml))]
}
voe_fit_one <- function(case, f, lv) {
  rows <- case$rows; spec <- list()
  for (j in seq_along(f)) {
    fa <- f[[j]]; l <- fa$levels[[lv[j]]]; spec[[fa$name]] <- l$label
    if (fa$kind == "inclusion" && l$type != "all") {
      tag <- as.character(rows[[fa$column]]); vals <- unlist(l$values)
      keep <- if (l$type == "exclude") is.na(tag) | !(tag %in% vals) else !is.na(tag) & tag %in% vals
      rows <- rows[keep, , drop = FALSE]
    }
  }
  an <- f[[length(f)]]$levels[[lv[length(f)]]]
  if (case$type == "binary") {
    cc <- if (is.null(spec$correction)) "0.5" else spec$correction
    z <- rows$ai == 0 | rows$ci == 0 | rows$ai == rows$n1i | rows$ci == rows$n2i
    if (cc == "drop") { rows <- rows[!z, , drop = FALSE]; add <- 0 } else add <- as.numeric(cc)
    if (nrow(rows) > 0) {
      es <- metafor::escalc(measure = spec$measure, ai = rows$ai, n1i = rows$n1i, ci = rows$ci, n2i = rows$n2i, add = add, to = "only0", drop00 = FALSE)
      yi <- as.numeric(es$yi); vi <- as.numeric(es$vi)
    } else { yi <- numeric(0); vi <- numeric(0) }
  } else { yi <- rows$yi; vi <- rows$vi }
  k <- length(yi); res <- list(k = k, spec = spec, model = an$model, tau2Method = an$tau2, ciMethod = an$ci)
  if (k < 2) { res$status <- "refused"; res$reason <- sprintf("k = %d < 2 studies", k); return(res) }
  test <- switch(an$ci, wald = "z", hksj = "knha", "hksj-floor" = "adhoc"); method <- if (an$model == "FE") "FE" else an$tau2
  # Fit in standardised units, y / s and v / s^2 with s = sqrt(median v): rma()'s convergence thresholds are absolute,
  # so on a small scale they are loose and on a large scale they cannot be met. Results are mapped back.
  ctl <- list(tol = 1e-12, threshold = 1e-12, maxiter = 1000); s <- sqrt(median(vi)); y <- yi / s; v <- vi / s^2; ref <- "rma"
  fit <- tryCatch(suppressWarnings(metafor::rma(yi = y, vi = v, method = method, test = test, control = ctl)), error = function(e) NULL)
  if (method %in% c("REML", "ML")) {
    reml <- method == "REML"; tx <- exact_tau2(y, v, reml)
    gain <- if (is.null(fit)) NA else ll_tau(tx, y, v, reml) - ll_tau(fit$tau2, y, v, reml)
    res$ll_gain_over_rma <- gain; res$rma_tau2 <- if (is.null(fit)) NA else fit$tau2 * s^2
    ref <- if (is.null(fit)) "exact optimum (rma did not converge)" else if (gain > 1e-10) "exact optimum (rma stopped at a lower likelihood)" else "exact optimum (rma agrees)"
    fit <- metafor::rma(yi = y, vi = v, tau2 = tx, test = test)
  }
  if (method == "PM") {      # Paule-Mandel: the exact root of generalised Q(tau2) = k - 1 (Q is decreasing in tau2)
    qf <- function(t) { w <- 1 / (v + t); sum(w * (y - sum(w * y) / sum(w))^2) - (k - 1) }
    tx <- if (qf(0) <= 0) 0 else { hi <- max(v); while (qf(hi) > 0) hi <- hi * 4; uniroot(qf, c(0, hi), tol = 1e-15 * hi)$root }
    res$rma_tau2 <- if (is.null(fit)) NA else fit$tau2 * s^2
    ref <- if (is.null(fit)) "exact root (rma did not converge)" else if (abs(fit$tau2 - tx) > 1e-7 * max(tx, median(v))) "exact root (rma stopped elsewhere)" else "exact root (rma agrees)"
    fit <- metafor::rma(yi = y, vi = v, tau2 = tx, test = test)
  }
  if (is.null(fit)) { res$status <- "r_error"; res$reason <- "rma did not converge"; return(res) }
  zeroHK <- an$model != "FE" && test == "knha" && diff(range(yi)) <= 64 * .Machine$double.eps * max(abs(yi))   # identical up to rounding: HKSJ SE 0
  if (!is.finite(as.numeric(fit$b)) || !is.finite(fit$se) || !(fit$se > 0) || zeroHK) { res$status <- "refused"; res$reason <- "non-finite pooled estimate"; return(res) }
  st <- as.numeric(fit$zval)
  lnp <- if (test == "z") log(2) + pnorm(-abs(st), log.p = TRUE) else log(2) + pt(-abs(st), df = k - 1, log.p = TRUE)
  res$status <- "fit"; res$ref <- ref; res$estimate <- as.numeric(fit$b) * s; res$se <- fit$se * s; res$ciLo <- fit$ci.lb * s; res$ciHi <- fit$ci.ub * s
  res$tau2 <- fit$tau2 * s^2; res$p <- exp(lnp); res$mlog10p <- -lnp / log(10)
  res
}

L <- function(label, type = "all", values = character(0)) list(label = label, type = type, values = values)
ex <- function(...) { v <- c(...); L(paste("exclude", paste(v, collapse = ",")), "exclude", v) }
on <- function(...) { v <- c(...); L(paste("only", paste(v, collapse = ",")), "only", v) }
TAU <- c("REML", "PM", "DL", "ML", "SJ", "HE"); CI <- c("wald", "hksj", "hksj-floor")

set.seed(20261215)
tags <- function(k, miss) {
  a <- sample(c("x", "y", "z"), k, TRUE, prob = c(.5, .3, .2)); b <- sample(c("lo", "hi"), k, TRUE)
  if (miss) { a[sample(k, max(1, k %/% 6))] <- NA; b[sample(k, max(1, k %/% 8))] <- NA }
  list(a = a, b = b)
}
incl <- function(i) list(list(column = "a", levels = if (i %% 2) list(L("all"), ex("z"), on("x")) else list(L("all"), on("x", "y"), ex("x", "y"), on("q"))),
                         list(column = "b", levels = if (i %% 3 == 0) list(L("all"), ex("lo"), on("lo")) else list(L("all"), ex("lo"))))
cases <- list()
for (i in 1:6) {      # two-by-two tables
  k <- c(3, 5, 8, 12, 20, 30)[i]; t <- tags(k, i %% 3 == 0)
  n1 <- round(runif(k, 8, c(60, 400, 3000)[1 + i %% 3])); n2 <- round(n1 * runif(k, 0.5, 2))
  base <- c(0.01, 0.05, 0.2, 0.6, 0.95)[1 + i %% 5]; lor <- rnorm(k, c(-0.6, 0, 0.5)[1 + i %% 3], c(0, 0.3, 1)[1 + (i %/% 2) %% 3])
  ci <- rbinom(k, n2, base); ai <- rbinom(k, n1, plogis(qlogis(base) + lor))
  if (i %% 4 == 0) { ai[1] <- 0; ci[1] <- 0 }          # double-zero study
  if (i %% 4 == 1) { ai[2] <- n1[2] }                  # all-event arm
  if (i %% 4 == 2) { ci[1] <- 0 }                      # single zero
  if (i %% 4 == 3) { ai[1] <- 0; ci[2] <- n2[2] }      # zero in one study, all-event arm in another
  cases[[sprintf("B%02d", i)]] <- list(type = "binary", scale = "ratio",
    rows = data.frame(study = paste0("b", i, "_", 1:k), ai = ai, n1i = n1, ci = ci, n2i = n2, a = t$a, b = t$b, stringsAsFactors = FALSE),
    cfg = list(inclusion = incl(i)[if (i %% 2) 1:2 else 1], measures = c("OR", "RR"), cc = if (i %% 2) c("0.5", "drop") else c("0.25", "0.1", "0.5"),
               models = c("FE", "RE"), tau2 = TAU, ci = CI, kMin = 2, alpha = 0.05))
}
for (i in 1:8) {      # effects with variances
  k <- c(2, 4, 6, 10, 18, 40, 7, 9)[i]; t <- tags(k, i %% 3 == 1)
  unit <- c(1, 1, 1e-4, 1, 1e3, 1, 1, 1)[i]; het <- c(0, 0.02, 0.3, 2)[1 + i %% 4]
  vi <- runif(k, 0.005, 0.3) * c(1, 1, 30)[sample(3, k, TRUE)]; yi <- rnorm(k, c(-0.2, 0, 0.3)[1 + i %% 3], sqrt(vi + het))
  if (i == 7) yi <- rep(0.25, k)                       # identical estimates: HKSJ has SE 0 and must be refused
  if (i == 8) yi <- yi - mean(yi)                      # estimates centred at the null
  cases[[sprintf("G%02d", i)]] <- list(type = "generic", scale = if (i %% 2) "ratio" else "difference",
    rows = data.frame(study = paste0("g", i, "_", 1:k), yi = yi * unit, vi = vi * unit^2, a = t$a, b = t$b, stringsAsFactors = FALSE),
    cfg = list(inclusion = incl(i), models = c("FE", "RE"), tau2 = TAU, ci = CI, kMin = 2, alpha = if (i == 5) 0.01 else 0.05))
}

js <- function(x) {
  if (is.null(x)) return("null")
  if (is.data.frame(x)) return(paste0("[", paste(sapply(seq_len(nrow(x)), function(i) js(as.list(x[i, , drop = FALSE]))), collapse = ","), "]"))
  if (is.list(x)) { if (is.null(names(x))) return(paste0("[", paste(sapply(x, js), collapse = ","), "]"))
    return(paste0("{", paste(sprintf("\"%s\":%s", names(x), sapply(x, js)), collapse = ","), "}")) }
  f <- function(v) if (is.na(v)) "null" else if (is.character(v)) paste0("\"", v, "\"") else if (is.logical(v)) tolower(as.character(v)) else if (!is.finite(v)) "null" else sprintf("%.17g", v)
  if (length(x) == 1) f(x) else paste0("[", paste(sapply(x, f), collapse = ","), "]")
}
sel <- if (exists(".VOE_CHUNK")) seq(.VOE_CHUNK[1], length(cases), by = .VOE_CHUNK[2]) else seq_along(cases)
if (!exists(".VOE_CHUNK")) cat("{\"meta\":{\"R\":\"", R.version.string, "\",\"metafor\":\"", as.character(packageVersion("metafor")), "\",\"seed\":20261215},\n\"cases\":{\n", sep = "")
for (j in sel) {
  if (exists(".NP_OUT") && file.exists(sprintf("%s/%03d.json", .NP_OUT, j))) next
  id <- names(cases)[j]; cs <- cases[[j]]; r <- voe_run(cs)
  # keep what the node test compares (the specification is identified by its index in the grid)
  r$specs <- lapply(r$specs, function(s) s[intersect(c("index", "status", "reason", "k", "ref", "ll_gain_over_rma", "rma_tau2", "estimate", "se", "ciLo", "ciHi", "tau2", "mlog10p"), names(s))])
  line <- paste0("\"", id, "\":", js(list(id = id, type = cs$type, scale = cs$scale, rows = cs$rows, cfg = cs$cfg, result = r)))
  if (exists(".NP_OUT")) writeLines(line, sprintf("%s/%03d.json", .NP_OUT, j)) else cat(line, if (j != sel[length(sel)]) "," else "", "\n", sep = "")
}
if (!exists(".VOE_CHUNK")) cat("}}\n")
