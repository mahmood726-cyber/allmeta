# effect-size-converter: the conversion table ("Convert between scales") against R.
# Reference: metafor 4.8.0 transformation functions and escalc, with standard errors by the delta method
# from a numerical derivative (numDeriv::grad) of the SAME metafor transformation, so no SE formula of
# the page is repeated here:
#   OR -> RR given the control risk      transf.lnortorr(log(OR), pc = p0)          (Zhang & Yu 1998)
#   OR -> SMD (logit method)             transf.lnortod.logis(log(OR))              (Hasselblad & Hedges)
#   SMD -> OR (logit method)             transf.dtolnor.logis(d)
#   RR -> OR given p0                    odds(p0 RR) / odds(p0); SE from the derivative of its inverse
#   OR / RR / RD -> RD, RR, OR           risks p0 and p1 on the probability scale
#   Cohen's d <-> Hedges' g              J from escalc("SMD") on d = 1 (exact small-sample factor)
#   SMD -> MD                            d x pooled SD; SE = escalc("MD", vtype = "HO") at the pooled SD
#   95% limits                           estimate -/+ qnorm(0.975) SE, on the log scale for ratios
# 140 random inputs (20 per input type: OR, RR, RD, SMD as d, SMD as g, MD, HR/IRR), with and without a
# baseline risk, pooled SD and group sizes.
# Run: Rscript effect-size-converter-r-validation.R > effect-size-converter-r-validation.json
suppressMessages({library(metafor); library(numDeriv)})
num <- function(x) { x <- suppressWarnings(as.numeric(x)); if (length(x) == 1 && is.finite(x)) sprintf("%.17g", x) else "null" }
z <- qnorm(0.975)
row <- function(scale, point, se, ratio = FALSE) {
  lo <- if (ratio) exp(log(point) - z * se) else point - z * se; hi <- if (ratio) exp(log(point) + z * se) else point + z * se
  sprintf('{"scale":"%s","point":%s,"se":%s,"lo":%s,"hi":%s}', scale, num(point), num(se), num(lo), num(hi))
}
J <- function(n1, n2) as.numeric(escalc("SMD", m1i = 1, sd1i = 1, n1i = n1, m2i = 0, sd2i = 1, n2i = n2)$yi)
mdse <- function(sd, n1, n2) sqrt(as.numeric(escalc("MD", m1i = 0, sd1i = sd, n1i = n1, m2i = 0, sd2i = sd, n2i = n2, vtype = "HO")$vi))
g1 <- function(f, x) abs(grad(f, x, method.args = list(r = 6)))
set.seed(20)
out <- character(0)
emit <- function(type, inp, rows) out <<- c(out, sprintf('{"type":"%s",%s,"rows":[%s]}', type, inp, paste(rows, collapse = ",")))
inp <- function(est, se, p0 = NA, sd = NA, n1 = NA, n2 = NA, kind = "d") sprintf('"est":%s,"se":%s,"p0":%s,"sd":%s,"n1":%s,"n2":%s,"kind":"%s"', num(est), num(se), num(p0), num(sd), num(n1), num(n2), kind)
for (i in 1:20) {   # OR
  est <- signif(exp(rnorm(1, 0, 1)), 4); se <- signif(runif(1, 0.05, 0.8), 3); p0 <- if (i %% 4 == 0) NA else signif(runif(1, 0.01, 0.95), 3)
  r <- c(row("OR", est, se, TRUE), row("ln(OR)", log(est), se))
  if (!is.na(p0)) { f <- function(l) log(transf.lnortorr(l, pc = p0))   # transf.lnortorr returns the RR itself
    r <- c(r, row("RR", exp(f(log(est))), g1(f, log(est)) * se, TRUE), row("RD", plogis(qlogis(p0) + log(est)) - p0, NA)) }
  r <- c(r, row("SMD (logit method)", transf.lnortod.logis(log(est)), g1(transf.lnortod.logis, log(est)) * se))
  emit("OR", inp(est, se, p0), r)
}
for (i in 1:20) {   # RR
  p0 <- if (i %% 4 == 0) NA else signif(runif(1, 0.01, 0.6), 3)
  est <- signif(if (is.na(p0)) exp(rnorm(1, 0, 0.6)) else runif(1, 0.2, min(3, 0.97 / p0)), 4); se <- signif(runif(1, 0.05, 0.6), 3)
  r <- c(row("RR", est, se, TRUE), row("ln(RR)", log(est), se))
  if (!is.na(p0)) { p1 <- est * p0; lor <- qlogis(p1) - qlogis(p0); f <- function(l) log(transf.lnortorr(l, pc = p0))
    seor <- se / g1(f, lor)   # the inverse map: d log OR / d log RR = 1 / (d log RR / d log OR)
    r <- c(r, row("OR", exp(lor), seor, TRUE), row("RD", p1 - p0, NA), row("SMD (logit method via OR)", transf.lnortod.logis(lor), g1(transf.lnortod.logis, lor) * seor)) }
  emit("RR", inp(est, se, p0), r)
}
for (i in 1:20) {   # RD
  p0 <- if (i %% 4 == 0) NA else signif(runif(1, 0.05, 0.9), 3); est <- signif(if (is.na(p0)) runif(1, -0.5, 0.5) else runif(1, -p0 + 0.01, 0.99 - p0), 3); se <- signif(runif(1, 0.01, 0.2), 3)
  r <- row("RD", est, se)
  if (!is.na(p0)) { p1 <- p0 + est; r <- c(r, row("RR (implied)", p1 / p0, NA, TRUE), row("OR (implied)", exp(qlogis(p1) - qlogis(p0)), NA, TRUE)) }
  emit("RD", inp(est, se, p0), r)
}
for (kind in c("d", "g")) for (i in 1:20) {   # SMD
  est <- signif(rnorm(1, 0, 0.8), 4); se <- signif(runif(1, 0.05, 0.6), 3)
  has_n <- i %% 4 != 0; n1 <- if (has_n) sample(2:200, 1) else NA; n2 <- if (has_n) sample(2:200, 1) else NA
  sd <- if (i %% 3 == 0) NA else signif(10^runif(1, -1, 2), 4)
  r <- character(0); d <- est
  if (kind == "g") { r <- row("SMD (Hedges' g)", est, se)
    if (has_n) { j <- J(n1, n2); d <- est / j; r <- c(r, row("SMD (Cohen's d, recovered)", d, se / j)); if (!is.na(sd)) r <- c(r, row("MD", d * sd, mdse(sd, n1, n2))) }
  } else { r <- row("SMD (Cohen's d)", est, se)
    if (has_n) { j <- J(n1, n2); r <- c(r, row("SMD (Hedges' g)", est * j, se * j)) }
    if (!is.na(sd)) r <- c(r, row("MD", est * sd, if (has_n) mdse(sd, n1, n2) else se * sd)) }
  r <- c(r, row("OR (logit approximation)", exp(transf.dtolnor.logis(est)), g1(transf.dtolnor.logis, est) * se, TRUE))
  emit("SMD", inp(est, se, NA, sd, n1, n2, kind), r)
}
for (i in 1:20) {   # MD
  est <- signif(rnorm(1, 0, 20), 4); se <- signif(runif(1, 0.5, 9), 3); sd <- if (i %% 4 == 0) NA else signif(10^runif(1, 0, 2), 4)
  r <- row("MD", est, se); if (!is.na(sd)) r <- c(r, row("SMD (Cohen's d, uncorrected)", est / sd, se / sd))
  emit("MD", inp(est, se, NA, sd), r)
}
for (i in 1:20) { t <- c("HR", "IRR")[(i %% 2) + 1]; est <- signif(exp(rnorm(1, 0, 0.8)), 4); se <- signif(runif(1, 0.05, 0.7), 3)
  emit(t, inp(est, se), c(row(t, est, se, TRUE), row(paste0("ln(", t, ")"), log(est), se))) }
cat(sprintf('{"R":"%s","metafor":"%s","cases":[\n%s\n]}\n', R.version.string, packageVersion("metafor"), paste(out, collapse = ",\n")))
