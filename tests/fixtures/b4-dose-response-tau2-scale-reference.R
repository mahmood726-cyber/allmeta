# [B4] nma-dose-response-app residualTau2: residual heterogeneity of a linear dose-response
# meta-regression (y ~ 1 + dose) by REML and Paule-Mandel at several units of the outcome.
# Multiplying every effect by c and every SE by c multiplies tau2 by c^2 exactly, so the
# reference at scale c is c^2 times the reference at c = 1.
#   c = 1      : metafor::rma(method = "REML" / "PM"), with tight convergence control
#   every c    : base-R uniroot of the REML score y'PPy - tr(P) = 0 and of the PM equation
#                y'P y = k - p, solved on log(tau2) so the tolerance is relative at every scale.
# Run: Rscript --vanilla tests/fixtures/b4-dose-response-tau2-scale-reference.R
suppressPackageStartupMessages(library(metafor))
y0 <- c(0.10, 0.35, 0.22, 0.60, 0.41, 0.95)
v0 <- c(0.010, 0.020, 0.015, 0.012, 0.030, 0.025)
x <- 1:6
X <- cbind(1, x)
Pmat <- function(t2, v) {
  W <- diag(1 / (v + t2))
  W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W
}
reml_score <- function(lt, y, v) { P <- Pmat(exp(lt), v); Py <- P %*% y; sum(Py^2) - sum(diag(P)) }
pm_eq <- function(lt, y, v) { P <- Pmat(exp(lt), v); drop(t(y) %*% P %*% y) - (length(y) - ncol(X)) }
root <- function(f, y, v, c) {
  # bracket on log(tau2) around the c = 1 scale shifted by log(c^2)
  lo <- log(c^2) - 40; hi <- log(c^2) + 40
  exp(uniroot(f, c(lo, hi), y = y, v = v, tol = 1e-14, maxiter = 10000)$root)
}
ctl <- list(threshold = 1e-14, maxiter = 10000, tol = 1e-14)
m_reml <- rma(y0, v0, mods = ~ x, method = "REML", control = ctl)
m_pm <- rma(y0, v0, mods = ~ x, method = "PM", control = ctl)
scales <- c(1, 1e-4, 1e-6, 1e-8, 1e-10)
cases <- lapply(scales, function(c) {
  y <- y0 * c; v <- v0 * c^2
  list(c = c, reml = root(reml_score, y, v, c), pm = root(pm_eq, y, v, c))
})
cat("metafor", as.character(packageVersion("metafor")), "REML", sprintf("%.15g", m_reml$tau2), "PM", sprintf("%.15g", m_pm$tau2), "\n")
for (cs in cases) cat(sprintf("c = %g  REML %.15g (x c^-2: %.15g)  PM %.15g (x c^-2: %.15g)\n", cs$c, cs$reml, cs$reml / cs$c^2, cs$pm, cs$pm / cs$c^2))
num <- function(z) sprintf("%.17g", z)
json <- paste0('{\n  "generator": "tests/fixtures/b4-dose-response-tau2-scale-reference.R",\n',
  '  "R": "', R.version.string, '",\n  "metafor": "', as.character(packageVersion("metafor")), '",\n',
  '  "y": [', paste(num(y0), collapse = ", "), '],\n  "v": [', paste(num(v0), collapse = ", "), '],\n',
  '  "dose": [', paste(x, collapse = ", "), '],\n',
  '  "metafor_reml": ', num(m_reml$tau2), ',\n  "metafor_pm": ', num(m_pm$tau2), ',\n',
  '  "cases": [\n', paste(sapply(cases, function(cs) paste0('    {"c": ', num(cs$c), ', "reml": ', num(cs$reml), ', "pm": ', num(cs$pm), '}')), collapse = ",\n"),
  '\n  ]\n}\n')
writeLines(json, "tests/fixtures/b4-dose-response-tau2-scale-reference.json")
