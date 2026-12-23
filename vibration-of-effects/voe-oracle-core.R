# voe-oracle-core.R - independent R reimplementation of vibration of effects (VoE) for
# pairwise meta-analysis, used as the oracle for shared/vibration-of-effects.js and as the
# "Verify in R" export of the page.
#
# This is OUR OWN reimplementation of the published definitions (Patel, Burford & Ioannidis,
# J Clin Epidemiol 2015;68:1046-58; Palpacuer et al., BMC Med 2019;17:174), not the authors'
# code. Pooling: metafor::escalc() + metafor::rma(). Percentiles: quantile(type = 7), as in the
# authors' R/post_process.R::summary_vibration (github.com/chiragjp/voe).
#
# A case is list(type = "binary"|"generic", scale = "ratio"|"difference", rows = data.frame,
# tagColumns = character, cfg = list(inclusion, measures, cc, models, tau2, ci, kMin, alpha)).
# Inclusion level: list(label, type = "all"|"exclude"|"only", values = character).

voe_grid <- function(case) {
  cfg <- case$cfg; rows <- case$rows; f <- list()
  reserved <- c("measure", "correction", "analysis", "model", "tau2", "ci")
  for (fa in cfg$inclusion) {
    # as in the page: a column named like an analysis factor, or used twice, gets a name of its own
    nm <- fa$column; taken <- function(s) s %in% c(reserved, vapply(f, function(x) x$name, ""))
    if (taken(nm)) { nm <- paste0("inclusion: ", fa$column); d <- 2; while (taken(nm)) { nm <- paste0("inclusion: ", fa$column, " (", d, ")"); d <- d + 1 } }
    f[[length(f) + 1]] <- list(name = nm, column = fa$column, kind = "inclusion", levels = fa$levels)
  }
  if (case$type == "binary") {
    ms <- if (length(cfg$measures)) unlist(cfg$measures) else "OR"
    f[[length(f) + 1]] <- list(name = "measure", kind = "measure", levels = lapply(ms, function(m) list(label = m)))
    anyZero <- any(rows$ai == 0 | rows$ci == 0 | rows$ai == rows$n1i | rows$ci == rows$n2i)
    ccs <- if (length(cfg$cc)) as.character(unlist(cfg$cc)) else "0.5"
    if (anyZero) f[[length(f) + 1]] <- list(name = "correction", kind = "cc", levels = lapply(ccs, function(m) list(label = m)))
  }
  models <- if (length(cfg$models)) unlist(cfg$models) else c("FE", "RE")
  taus <- if (length(cfg$tau2)) unlist(cfg$tau2) else "REML"
  cis <- if (length(cfg$ci)) unlist(cfg$ci) else "wald"
  an <- list()
  if ("FE" %in% models) an[[length(an) + 1]] <- list(label = "FE", model = "FE", tau2 = NA, ci = "wald")
  if ("RE" %in% models) for (t in taus) for (ci in cis)
    an[[length(an) + 1]] <- list(label = paste0("RE/", t, "/", ci), model = "RE", tau2 = t, ci = ci)
  f[[length(f) + 1]] <- list(name = "analysis", kind = "analysis", levels = an)
  f
}

voe_decode <- function(f, index) {
  out <- integer(length(f)); rem <- index
  for (j in rev(seq_along(f))) { n <- length(f[[j]]$levels); out[j] <- rem %% n; rem <- rem %/% n }
  out + 1L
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
      es <- metafor::escalc(measure = spec$measure, ai = rows$ai, n1i = rows$n1i, ci = rows$ci, n2i = rows$n2i,
                            add = add, to = "only0", drop00 = FALSE)
      yi <- as.numeric(es$yi); vi <- as.numeric(es$vi)
    } else { yi <- numeric(0); vi <- numeric(0) }
  } else { yi <- rows$yi; vi <- rows$vi }
  k <- length(yi)
  res <- list(spec = spec, k = k, model = an$model, tau2Method = an$tau2, ciMethod = an$ci)
  kMin <- max(2, if (is.null(case$cfg$kMin)) 2 else case$cfg$kMin)
  test <- switch(an$ci, wald = "z", hksj = "knha", "hksj-floor" = "adhoc")
  method <- if (an$model == "FE") "FE" else an$tau2
  # naive loop record: what a plain rma() returns on this subset, with no k guard
  if (k >= 1) {
    w <- character(0)
    nf <- tryCatch(withCallingHandlers(metafor::rma(yi = yi, vi = vi, method = method, test = test),
                    warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }),
                   error = function(e) e)
    res$naive <- if (inherits(nf, "error")) list(error = conditionMessage(nf)) else
      list(estimate = as.numeric(nf$b), se = nf$se, pval = nf$pval, tau2 = nf$tau2, warnings = w)
  } else res$naive <- list(error = "no studies")
  if (k < kMin) { res$status <- "refused"; res$reason <- sprintf("k = %d < %d studies", k, kMin); return(res) }
  # Tight convergence (amendment A1): metafor's default PM uniroot tol (~1.2e-4) and REML/ML Fisher-scoring
  # threshold (1e-5) leave tau2 off the estimating-equation root by up to ~1e-3 relative.
  fit <- tryCatch(metafor::rma(yi = yi, vi = vi, method = method, test = test,
                               control = list(tol = 1e-12, threshold = 1e-12, maxiter = 1000)), error = function(e) e)
  if (inherits(fit, "error")) { res$status <- "r_error"; res$reason <- conditionMessage(fit); res$yi <- yi; res$vi <- vi; return(res) }
  # same guard as the page: a non-finite estimate or a zero SE (e.g. HKSJ with identical estimates) is refused
  zeroHK <- an$model != "FE" && test == "knha" && diff(range(yi)) <= 64 * .Machine$double.eps * max(abs(yi))   # identical up to rounding: HKSJ SE 0
  if (!is.finite(as.numeric(fit$b)) || !is.finite(fit$se) || !(fit$se > 0) || zeroHK) {
    res$status <- "refused"; res$reason <- "non-finite pooled estimate"; return(res) }
  st <- as.numeric(fit$zval)
  lnp <- if (test == "z") log(2) + pnorm(-abs(st), log.p = TRUE) else log(2) + pt(-abs(st), df = k - 1, log.p = TRUE)
  res$status <- "fit"; res$estimate <- as.numeric(fit$b); res$se <- fit$se; res$ciLo <- fit$ci.lb; res$ciHi <- fit$ci.ub
  res$tau2 <- fit$tau2; res$p <- exp(lnp); res$pval_rma <- fit$pval; res$mlog10p <- -lnp / log(10)
  res
}

voe_summary <- function(est, p, scale, alpha, ml = -log10(p)) {
  n <- length(est); if (n == 0) return(NULL)
  q <- function(x, pr) as.numeric(quantile(x, pr, type = 7, names = FALSE))
  # log10 of the type-7 quantile of p, from log10 p: finite when p underflows to 0 (Codex #792)
  lq <- function(l, pr) {
    l <- sort(l); m <- length(l); if (m == 1) return(l[1])
    h <- (m - 1) * pr; lo <- floor(h); hi <- min(lo + 1, m - 1); w <- h - lo; a <- l[lo + 1]; b <- l[hi + 1]
    if (w == 0 || a == b) a else b + log10(w + (1 - w) * 10^(a - b))
  }
  P1 <- q(est, .01); P50 <- q(est, .5); P99 <- q(est, .99); ratio <- scale == "ratio"
  sig <- p < alpha
  list(n = n, P1 = P1, P50 = P50, P99 = P99,
       P1bt = if (ratio) exp(P1) else P1, P50bt = if (ratio) exp(P50) else P50, P99bt = if (ratio) exp(P99) else P99,
       ROR = if (ratio) exp(P99 - P1) else NULL, range = P99 - P1,
       p01 = q(p, .01), p50 = q(p, .5), p99 = q(p, .99),
       RP = lq(-ml, .99) - lq(-ml, .01), RP_text = q(ml, .99) - q(ml, .01),
       mlog10p_P1 = q(ml, .01), mlog10p_P50 = q(ml, .5), mlog10p_P99 = q(ml, .99),
       janus = P1 < 0 && P99 > 0,
       shareSig = mean(sig), shareBelow = mean(est < 0), shareAbove = mean(est > 0), shareAt = mean(est == 0),
       shareSigBelow = mean(sig & est < 0), shareSigAbove = mean(sig & est > 0))
}

voe_contrib <- function(f, specs, scale, alpha) {
  q <- function(x, pr) if (length(x)) as.numeric(quantile(x, pr, type = 7, names = FALSE)) else NULL
  one <- function(name, levelOf, labels) {
    lv <- lapply(labels, function(lab) {
      sub <- Filter(function(s) identical(levelOf(s), lab), specs)
      fits <- Filter(function(s) s$status == "fit", sub)
      est <- vapply(fits, function(s) s$estimate, 0); p <- vapply(fits, function(s) s$p, 0)
      med <- q(est, .5)
      list(level = lab, n = length(sub), nFit = length(fits), median = med, P1 = q(est, .01), P99 = q(est, .99),
           shareSig = if (length(fits)) mean(p < alpha) else NULL, shareBelow = if (length(fits)) mean(est < 0) else NULL)
    })
    meds <- unlist(lapply(lv, function(x) x$median))
    list(factor = name, levels = lv, spread = if (length(meds)) max(meds) - min(meds) else NULL)
  }
  out <- list()
  for (fa in f) if (fa$kind != "analysis") {
    nm <- fa$name
    out[[length(out) + 1]] <- one(nm, function(s) s$spec[[nm]], vapply(fa$levels, function(l) l$label, ""))
  }
  an <- f[[length(f)]]$levels
  models <- unique(vapply(an, function(l) l$model, ""))
  if (length(models) > 1) out[[length(out) + 1]] <- one("model", function(s) s$model, models)
  re <- Filter(function(l) l$model == "RE", an)
  taus <- unique(vapply(re, function(l) l$tau2, "")); cis <- unique(vapply(re, function(l) l$ci, ""))
  if (length(taus) > 1) out[[length(out) + 1]] <- one("tau2", function(s) if (s$model == "RE") s$tau2Method else NA, taus)
  if (length(cis) > 1) out[[length(out) + 1]] <- one("ci", function(s) if (s$model == "RE") s$ciMethod else NA, cis)
  out
}

voe_run <- function(case) {
  f <- voe_grid(case)
  size <- prod(vapply(f, function(x) length(x$levels), 1L))
  specs <- lapply(seq_len(size) - 1, function(ix) { s <- voe_fit_one(case, f, voe_decode(f, ix)); s$index <- ix; s })
  fits <- Filter(function(s) s$status == "fit", specs)
  est <- vapply(fits, function(s) s$estimate, 0); p <- vapply(fits, function(s) s$p, 0)
  ml <- vapply(fits, function(s) s$mlog10p, 0)
  alpha <- if (is.null(case$cfg$alpha)) 0.05 else case$cfg$alpha
  scale <- if (case$type == "binary") "ratio" else case$scale
  list(size = size, factors = vapply(f, function(x) x$name, ""), specs = specs,
       nFit = length(fits), nRefused = sum(vapply(specs, function(s) s$status == "refused", TRUE)),
       nRError = sum(vapply(specs, function(s) s$status == "r_error", TRUE)),
       summary = voe_summary(est, p, scale, alpha, ml), contributions = voe_contrib(f, specs, scale, alpha))
}
