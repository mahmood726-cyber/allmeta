# B2 review: metafor::rma.mv references for hub/shared/tests/unit/b2-multilevel-ma-review.test.mjs.
# Run: Rscript b2_review_reference.R > b2_review_reference.json
# Model: rma.mv(yi, vi, random = ~ 1 | cluster/id, method = "REML") with id = row number.
# Per case it records the fit, predict() (prediction interval, z as metafor's default), the
# residual heterogeneity test (QE, df, p), the cluster count, and the multilevel I2 per level
# (Cheung 2014; formula from the metafor website: I2 = sigma2 / (sum(sigma2) + (k - p) / tr(P)),
# P = W - W X (X'WX)^-1 X'W, W = diag(1/vi)).
suppressMessages(library(metafor)); library(jsonlite)
k11 <- dat.konstantopoulos2011
cases <- list(
  # Konstantopoulos (2011): schools (rows) in districts (clusters).
  konstantopoulos2011 = data.frame(cluster = as.character(k11$district), yi = k11$yi, vi = k11$vi),
  # the page's built-in example (13 rows, 6 studies)
  default_example = data.frame(
    cluster = as.character(c(1,1,1,2,2,3,3,3,4,5,5,6,6)),
    yi = c(0.35,0.28,0.40,0.18,0.22,0.50,0.48,0.55,0.10,0.25,0.30,0.42,0.38),
    vi = c(0.12,0.11,0.14,0.09,0.10,0.15,0.14,0.17,0.08,0.11,0.13,0.13,0.14)^2),
  # every row from one study: metafor fixes the level-3 variance at 0 (single-level factor).
  one_study = data.frame(cluster = "S1", yi = c(0.10, 0.30, 0.20, 0.50),
    vi = c(0.10, 0.14, 0.12, 0.17)^2),
  # one effect per study: only the sum of the two variances is identified.
  one_effect_per_study = data.frame(cluster = paste0("S", 1:6), yi = c(0.10, 0.30, 0.20, 0.50, 0.80, -0.10),
    vi = c(0.10, 0.14, 0.12, 0.17, 0.14, 0.10)^2),
  # CSV upload: an effect of exactly 0 and a study name that contains a comma
  csv_zero_and_comma = data.frame(cluster = c("Smith, 2010", "Smith, 2010", "Jones", "Jones", "Lee"),
    yi = c(0, 0.31, 0.12, 0.18, 0.40), vi = c(0.10, 0.12, 0.09, 0.11, 0.15)^2))
out <- lapply(cases, function(d) {
  d$id <- seq_len(nrow(d))
  # tightest relative tolerance nlminb reaches for this case (1e-12, else 1e-10)
  fitc <- function(tol) suppressWarnings(rma.mv(yi, vi, random = ~ 1 | cluster/id, data = d, method = "REML",
    control = list(rel.tol = tol, iter.max = 5000, eval.max = 10000)))
  f <- tryCatch(fitc(1e-12), error = function(e) fitc(1e-10))
  p <- predict(f)
  W <- diag(1 / d$vi); X <- model.matrix(f)
  P <- W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W
  typical <- (f$k - f$p) / sum(diag(P))
  J <- length(unique(d$cluster))
  list(rel.tol = f$control$rel.tol, k = f$k, J = J, mu = as.numeric(coef(f)), se = f$se, ciLo = f$ci.lb, ciHi = f$ci.ub,
       sigma2Between = f$sigma2[1], sigma2Within = f$sigma2[2], sigma2Total = sum(f$sigma2),
       sigma2BetweenFixed = isTRUE(f$vc.fix$sigma2[1]),
       logLik = as.numeric(logLik(f)), QE = f$QE, QEdf = f$k - f$p, QEp = f$QEp,
       piLo = p$pi.lb, piHi = p$pi.ub,
       # same interval with a t quantile on J - 1 (cluster) degrees of freedom, as the page's
       # repo-standard t prediction interval (computed here from the metafor fit).
       piLoT = if (J >= 2) p$pred - qt(0.975, J - 1) * sqrt(f$se^2 + sum(f$sigma2)) else NA,
       piHiT = if (J >= 2) p$pred + qt(0.975, J - 1) * sqrt(f$se^2 + sum(f$sigma2)) else NA,
       I2Between = f$sigma2[1] / (sum(f$sigma2) + typical),
       I2Within = f$sigma2[2] / (sum(f$sigma2) + typical),
       I2Total = sum(f$sigma2) / (sum(f$sigma2) + typical))
})
out$provenance <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
  call = 'rma.mv(yi, vi, random = ~ 1 | cluster/id, method = "REML", control = list(rel.tol = 1e-12, else 1e-10))')
cat(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE), "\n", sep = "")
