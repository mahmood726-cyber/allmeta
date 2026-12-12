# Spec-collapse multiverse (36 specifications) - independent R check of the allmeta spec-collapse page.
# Generated from the page's CURRENT studies and weight scheme. Needs: metafor.
TOL <- 1e-6   # absolute; the page displays 3 decimals (half a unit = 5e-4), so this is tighter
cat(R.version.string, "\n")
tryCatch({
suppressPackageStartupMessages(library(metafor))
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")

dat <- data.frame(label = c("S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"),
  yi = c(-0.25, -0.15, -0.4, 0, -0.3, -0.05, -0.45, -0.12),
  sei = c(0.22, 0.2, 0.3, 0.18, 0.26, 0.17, 0.33, 0.19), stringsAsFactors = FALSE)
scheme <- "uniform"   # weighted-likelihood weights: uniform | reml_only | hksj_only

# page values (full precision, as computed by the page), in the page's spec order
page_spec <- data.frame(
  est = c("DL", "DL", "DL", "DL", "DL", "DL", "DL", "DL", "DL", "DL", "DL", "DL", "PM", "PM", "PM", "PM", "PM", "PM", "PM", "PM", "PM", "PM", "PM", "PM", "REML", "REML", "REML", "REML", "REML", "REML", "REML", "REML", "REML", "REML", "REML", "REML"),
  ci  = c("z", "z", "z", "z", "z", "z", "HKSJ", "HKSJ", "HKSJ", "HKSJ", "HKSJ", "HKSJ", "z", "z", "z", "z", "z", "z", "HKSJ", "HKSJ", "HKSJ", "HKSJ", "HKSJ", "HKSJ", "z", "z", "z", "z", "z", "z", "HKSJ", "HKSJ", "HKSJ", "HKSJ", "HKSJ", "HKSJ"),
  out = c("none", "none", "drop-resid", "drop-resid", "drop-imprecise", "drop-imprecise", "none", "none", "drop-resid", "drop-resid", "drop-imprecise", "drop-imprecise", "none", "none", "drop-resid", "drop-resid", "drop-imprecise", "drop-imprecise", "none", "none", "drop-resid", "drop-resid", "drop-imprecise", "drop-imprecise", "none", "none", "drop-resid", "drop-resid", "drop-imprecise", "drop-imprecise", "none", "none", "drop-resid", "drop-resid", "drop-imprecise", "drop-imprecise"),
  tf  = c(FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE, FALSE, TRUE),
  k   = c(8, 11, 7, 9, 7, 9, 8, 11, 7, 9, 7, 9, 8, 11, 7, 9, 7, 9, 8, 11, 7, 9, 7, 9, 8, 11, 7, 9, 7, 9, 8, 11, 7, 9, 7, 9),
  theta = c(-0.15515646787537776, -0.10062427213190131, -0.13872088780028577, -0.1006242721319013, -0.13872088780028577, -0.1006242721319013, -0.15515646787537776, -0.10062427213190131, -0.13872088780028577, -0.1006242721319013, -0.13872088780028577, -0.1006242721319013, -0.15515646787537776, -0.10062427213190131, -0.13872088780028577, -0.1006242721319013, -0.13872088780028577, -0.1006242721319013, -0.15515646787537776, -0.10062427213190131, -0.13872088780028577, -0.1006242721319013, -0.13872088780028577, -0.1006242721319013, -0.15515646787537776, -0.10062427213190131, -0.13872088780028577, -0.1006242721319013, -0.13872088780028577, -0.1006242721319013, -0.15515646787537776, -0.10062427213190131, -0.13872088780028577, -0.1006242721319013, -0.13872088780028577, -0.1006242721319013),
  lo  = c(-0.30377725599274086, -0.2361972464944018, -0.29142781804184215, -0.24257751257804344, -0.29142781804184215, -0.24257751257804344, -0.3344619665283482, -0.2547472119387646, -0.32936745069948414, -0.26763997333487055, -0.32936745069948414, -0.26763997333487055, -0.30377725599274086, -0.2361972464944018, -0.29142781804184215, -0.24257751257804344, -0.29142781804184215, -0.24257751257804344, -0.3344619665283482, -0.2547472119387646, -0.32936745069948414, -0.26763997333487055, -0.32936745069948414, -0.26763997333487055, -0.30377725599274086, -0.2361972464944018, -0.29142781804184215, -0.24257751257804344, -0.29142781804184215, -0.24257751257804344, -0.3344619665283482, -0.2547472119387646, -0.32936745069948414, -0.26763997333487055, -0.32936745069948414, -0.26763997333487055),
  hi  = c(-0.00653567975801464, 0.03494870223059918, 0.01398604244127058, 0.041328968314240835, 0.01398604244127058, 0.041328968314240835, 0.024149030777592673, 0.053498667674961975, 0.05192567509891263, 0.06639142907106797, 0.05192567509891263, 0.06639142907106797, -0.00653567975801464, 0.03494870223059918, 0.01398604244127058, 0.041328968314240835, 0.01398604244127058, 0.041328968314240835, 0.024149030777592673, 0.053498667674961975, 0.05192567509891263, 0.06639142907106797, 0.05192567509891263, 0.06639142907106797, -0.00653567975801464, 0.03494870223059918, 0.01398604244127058, 0.041328968314240835, 0.01398604244127058, 0.041328968314240835, 0.024149030777592673, 0.053498667674961975, 0.05192567509891263, 0.06639142907106797, 0.05192567509891263, 0.06639142907106797),
  sig = c(TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE), stringsAsFactors = FALSE)
page_conc <- 8.333333333333332
page_naive <- c(theta = -0.12077274135117255, lo = -0.14496812530596054, hi = -0.09657735739638458)
page_wl <- c(theta = -0.12241184331194226, lo = -0.3052622954008749, hi = 0.054742130018775176)
page_verdicts <- c(conc = "fragile", naive = "robust", wl = "fragile")

.n <- 0L; .bad <- 0L
chk <- function(what, page, r, tol = TOL) {
  d <- abs(page - r)
  ok <- isTRUE(d <= tol)
  .n <<- .n + 1L; if (!ok) .bad <<- .bad + 1L
  if (!ok || VERBOSE) cat(sprintf("%-52s page=%-16.10g R=%-16.10g |diff|=%.1e %s\n", what, page, r, d, if (ok) "ok" else "<-- MISMATCH"))
}
chk_eq <- function(what, page, r) { ok <- identical(page, r); .n <<- .n + 1L; if (!ok) .bad <<- .bad + 1L
  if (!ok || VERBOSE) cat(sprintf("%-52s page=%-16s R=%-16s %s\n", what, page, r, if (ok) "ok" else "<-- MISMATCH")) }
VERBOSE <- FALSE   # TRUE prints every one of the checks; FALSE prints a per-spec table plus any mismatch
stop("forced reference failure")
ctl <- list(tol = 1e-12, threshold = 1e-12, maxiter = 10000)

# one specification: rma at estimator `m`; HKSJ = t_{k-1} with q = max(1, Q_gen/(k-1)) (page's floor)
spec <- function(yi, vi, m, hksj) {
  f <- rma(yi, vi, method = m, test = "z", control = ctl)
  mu <- as.numeric(f$beta); k <- length(yi)
  if (hksj) { w <- 1 / (vi + f$tau2); q <- max(1, sum(w * (yi - mu)^2) / (k - 1))
    se <- sqrt(q / sum(w)); crit <- qt(0.975, k - 1)
  } else { se <- f$se; crit <- qnorm(0.975) }
  c(theta = mu, var = se^2, k = k, lo = mu - crit * se, hi = mu + crit * se)
}
# outlier rules (never below k = 3): drop the largest |y - mu_DL| / se, or the largest SE (first on ties)
subset_rule <- function(d, rule) {
  if (rule == "none" || nrow(d) <= 3) return(d)
  if (rule == "drop-imprecise") return(d[-which.max(d$sei), ])
  mu <- as.numeric(rma(d$yi, sei = d$sei, method = "DL")$beta)
  d[-which.max(abs(d$yi - mu) / d$sei), ]
}
rows <- list()
for (m in c("DL", "PM", "REML")) for (hk in c(FALSE, TRUE)) for (rule in c("none", "drop-resid", "drop-imprecise")) {
  d <- subset_rule(dat, rule); yi <- d$yi; vi <- d$sei^2
  rows[[length(rows) + 1]] <- c(spec(yi, vi, m, hk), tf = 0)
  # Equal variances cannot identify the side: use the page's explicit convention.
  side <- if (all(vi == vi[1])) "left" else NULL
  if (!is.null(side)) cat("NOTE: equal sampling variances; using explicit left side convention\n")
  tf <- trimfill(rma(yi, vi, method = m, control = ctl), side = side)
  rows[[length(rows) + 1]] <- c(spec(tf$yi, tf$vi, m, hk), tf = 1)
}
R <- as.data.frame(do.call(rbind, rows))
R$sig <- R$lo > 0 | R$hi < 0

cat("Spec-collapse check -", nrow(dat), "studies,", nrow(R), "specifications, weights:", scheme, "\n")
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n\n")
cat(sprintf("%-5s %-5s %-15s %-3s %3s %10s %10s %10s  %s\n", "tau2", "CI", "outlier", "TF", "k", "est (R)", "lo (R)", "hi (R)", "max|diff| vs page"))
for (i in seq_len(nrow(R))) {
  p <- page_spec[i, ]; lab <- paste(p$est, p$ci, p$out, if (p$tf) "TF" else "raw")
  chk(paste(lab, "k"), p$k, R$k[i], 0)
  chk(paste(lab, "estimate"), p$theta, R$theta[i])
  chk(paste(lab, "CI lower"), p$lo, R$lo[i])
  chk(paste(lab, "CI upper"), p$hi, R$hi[i])
  chk_eq(paste(lab, "significant"), p$sig, R$sig[i])
  cat(sprintf("%-5s %-5s %-15s %-3s %3d %10.6f %10.6f %10.6f  %.1e\n", p$est, p$ci, p$out, if (p$tf) "yes" else "no",
      as.integer(R$k[i]), R$theta[i], R$lo[i], R$hi[i], max(abs(c(p$theta - R$theta[i], p$lo - R$lo[i], p$hi - R$hi[i])))))
}

# naive concordance and naive IV-RE pool of the 36 spec estimates (the collapse the page warns about)
conc <- 100 * mean(R$sig)
nv <- 1 / sum(1 / R$var); nt <- sum(R$theta / R$var) * nv
naive <- c(theta = nt, lo = nt - qnorm(0.975) * sqrt(nv), hi = nt + qnorm(0.975) * sqrt(nv))
# weighted-likelihood: mixture of t_{k-1}(theta_s, sd_s) with spec weights; CI by inverting the mixture CDF
pw <- switch(scheme, reml_only = as.numeric(page_spec$est == "REML"), hksj_only = as.numeric(page_spec$ci == "HKSJ"), rep(1, nrow(R)))
if (sum(pw) <= 0) pw <- rep(1, nrow(R))
pw <- pw / sum(pw); dfs <- pmax(1, R$k - 1); sds <- sqrt(R$var)
mixcdf <- function(x) sum(pw * pt((x - R$theta) / sds, dfs))
lo_b <- min(R$theta - 2 * sds * qt(0.999, dfs)); hi_b <- max(R$theta + 2 * sds * qt(0.999, dfs))
inv <- function(p) uniroot(function(x) mixcdf(x) - p, c(lo_b, hi_b), tol = 1e-14, maxiter = 1000)$root
wl <- c(theta = sum(pw * R$theta), lo = inv(0.025), hi = inv(0.975))
verd <- function(lo, hi) if (lo > 0 || hi < 0) "robust" else "fragile"
VERBOSE <- TRUE; cat("\n")
chk("naive concordance: % of specs significant", page_conc, conc)
chk("naive IV-RE pool: theta", page_naive[["theta"]], naive[["theta"]])
chk("naive IV-RE pool: CI lower", page_naive[["lo"]], naive[["lo"]])
chk("naive IV-RE pool: CI upper", page_naive[["hi"]], naive[["hi"]])
chk("weighted-likelihood: theta", page_wl[["theta"]], wl[["theta"]])
chk("weighted-likelihood: CI lower", page_wl[["lo"]], wl[["lo"]])
chk("weighted-likelihood: CI upper", page_wl[["hi"]], wl[["hi"]])
chk_eq("verdict: naive concordance", page_verdicts[["conc"]], if (conc / 100 >= 0.95) "robust" else "fragile")
chk_eq("verdict: naive IV-RE pool", page_verdicts[["naive"]], verd(naive[["lo"]], naive[["hi"]]))
chk_eq("verdict: weighted-likelihood", page_verdicts[["wl"]], verd(wl[["lo"]], wl[["hi"]]))
cat(if (.bad == 0L) sprintf("MATCH %d/%d\n", .n, .n) else sprintf("MISMATCH %d of %d checks differ\n", .bad, .n))
}, error = function(e) cat("NOT CHECKABLE: ", conditionMessage(e), "\n", sep = ""))
