# R reference for each configuration. NA (JSON null) = undefined: the page must return null / refuse.
suppressPackageStartupMessages({ library(jsonlite); library(metafor) })
args <- commandArgs(TRUE); corpus <- fromJSON(args[1], simplifyVector = FALSE); out <- args[2]
allEq <- function(x) length(unique(x)) == 1
ref_one <- function(cf) {
  s <- unlist(cf$s); f <- unlist(cf$f); se <- unlist(cf$se); k <- length(s)
  if (k < 3) return(list(refuse = TRUE))
  w <- 1 / se^2
  r2fun <- function(ss, ff, ww) if (allEq(ss) || allEq(ff)) NA_real_ else summary(lm(ff ~ ss, weights = ww))$r.squared
  fe0 <- rma(yi = f, sei = se, method = "FE")
  if (allEq(s)) { slope <- NA_real_; icpt <- NA_real_ } else {
    sc <- s - mean(s)   # centred covariate (amendment A1): metafor refuses the uncentred e09 (offset 1000) as rank-deficient
    fe1 <- rma(yi = f, sei = se, mods = ~ sc, method = "FE")
    slope <- unname(coef(fe1)[2]); icpt <- unname(coef(fe1)[1]) - slope * mean(s)
    lmf <- lm(f ~ sc, weights = w)   # second route
    lmf_icpt <- unname(coef(lmf)[1]) - unname(coef(lmf)[2]) * mean(s)
    if (abs(slope - unname(coef(lmf)[2])) > 1e-9 * max(1, abs(slope)) || abs(icpt - lmf_icpt) > 1e-9 * max(1, abs(icpt)))
      stop("second route (lm vs metafor) disagrees on ", cf$id)
  }
  loo <- vapply(seq_len(k), function(i) r2fun(s[-i], f[-i], w[-i]), 0)
  varFobs <- var(f); varFadj <- varFobs - mean(se^2)
  degenerate <- (fe0$QE <= k - 1) || (varFadj <= 0.25 * varFobs) || allEq(s) || var(s) <= 0
  r2adj <- if (degenerate) NA_real_ else min(cov(s, f)^2 / (var(s) * varFadj), 1)
  ste <- if (is.na(slope) || abs(slope) <= 1e-12) NA_real_ else -icpt / slope
  lv <- loo[is.finite(loo)]
  list(refuse = FALSE, k = k, slope = slope, intercept = icpt, r2_naive = r2fun(s, f, w),
       pearson = if (allEq(s) || allEq(f)) NA_real_ else cor(s, f), Q = fe0$QE, df = k - 1,
       i2 = if (fe0$QE > 0) max(0, (fe0$QE - (k - 1)) / fe0$QE) else 0,   # page's definition; metafor's I2 differs only by the *100 and the same formula
       r2_adj = r2adj, adj_degenerate = degenerate, ste = ste,
       loo = as.list(loo), loo_min = if (length(lv)) min(lv) else NA_real_, loo_max = if (length(lv)) max(lv) else NA_real_)
}
ref <- setNames(lapply(corpus, ref_one), vapply(corpus, function(c) c$id, ""))
# cross-check I2 against metafor's own for configurations with defined fits
for (cf in corpus) { r <- ref[[cf$id]]; if (isTRUE(r$refuse)) next
  m <- rma(yi = unlist(cf$f), sei = unlist(cf$se), method = "FE")
  if (m$QE > 0 && abs(m$I2 / 100 - r$i2) > 1e-9) stop("I2 cross-check metafor vs closed form failed on ", cf$id) }
write(toJSON(ref, auto_unbox = TRUE, digits = NA, na = "null"), out)
cat("wrote reference for", length(ref), "configurations\n")
