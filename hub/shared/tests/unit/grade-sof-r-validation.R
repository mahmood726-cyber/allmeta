# grade-sof: the numbers of the "Integrity" panel against R.
# The Summary-of-Findings table itself is typed or loaded text (effects, risks per 1000 and the GRADE
# ratings are entered by the reviewer or copied from the pooling page; the page computes none of them).
# The panel computes two statistics:
#  1. Egger's regression test on the studies (est, SE): intercept, its SE, t and two-sided p (k - 2 df).
#     Reference: lm(est/se ~ I(1/se)), and metafor::regtest(model = "lm", predictor = "sei"), whose t and p
#     are the same test (metafor 4.8.0).
#  2. E-values for the pooled estimate and the confidence limit nearer the null, for RR, OR (common
#     outcome: square root), HR (common outcome) and SMD (exp(0.91 d)).
#     Reference: EValue 4.1.4 evalues.RR / evalues.OR / evalues.HR (rare = FALSE); for SMD evalues.RR on
#     exp(0.91 x) of the estimate and of each limit (the panel is given limits, not an SE; evalues.MD
#     takes an SE and uses 0.91 d -/+ 1.78 SE, also archived as "md" for comparison).
# EValue is not in the bundled webR library: its R files are sourced from the CRAN source tree
# (git clone https://github.com/cran/EValue; EVALUE_SRC, default /host/cran/EValue).
# Run: Rscript grade-sof-r-validation.R > grade-sof-r-validation.json
suppressMessages(library(metafor))
if (!requireNamespace("EValue", quietly = TRUE)) {
  src <- file.path(Sys.getenv("EVALUE_SRC", "/host/cran/EValue"), "R")
  for (f in c("utils.R", "effect_measures.R", "EValue.R")) source(file.path(src, f)); ever <- "4.1.4 (CRAN source)"
} else { suppressMessages(library(EValue)); ever <- as.character(packageVersion("EValue")) }
num <- function(x) { x <- suppressWarnings(as.numeric(x)); if (length(x) == 1 && is.finite(x)) sprintf("%.17g", x) else "null" }
vec <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
set.seed(1512)
eg <- character(0)
for (i in 1:40) {
  k <- sample(3:30, 1); sc <- 10^sample(c(-2, 0, 0, 0, 2), 1)
  se <- signif(sc * runif(k, 0.04, 0.7), 4)
  y <- signif(rnorm(k, sc * rnorm(1, 0, 0.4) + (i %% 4 == 0) * 1.5 * se, sqrt((sc * runif(1, 0, 0.3))^2 + se^2)), 5)
  co <- summary(lm(I(y / se) ~ I(1 / se)))$coefficients
  rt <- regtest(y, sei = se, model = "lm", predictor = "sei")
  eg <- c(eg, sprintf('{"name":"e%d","y":%s,"se":%s,"k":%d,"intercept":%s,"se_int":%s,"t":%s,"p":%s,"regtest_t":%s,"regtest_p":%s}', i, vec(y), vec(se), k,
    num(co[1, 1]), num(co[1, 2]), num(co[1, 3]), num(co[1, 4]), num(rt$zval), num(rt$pval)))
}
ev <- character(0)
pick <- function(e) c(e["E-values", "point"], e["E-values", "lower"], e["E-values", "upper"])
for (i in 1:60) {
  m <- c("RR", "OR", "HR", "SMD")[(i %% 4) + 1]
  if (m == "SMD") {
    d <- signif(rnorm(1, 0, 0.6), 4); se <- signif(runif(1, 0.03, 0.4), 3); lo <- signif(d - 1.96 * se, 4); hi <- signif(d + 1.96 * se, 4)
    e <- pick(evalues.RR(exp(0.91 * d), exp(0.91 * lo), exp(0.91 * hi)))
    md <- pick(evalues.MD(d, se = se))
    ev <- c(ev, sprintf('{"measure":"SMD","point":%s,"lo":%s,"hi":%s,"se":%s,"e_point":%s,"e_lo":%s,"e_hi":%s,"md":%s}', num(d), num(lo), num(hi), num(se), num(e[1]), num(e[2]), num(e[3]), vec(md)))
  } else {
    est <- signif(exp(rnorm(1, 0, 0.7)), 4); f <- exp(runif(1, 0.05, 0.9)); lo <- signif(est / f, 4); hi <- signif(est * f, 4)
    e <- pick(switch(m, RR = evalues.RR(est, lo, hi), OR = evalues.OR(est, lo, hi, rare = FALSE), HR = evalues.HR(est, lo, hi, rare = FALSE)))
    ev <- c(ev, sprintf('{"measure":"%s","point":%s,"lo":%s,"hi":%s,"e_point":%s,"e_lo":%s,"e_hi":%s}', m, num(est), num(lo), num(hi), num(e[1]), num(e[2]), num(e[3])))
  }
}
cat(sprintf('{"R":"%s","metafor":"%s","EValue":"%s","egger":[\n%s\n],"evalue":[\n%s\n]}\n', R.version.string, packageVersion("metafor"), ever, paste(eg, collapse = ",\n"), paste(ev, collapse = ",\n")))
