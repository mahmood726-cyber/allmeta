# Live R reference. p-curve tests (Simonsohn et al. 2014 / app 4.x definitions) written in base R: Fisher chi-square, Stouffer Z on
# pp-values (full: p/.05, half: p/.025 for p < .025), 33%-power flatness with the non-central normal / t two-sided survival function;
# p-uniform through puniform::puniform(yi = z, vi = 1, side = "right", method = "P"). There is no CRAN p-curve function.
suppressPackageStartupMessages({library(puniform); library(jsonlite)})
cases <- fromJSON("validation/r-hub-live/p-curve/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s puniform %s\n", getRversion(), packageVersion("puniform")), file = stderr())
EPS <- 2.2e-16   # the page's PP_EPS: pp-values are clamped to [EPS, 1 - EPS]
pb <- function(v) pmin(pmax(v, EPS), 1 - EPS)
stouf <- function(pp) sum(qnorm(pp)) / sqrt(length(pp))   # Stouffer Z of pp-values; negative = right-skewed
out <- list()
for (cs in cases) {
  p <- unlist(cs$p); k <- length(p); half <- p[p < 0.025]; kh <- length(half)
  tfam <- cs$test == "t"; df <- if (tfam) as.numeric(cs$df) else NA
  S2 <- if (tfam) function(x, m) pt(x, df, ncp = m, lower.tail = FALSE) + pt(-x, df, ncp = m, lower.tail = TRUE)
        else function(x, m) pnorm(x - m, lower.tail = FALSE) + pnorm(-x - m, lower.tail = TRUE)
  crit <- if (tfam) function(pc) qt(pc / 2, df, lower.tail = FALSE) else function(pc) qnorm(pc / 2, lower.tail = FALSE)
  c05 <- crit(0.05); c025 <- crit(0.025)
  ncp <- uniroot(function(m) S2(c05, m) - 1 / 3, c(0, 40), tol = 1e-14)$root
  chisq <- -2 * sum(log(p / 0.05))
  zf <- stouf(pb(20 * p)); zh <- if (kh) stouf(pb(40 * half)) else NA
  ff <- stouf(pb(1 - sapply(p, function(v) S2(crit(v), ncp)) / S2(c05, ncp)))
  fh <- if (kh) stouf(pb(1 - sapply(half, function(v) S2(crit(v), ncp)) / S2(c025, ncp))) else NA
  pu <- suppressWarnings(puniform(yi = qnorm(p / 2, lower.tail = FALSE), vi = rep(1, k), alpha = 0.05, side = "right", method = "P"))
  fin <- function(x) if (length(x) == 1 && is.finite(x)) as.numeric(x) else NULL
  out[[cs$name]] <- list(k = k, k_half = kh, fisher_chisq = chisq, fisher_p = pchisq(chisq, 2 * k, lower.tail = FALSE),
    skew_full_z = zf, skew_full_p = pnorm(zf), skew_half_z = fin(zh), skew_half_p = if (kh) pnorm(zh) else NULL, ncp33 = ncp,
    flat_full_z = ff, flat_full_p = pnorm(ff), flat_half_z = fin(fh), flat_half_p = if (kh) pnorm(fh) else NULL,
    pu_est = fin(pu$est), pu_ci_lb = fin(pu$ci.lb), pu_ci_ub = fin(pu$ci.ub), pu_L0 = fin(pu$L.0), pu_pval0 = fin(pu$pval.0))
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
