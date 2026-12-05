# [B4] reference for hub/shared/tests/unit/b4-nma-metareg-scale.test.mjs (bug C15: shared/nma-meta-regression.js
# is not equivariant to the unit of the effect or of the covariate).
#
# A three-treatment network (A, B, C; 18 two-arm studies, reference A, covariate = year) is fitted as netmetareg's
# consistency model with independent slopes:
#   yi = d[trtB] - d[trtA] + (x - xbar) * (g[trtB] - g[trtA]) + delta_i + e_i,  d[A] = g[A] = 0,
# (REML and ML) at  effects and SEs x 1, x 1e-6, x 1e-8   and   covariate x 1e-6, x 1e6.
# With two-arm studies only, Sigma = diag(sei^2 + tau2) and this is exactly netmetareg's model.
#
# Primary reference ("r"): base R, tau2 = root of the analytic REML/ML score (uniroot in the data's own units),
# estimates and SEs by GLS at that tau2. Cross-checks: metafor::rma.mv with the network design matrix and
# random = ~ 1 | study, refitted at that tau2 (must reproduce the SEs), and netmeta::netmetareg at x 1. rma.mv's own
# optimiser is recorded for information only: it is not unit-free (tau2 = 0 at effects x 1e-6 and x 1e-8; covariate
# x 1e-6 refused as "Model matrix not of full rank"), i.e. R has the two C15 defects too, so it is not the reference.
# (metafor::rma with this design stops at a lower restricted likelihood, tau2 0.0712 with logLik -1.5526 against
# 0.2117 at 0.00858, so it is not used.) "r_mapped" is the x 1 reference mapped by the model's exact equivariance
# (tau2 x ce^2, g x ce / cx, SEs likewise); "r_vs_mapped_max_rel" shows that the direct reference is equivariant.
#
# digits = I(17): the JSON round-trips the doubles.
# Run from the repository root:  Rscript tests/fixtures/b4-nma-metareg-scale-reference.R
suppressMessages({ library(metafor); library(netmeta); library(jsonlite) })

yi <- c(0.63079461175948381, 0.88158516731113201, 0.66462684545665973, -0.057514926977455638, 0.84714960087090729,
        0.32500062938779589, 0.33827151600271466, 1.1019338459894061, 0.15446189779788252, 0.58171478416770694,
        0.78520580027252440, 0.33930976014584302, 0.18649035263806579, 1.1054107981547714, 0.52382233742624529,
        -0.013593666441738650, 0.73727701861411332, 0.14763316597789522)
sei <- c(0.17163425195030868, 0.28374749990180137, 0.11480235257185996, 0.20829554684460164, 0.12063521086238325,
         0.39184150947257879, 0.23555728723295033, 0.28151079881936314, 0.33394371042959392, 0.24223239952698350,
         0.20873917401768266, 0.12758237570524217, 0.35026042661629619, 0.15365472054108978, 0.13661985588259995,
         0.23689704965800046, 0.13420766624622046, 0.33184863822534683)
x <- c(1990, 1997, 2004, 2011, 1993, 2000, 2007, 2014, 1996, 2003, 2010, 1992, 1999, 2006, 2013, 1995, 2002, 2009)
trtA <- c("A", "A", "B", "A", "A", "B", "A", "A", "B", "A", "A", "B", "A", "A", "B", "A", "A", "B")
trtB <- c("B", "C", "C", "B", "C", "C", "B", "C", "C", "B", "C", "C", "B", "C", "C", "B", "C", "C")
study <- paste0("S", seq_along(yi) - 1)

design <- function(xx) {
  xc <- xx - mean(xx)
  ind <- function(t) (trtB == t) - (trtA == t)
  cbind(dB = ind("B"), dC = ind("C"), gB = ind("B") * xc, gC = ind("C") * xc)
}
# Primary reference, base R only: tau2 is the root of the analytic (REML or ML) score, found by uniroot in units of
# the data (bracket from mean(v), tol = 1e-15 * the bracket), so it is unit-free; estimates and SEs are the GLS ones
# at that tau2. Two-arm studies only, so Sigma = diag(v + tau2).
gls <- function(y, v, X, t2) {
  w <- 1 / (v + t2); XtWX <- crossprod(X, w * X); cv <- solve(XtWX); b <- drop(cv %*% crossprod(X, w * y))
  list(b = b, cv = cv, w = w, r = y - drop(X %*% b))
}
score <- function(y, v, X, t2, method) {
  g <- gls(y, v, X, t2)
  if (method == "ML") return(0.5 * (sum(g$w^2 * g$r^2) - sum(g$w)))
  W <- diag(g$w); P <- W - W %*% X %*% g$cv %*% t(X) %*% W
  0.5 * (sum((P %*% y)^2) - sum(diag(P)))
}
base_fit <- function(y, s, xx, method) {
  X <- design(xx); v <- s^2
  if (score(y, v, X, 0, method) <= 0) t2 <- 0 else {
    hi <- mean(v); while (score(y, v, X, hi, method) > 0) hi <- hi * 2
    t2 <- uniroot(function(t) score(y, v, X, t, method), c(0, hi), tol = 1e-15 * hi, maxiter = 10000)$root
  }
  g <- gls(y, v, X, t2); se <- sqrt(diag(g$cv))
  list(tau2 = t2, dB = g$b[["dB"]], dC = g$b[["dC"]], gB = g$b[["gB"]], gC = g$b[["gC"]],
       se_dB = se[["dB"]], se_dC = se[["dC"]], se_gB = se[["gB"]], se_gC = se[["gC"]])
}
# Cross-checks with metafor::rma.mv (network design, random = ~ 1 | study): (a) refit at the base-R tau2 with sigma2
# fixed (pure GLS: must reproduce the base-R estimates and SEs), (b) rma.mv's own REML/ML optimiser, recorded for
# information only: it is not unit-free (it returns tau2 = 0 at effects x 1e-6 and x 1e-8, and refuses covariate
# x 1e-6 as "Model matrix not of full rank": the same two defects as C15).
mv_check <- function(y, s, xx, method, t2) {
  X <- design(xx); v <- s^2
  fixed <- tryCatch({ m <- rma.mv(y, v, mods = X, intercept = FALSE, random = ~ 1 | study, sigma2 = t2, method = method)
    se <- setNames(as.numeric(m$se), colnames(X)); b <- setNames(as.numeric(coef(m)), colnames(X))
    list(gB = b[["gB"]], gC = b[["gC"]], se_gB = se[["gB"]], se_gC = se[["gC"]]) },
    error = function(e) list(error = conditionMessage(e)))
  own <- tryCatch({ m <- rma.mv(y, v, mods = X, intercept = FALSE, random = ~ 1 | study, method = method)
    list(tau2 = m$sigma2, se_gC = as.numeric(m$se[4])) }, error = function(e) list(error = conditionMessage(e)))
  list(rma_mv_at_tau2 = fixed, rma_mv_own_optimiser = own)
}
cases <- list(
  list(name = "effects_x1",    ce = 1,    cx = 1),
  list(name = "effects_x1e-6", ce = 1e-6, cx = 1),
  list(name = "effects_x1e-8", ce = 1e-8, cx = 1),
  list(name = "covariate_x1e-6", ce = 1, cx = 1e-6),
  list(name = "covariate_x1e6",  ce = 1, cx = 1e6)
)
rel <- function(a, b) if (a == b) 0 else abs(a - b) / abs(b)
ref <- list(data = list(study = study, trtA = trtA, trtB = trtB, yi = yi, sei = sei, x = x), cases = list())
for (method in c("REML", "ML")) {
  b1 <- base_fit(yi, sei, x, method)
  for (cs in cases) {
    y <- yi * cs$ce; s <- sei * cs$ce; xx <- x * cs$cx
    d <- base_fit(y, s, xx, method)
    # the model's exact equivariance applied to the x 1 fit: tau2 x ce^2, d x ce, g x ce / cx, SEs likewise
    mapped <- list(tau2 = b1$tau2 * cs$ce^2, gB = b1$gB * cs$ce / cs$cx, gC = b1$gC * cs$ce / cs$cx,
                   se_gB = b1$se_gB * cs$ce / cs$cx, se_gC = b1$se_gC * cs$ce / cs$cx)
    ref$cases[[paste(method, cs$name)]] <- c(list(method = method, name = cs$name, ce = cs$ce, cx = cs$cx, r = d,
      r_mapped = mapped, r_vs_mapped_max_rel = max(mapply(rel, unlist(d[names(mapped)]), unlist(mapped)))),
      mv_check(y, s, xx, method, d$tau2))
  }
}
# netmeta::netmetareg cross-check at x 1 (its design is the one above for two-arm data).
net <- netmeta(TE = yi, seTE = sei, treat1 = trtB, treat2 = trtA, studlab = study, reference.group = "A",
               common = FALSE, random = TRUE, data = data.frame(yi, sei, trtA, trtB, study, x))
net$data$covariate <- x[match(as.character(net$data$.studlab), study)] - round(mean(x))
nmr <- netmetareg(net, covar = covariate, method.tau = "REML", reference.group = "A", consistency = TRUE,
                  assumption = "independent")
bn <- coef(nmr); names(bn) <- gsub("`", "", names(bn)); sen <- sqrt(diag(vcov(nmr))); names(sen) <- names(bn)
ref$netmetareg_x1_REML <- list(tau2 = nmr$tau2, gB = bn[["B:covariate"]], gC = bn[["C:covariate"]],
  se_gB = sen[["B:covariate"]], se_gC = sen[["C:covariate"]])
ref$versions <- list(R = paste(R.version$major, R.version$minor, sep = "."),
  metafor = as.character(packageVersion("metafor")), netmeta = as.character(packageVersion("netmeta")),
  jsonlite = as.character(packageVersion("jsonlite")))

out <- "tests/fixtures/b4-nma-metareg-scale-reference.json"
writeLines(toJSON(ref, digits = I(17), auto_unbox = TRUE, pretty = TRUE), out)
cat("wrote", out, "\n")
for (k in names(ref$cases)) {
  cc <- ref$cases[[k]]; d <- cc$r; f <- cc$rma_mv_at_tau2; own <- cc$rma_mv_own_optimiser
  cat(sprintf("%-22s base R: tau2 %.17g gC %.17g se_gC %.17g | vs equivariance-mapped x1: %.2g | rma.mv at tau2: %s | rma.mv own: %s
",
    k, d$tau2, d$gC, d$se_gC, cc$r_vs_mapped_max_rel,
    if (is.null(f$error)) sprintf("se_gC rel %.2g", rel(f$se_gC, d$se_gC)) else paste("ERROR", f$error),
    if (is.null(own$error)) sprintf("tau2 %.10g", own$tau2) else paste("ERROR", own$error)))
}
b <- ref$cases[["REML effects_x1"]]$r
cat(sprintf("netmetareg x1 REML: tau2 %.17g (base R %.17g)  gC %.17g (%.17g)  se_gC %.17g (%.17g)
",
            ref$netmetareg_x1_REML$tau2, b$tau2, ref$netmetareg_x1_REML$gC, b$gC, ref$netmetareg_x1_REML$se_gC, b$se_gC))
