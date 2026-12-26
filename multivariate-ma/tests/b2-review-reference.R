# B2 review of PR #810: independent metafor reference for the page's REML fit, ML estimator, common-effect (FE)
# means and Cochran Q on Berkey 1998 and eight simulated bivariate data sets (k = 2 .. 40, within-study r from
# -0.7 to 0.95, a null-heterogeneity set, and two sets on a large / small outcome scale).
# Run from the repository root:  Rscript multivariate-ma/tests/b2-review-reference.R
# Writes multivariate-ma/tests/b2-review-reference.json (a committed fixture). Needs metafor and jsonlite.
# REML / ML: rma.mv(yi, V, mods = ~ outcome - 1, random = ~ outcome | study, struct = "UN"), nlminb with
# rel.tol = 1e-10; when nlminb does not converge the error is recorded (status "error") instead of a fit.
# Q: qtest.mvmeta definition, Q = r' V^-1 r at the FE means (df 2k - 2), per outcome sum (y_ij - mu_j)^2 / v_ij.
suppressPackageStartupMessages({ library(metafor); library(jsonlite) })
set.seed(810)
mk <- function(k, rw, tau, rb, vlo, vhi, scale = 1) {
  v1 <- runif(k, vlo, vhi); v2 <- runif(k, vlo, vhi); cv <- rw * sqrt(v1 * v2)
  G <- matrix(c(tau[1]^2, rb * tau[1] * tau[2], rb * tau[1] * tau[2], tau[2]^2), 2)
  Lg <- t(chol(G + diag(1e-14, 2)))
  y <- t(sapply(1:k, function(i) { S <- matrix(c(v1[i], cv[i], cv[i], v2[i]), 2); c(0.3, -0.2) + Lg %*% rnorm(2) + t(chol(S)) %*% rnorm(2) }))
  list(y1 = y[, 1] * scale, y2 = y[, 2] * scale, v1 = v1 * scale^2, v2 = v2 * scale^2, cv = cv * scale^2)
}
b <- metadat::dat.berkey1998
sets <- list(
  berkey = list(y1 = b$yi[b$outcome == "PD"], y2 = b$yi[b$outcome == "AL"], v1 = b$v1i[b$outcome == "PD"], v2 = b$v2i[b$outcome == "AL"], cv = b$v2i[b$outcome == "PD"]),
  k3_r0 = mk(3, 0, c(.3, .2), .5, .01, .1), k8_r06 = mk(8, .6, c(.2, .3), .7, .01, .08), k20_rm07 = mk(20, -.7, c(.15, .25), -.4, .02, .2),
  k40_r095 = mk(40, .95, c(.1, .1), .9, .01, .05), k10_null = mk(10, .5, c(1e-6, 1e-6), 0, .05, .1), k2 = mk(2, .3, c(.3, .3), .5, .01, .05),
  k12_big = mk(12, .4, c(.2, .3), .3, .01, .1, scale = 300), k12_small = mk(12, .4, c(.2, .3), .3, .01, .1, scale = 0.002))
out <- lapply(names(sets), function(nm) {
  d <- sets[[nm]]; k <- length(d$y1)
  long <- data.frame(study = rep(1:k, each = 2), outcome = factor(rep(c("o1", "o2"), k)), yi = as.vector(rbind(d$y1, d$y2)))
  V <- bldiag(lapply(1:k, function(i) matrix(c(d$v1[i], d$cv[i], d$cv[i], d$v2[i]), 2)))
  fitm <- function(method) {
    f <- try(rma.mv(yi, V, mods = ~ outcome - 1, random = ~ outcome | study, struct = "UN", data = long, method = method,
      control = list(rel.tol = 1e-10, iter.max = 5000, eval.max = 10000)), silent = TRUE)
    if (inherits(f, "try-error")) return(list(status = "error", error = trimws(as.character(f))))
    list(status = "ok", mu = as.numeric(coef(f)), se = as.numeric(f$se), tau2 = f$tau2, rho = f$rho, logLik = as.numeric(logLik(f)))
  }
  fe <- rma.mv(yi, V, mods = ~ outcome - 1, data = long)
  r <- long$yi - rep(coef(fe), k)
  Q <- c(as.numeric(t(r) %*% solve(V) %*% r), sum((d$y1 - coef(fe)[1])^2 / d$v1), sum((d$y2 - coef(fe)[2])^2 / d$v2))
  list(name = nm, data = d, REML = fitm("REML"), ML = fitm("ML"), FE = list(mu = as.numeric(coef(fe)), se = as.numeric(fe$se)), Q = Q)
})
res <- list(generated_by = "multivariate-ma/tests/b2-review-reference.R", R = R.version.string,
  metafor = as.character(packageVersion("metafor")), sets = out)
writeLines(toJSON(res, digits = NA, auto_unbox = TRUE), "multivariate-ma/tests/b2-review-reference.json")
