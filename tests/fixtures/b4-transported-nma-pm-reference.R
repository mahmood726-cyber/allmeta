# [B4] transported-nma: R reference for the unit-free Paule-Mandel tau2 test
# (hub/shared/tests/unit/b4-transported-nma-pm.test.mjs, tests/playwright/b4-transported-nma-pm.spec.mjs).
# Run: Rscript --vanilla tests/fixtures/b4-transported-nma-pm-reference.R > tests/fixtures/b4-transported-nma-pm-reference.json
#
# A heterogeneous six-study, three-treatment network (one contrast per study), covariate age, target age 72.
# Computed at x1 only; the tests apply the exact unit transformation (effects and SEs x s => tau2 x s^2,
# estimates and CI bounds x s, P-scores, ESS and weights unchanged).
#  1. entropy-balancing weights (Hainmueller 2012): Newton on the convex dual, run to a gradient RELATIVE to the
#     covariate spread (1e-14) so the weights balance to machine precision;
#  2. source and transported random-effects NMA, contrast-level, no intercept: Paule-Mandel tau2 = root of the
#     generalised Q(tau2) = n - p (uniroot, tolerance relative to the bracket), then metafor::rma at that tau2
#     for beta and (X'WX)^-1 (metafor's own PM centres yi, which is only valid with an intercept);
#  3. effects vs reference with t_{n-p} 95% intervals and Rucker-Schwarzer P-scores (normal CDF).
suppressPackageStartupMessages(library(metafor))
con <- data.frame(study = 1:6,
  trtA = c("A", "A", "B", "A", "B", "A"), trtB = c("B", "C", "C", "C", "C", "B"),
  yi = c(0.05, 0.95, 0.10, 0.30, 0.70, 0.60), sei = c(0.10, 0.12, 0.11, 0.13, 0.12, 0.10), stringsAsFactors = FALSE)
age <- c(52, 55, 58, 71, 74, 76); target <- 72
trts <- c("A", "B", "C"); p <- 2

Z <- matrix(age - target, ncol = 1); lam <- 0; spread <- max(abs(Z))
for (it in 1:500) {
  eta <- drop(Z %*% lam); w <- exp(eta - max(eta)); w <- w / sum(w)
  g <- colSums(w * Z); if (sqrt(sum(g^2)) <= 1e-14 * spread) break
  H <- crossprod(sweep(Z, 2, g) * sqrt(w)); lam <- lam - solve(H, g)
}
stopifnot(abs(sum(w * age) - target) <= 1e-12 * target)

Xd <- t(sapply(seq_len(nrow(con)), function(i) { r <- numeric(p)
  a <- match(con$trtA[i], trts); b <- match(con$trtB[i], trts)
  if (a > 1) r[a - 1] <- -1; if (b > 1) r[b - 1] <- 1; r }))
Qgen <- function(t2, y, sei) { wt <- 1 / (sei^2 + t2)
  b <- solve(crossprod(Xd * wt, Xd), crossprod(Xd * wt, y)); sum(wt * (y - Xd %*% b)^2) }
nma <- function(sei) {
  y <- con$yi; df <- length(y) - p
  stopifnot(Qgen(0, y, sei) > df)
  hi <- mean(sei^2); while (Qgen(hi, y, sei) > df) hi <- 2 * hi
  t2 <- uniroot(function(t) Qgen(t, y, sei) - df, c(0, hi), tol = 4 * .Machine$double.eps * hi, maxiter = 2000)$root
  f <- rma(yi = y, sei = sei, mods = Xd, intercept = FALSE, tau2 = t2, test = "z")
  beta <- c(0, unname(coef(f))); V <- matrix(0, p + 1, p + 1); V[-1, -1] <- unname(vcov(f))
  se <- sqrt(diag(V)); tc <- qt(0.975, df)
  ps <- sapply(1:(p + 1), function(i) { s <- 0
    for (j in setdiff(1:(p + 1), i)) { est <- beta[i] - beta[j]; sd <- sqrt(V[i, i] + V[j, j] - 2 * V[i, j])
      s <- s + if (sd > 0) pnorm(est / sd) else 0.5 }
    s / p })
  list(tau2 = t2, Q = Qgen(t2, y, sei), df = df, est = beta, se = se, lo = beta - tc * se, hi = beta + tc * se, ps = ps)
}
src <- nma(con$sei)
wn <- w[con$study] / mean(w)
tgt <- nma(con$sei / sqrt(wn))

num <- function(x) sprintf("%.17g", x)
arr <- function(x) paste0("[", paste(num(x), collapse = ", "), "]")
fit_json <- function(f) paste0('{"tau2": ', num(f$tau2), ', "Q": ', num(f$Q), ', "df": ', f$df,
  ', "estimate": ', arr(f$est), ', "se": ', arr(f$se), ', "ciLo": ', arr(f$lo), ', "ciHi": ', arr(f$hi),
  ', "pScore": ', arr(f$ps), '}')
rows <- paste0('{"study": "S', con$study, '", "trtA": "', con$trtA, '", "trtB": "', con$trtB,
  '", "yi": ', num(con$yi), ', "sei": ', num(con$sei), ', "age": ', num(age), '}', collapse = ",\n    ")
cat('{\n  "generator": "tests/fixtures/b4-transported-nma-pm-reference.R",\n',
  '  "versions": {"R": "', R.version.string, '", "metafor": "', as.character(packageVersion("metafor")), '"},\n',
  '  "treatments": ["A", "B", "C"],\n  "target": {"age": ', num(target), '},\n',
  '  "rows": [\n    ', rows, '\n  ],\n',
  '  "ess": ', num(1 / sum(w^2)), ',\n  "weights": ', arr(w), ',\n',
  '  "source": ', fit_json(src), ',\n  "transported": ', fit_json(tgt), '\n}\n', sep = "")
