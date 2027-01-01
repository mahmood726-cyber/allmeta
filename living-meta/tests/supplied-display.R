# Run from the repository root with Rscript living-meta/tests/supplied-display.R.
# Simulated examples only. References every statistic shown in the new CSV panel.
suppressPackageStartupMessages(library(metafor))
num <- function(x) if (length(x) != 1 || !is.finite(x)) "null" else format(x, digits = 17)
arr <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
obj <- function(x) paste0("{", paste(paste0('"', names(x), '":', vapply(x, num, "")), collapse = ","), "}")
quiet <- function(e) tryCatch(suppressWarnings(e), error = function(e) NULL)
# Start above zero: metafor's default initialization can stick at the boundary
# for the six-study prefix of the left/right examples.
pool <- function(y, v) rma(y, v, method = "REML", control = list(tau2.init = var(y), threshold = 1e-10 * min(v), maxiter = 10000))
values <- function(m) list(estimate = as.numeric(m$b), ci_lower = m$ci.lb, ci_upper = m$ci.ub,
                         tau2 = m$tau2, I2 = m$I2, Q = m$QE, pvalue_Q = m$QEp, df = m$k - 1)
left <- list(y = c(.1, .12, .5, .6, .8, .9, 1.1), v = c(.01, .012, .1, .12, .2, .25, .3))
sets <- list(left = left, right = list(y = -left$y, v = left$v),
             equal = list(y = c(.1, .2, .5), v = rep(.04, 3)),
             prefilled = list(y = c(-.3, -.1, -.45, -.2), v = c(.04, .05, .03, .06)),
             dated = list(y = c(-.3, -.1, -.45, -.2, -.35), v = c(.04, .05, .03, .06, .02)))
one <- function(id) {
  s <- sets[[id]]; y <- s$y; v <- s$v; m <- pool(y, v)
  e <- quiet(regtest(m, model = "lm")); b <- quiet(ranktest(m, exact = FALSE)); t <- quiet(trimfill(m))
  snapshots <- vapply(2:length(y), function(k) obj(values(pool(y[1:k], v[1:k]))), "")
  paste0('{"id":"', id, '","y":', arr(y), ',"v":', arr(v), ',"reml":', obj(values(m)),
         ',"egger":', obj(list(intercept = if (!is.null(e)) unname(coef(e$fit)[2]), pvalue = e$pval)),
         ',"begg":', obj(list(tau = b$tau, pvalue = b$pval)),
         ',"trimfill":', obj(list(k0 = t$k0, estimate_adjusted = if (!is.null(t)) as.numeric(pool(t$yi, t$vi)$b))),
         ',"snapshots":[', paste(snapshots, collapse = ","), "]}")
}
# regtest's weighted yi ~ sei coefficient equals the standardized Egger intercept.
# For model="lm", coef(fit)[2] is that coefficient.
body <- vapply(names(sets), one, "")
# Confirm the singular cases behind the panel's "not estimable" messages.
stopifnot(is.null(quiet(regtest(c(.1, .2, .5), rep(.04, 3), model = "lm"))))
stopifnot(is.null(quiet(trimfill(pool(c(.1, .2, .5), rep(.04, 3))))))
for (scale in c(1e-6, 1, 1e6)) {
  stopifnot(is.null(quiet(regtest(c(.1, .2, .5) * scale, rep(.04 * scale^2, 3), model = "lm"))))
}
precision <- 1 / sqrt(c(.04, .05, .06))
perfect <- lm(I(.3 * precision) ~ precision)
stopifnot(sum(residuals(perfect)^2) < 1e-24 * sum((.3 * precision)^2))
sink("living-meta/tests/supplied-display.json")
cat('{"R":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")),
    '","cases":[', paste(body, collapse = ",\n"), "]}\n", sep = "")
sink()
