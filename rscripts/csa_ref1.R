# Lane D (csa): native references for the allmeta-side checks. clubSandwich 0.7.1, robumeta 2.1, metafor.
suppressPackageStartupMessages({library(metafor); library(robumeta); library(clubSandwich)})
options(digits = 10, width = 200)
for (p in c("clubSandwich","robumeta","metafor")) cat(p, as.character(packageVersion(p)), "\n"); cat(R.version.string, "\n")
data(corrdat, package = "robumeta")
pr <- function(lbl, expr) { cat("\n##", lbl, "\n"); r <- tryCatch(expr, error = function(e) { cat("ERROR:", conditionMessage(e), "\n"); NULL }, warning = function(w) { cat("WARNING:", conditionMessage(w), "\n"); NULL }); if (!is.null(r)) print(r); invisible(r) }
num <- function(x) paste(sprintf("%.12g", x), collapse = " ")

cat("\n==== A. predictor non-zero in ONE cluster (robu CORR, small = TRUE) ====\n")
ids <- sort(unique(corrdat$studyid))
for (target in ids[c(1, 4)]) {
  d <- corrdat; d$dum <- as.numeric(d$studyid == target)
  cat("\n# dummy for studyid", target, " (effects in that study:", sum(d$dum), ")\n")
  f <- tryCatch(robu(effectsize ~ dum, data = d, studynum = studyid, var.eff.size = var, rho = 0.8, small = TRUE, modelweights = "CORR"), error = function(e) { cat("robu ERROR:", conditionMessage(e), "\n"); NULL })
  if (!is.null(f)) { cat("robu b:", num(f$reg_table$b.r), "\nrobu SE:", num(f$reg_table$SE), "\nrobu df:", num(f$reg_table$dfs), "\nrobu p:", num(f$reg_table$prob), "\ntau2:", num(f$mod_info$tau.sq), "\n")
    pr("coef_test(robu, CR2)", as.data.frame(coef_test(f, vcov = "CR2")))
    pr("coef_test(robu, CR3)", as.data.frame(coef_test(f, vcov = "CR3")))
    pr("coef_test(robu, CR0)", as.data.frame(coef_test(f, vcov = "CR0"))) }
  f1 <- tryCatch(robu(effectsize ~ dum, data = d, studynum = studyid, var.eff.size = var, rho = 0.8, small = FALSE, modelweights = "CORR"), error = function(e) NULL)
  if (!is.null(f1)) cat("robu small=FALSE SE:", num(f1$reg_table$SE), " df:", num(f1$reg_table$dfs), " p:", num(f1$reg_table$prob), "\n")
  fh <- tryCatch(robu(effectsize ~ dum, data = d, studynum = studyid, var.eff.size = var, small = TRUE, modelweights = "HIER"), error = function(e) { cat("robu HIER ERROR:", conditionMessage(e), "\n"); NULL })
  if (!is.null(fh)) cat("HIER b:", num(fh$reg_table$b.r), " SE:", num(fh$reg_table$SE), " df:", num(fh$reg_table$dfs), " p:", num(fh$reg_table$prob), "\n")
}
cat("\n# the same coefficient from first principles: mean of study 4 minus the RVE pooled mean of the other studies\n")
d4 <- corrdat[corrdat$studyid == ids[4], ]; rest <- corrdat[corrdat$studyid != ids[4], ]
fr <- robu(effectsize ~ 1, data = rest, studynum = studyid, var.eff.size = var, rho = 0.8, small = TRUE)
cat("rest: b", num(fr$reg_table$b.r), "SE", num(fr$reg_table$SE), "tau2", num(fr$mod_info$tau.sq), "\n")
cat("study 4: mean", num(mean(d4$effectsize)), " mean v", num(mean(d4$var)), "\n")
cat("SE of the difference if study 4's mean has variance tau2 + mean(v) (rho = 1 upper bound):", num(sqrt(fr$reg_table$SE^2 + fr$mod_info$tau.sq + mean(d4$var))), "\n")

cat("\n==== B. covariate units (robu CORR): males x a, and males/10 + shift ====\n")
for (a in c(1e-3, 1, 1e3, 1e6, 1e9)) { d <- corrdat; d$m2 <- d$males * a
  f <- tryCatch(robu(effectsize ~ m2 + binge, data = d, studynum = studyid, var.eff.size = var, rho = 0.8, small = TRUE), error = function(e) { cat("a =", a, "robu ERROR:", conditionMessage(e), "\n"); NULL })
  if (!is.null(f)) cat("a =", a, " SE*a:", num(f$reg_table$SE[2] * a), " df:", num(f$reg_table$dfs[2]), " p:", num(f$reg_table$prob[2]), "\n") }
for (sh in c(0, 1976, 1e5, 1e7, 1e9)) { d <- corrdat; d$m2 <- d$males / 10 + sh
  f <- tryCatch(robu(effectsize ~ m2 + binge, data = d, studynum = studyid, var.eff.size = var, rho = 0.8, small = TRUE), error = function(e) { cat("shift =", sh, "robu ERROR:", conditionMessage(e), "\n"); NULL })
  if (!is.null(f)) cat("shift =", sh, " SE:", num(f$reg_table$SE[2]), " df:", num(f$reg_table$dfs[2]), " p:", num(f$reg_table$prob[2]), "\n") }

cat("\n==== C. CHE working model (vcalc + rma.mv ~1|study/esid) + coef_test CR2: outcome x s, variance components fixed at s^2 x scale-1 values ====\n")
dat <- dat.assink2016; dat$esid <- ave(seq_along(dat$study), dat$study, FUN = seq_along)
V1 <- vcalc(vi, cluster = study, obs = esid, data = dat, rho = 0.6)
r1 <- rma.mv(yi, V1, random = ~ 1 | study/esid, data = dat)
cat("scale 1: mu", num(coef(r1)), " sigma2", num(r1$sigma2), "\n")
for (s in c(1e-6, 1e-4, 1e-3, 3e-3, 1e-2, 1, 1e3, 1e6, 3e7, 1e8)) {
  d <- dat; d$yi <- dat$yi * s; d$vi <- dat$vi * s^2
  V <- vcalc(vi, cluster = study, obs = esid, data = d, rho = 0.6)
  r <- tryCatch(rma.mv(yi, V, random = ~ 1 | study/esid, data = d, sigma2 = r1$sigma2 * s^2), error = function(e) { cat("s =", s, "rma.mv ERROR:", conditionMessage(e), "\n"); NULL })
  if (is.null(r)) next
  for (type in c("CR2", "CR0", "CR1")) { ct <- tryCatch(coef_test(r, vcov = type, cluster = d$study), error = function(e) { cat("s =", s, type, "ERROR:", conditionMessage(e), "\n"); NULL })
    if (!is.null(ct)) cat("s =", s, type, " SE/s:", num(ct$SE / s), " df:", num(ct$df_Satt), " p:", num(ct$p_Satt), "\n") }
}
cat("\n# three-level model with diagonal V (multilevel-ma main / extras panel): rma.mv(yi, vi, random = ~1|study/esid)\n")
r3 <- rma.mv(yi, vi, random = ~ 1 | study/esid, data = dat)
for (s in c(1e-4, 1e-3, 3e-3, 1e-2, 1, 1e3, 3e7)) { d <- dat; d$yi <- dat$yi * s; d$vi <- dat$vi * s^2
  r <- tryCatch(rma.mv(yi, vi, random = ~ 1 | study/esid, data = d, sigma2 = r3$sigma2 * s^2), error = function(e) NULL); if (is.null(r)) { cat("s =", s, "rma.mv failed\n"); next }
  ct <- tryCatch(coef_test(r, vcov = "CR2", cluster = d$study), error = function(e) NULL)
  if (!is.null(ct)) cat("s =", s, "CR2 SE/s:", num(ct$SE / s), " df:", num(ct$df_Satt), " p:", num(ct$p_Satt), "\n") }

cat("\n==== D. Wald_test HTZ on robu CORR (the reference of open PR 883): outcome x s; covariate x a ====\n")
for (s in c(1e-6, 1e-4, 1e-3, 1e-2, 1, 1e3, 1e6)) { d <- corrdat; d$effectsize <- d$effectsize * s; d$var <- d$var * s^2
  f <- tryCatch(robu(effectsize ~ males + binge, data = d, studynum = studyid, var.eff.size = var, rho = 0.8, small = TRUE), error = function(e) NULL)
  if (is.null(f)) { cat("s =", s, "robu failed\n"); next }
  for (tt in c("HTZ", "Naive-F", "chi-sq")) { w <- tryCatch(Wald_test(f, constraints = constrain_zero(2:3), vcov = "CR2", test = tt), error = function(e) { cat("s =", s, tt, "ERROR:", conditionMessage(e), "\n"); NULL })
    if (!is.null(w)) cat("s =", s, tt, " F:", num(w$Fstat), " df_num:", num(w$df_num), " df_denom:", num(w$df_denom), " p:", num(w$p_val), "\n") } }
for (a in c(1e-3, 1, 1e3, 1e4, 1e5)) { d <- corrdat; d$m2 <- d$males * a
  f <- tryCatch(robu(effectsize ~ m2 + binge, data = d, studynum = studyid, var.eff.size = var, rho = 0.8, small = TRUE), error = function(e) { cat("a =", a, "robu ERROR:", conditionMessage(e), "\n"); NULL })
  if (is.null(f)) next
  w <- tryCatch(Wald_test(f, constraints = constrain_zero(2:3), vcov = "CR2", test = "HTZ"), error = function(e) { cat("a =", a, "HTZ ERROR:", conditionMessage(e), "\n"); NULL })
  if (!is.null(w)) cat("a =", a, "HTZ F:", num(w$Fstat), " df_denom:", num(w$df_denom), " p:", num(w$p_val), "\n") }
cat("\n# null value: Wald_test(constrain_equal / null_constant) for HTZ and EDT, null 0 vs 0.5\n")
f <- robu(effectsize ~ males + binge, data = corrdat, studynum = studyid, var.eff.size = var, rho = 0.8, small = TRUE)
Cm <- rbind(c(0, 1, 0), c(0, 0, 1))
for (nul in c(0, 0.5, 5)) for (tt in c("HTZ", "EDT", "chi-sq")) { w <- tryCatch(Wald_test(f, constraints = Cm, null_constant = c(nul, nul), vcov = "CR2", test = tt), error = function(e) { cat("null", nul, tt, "ERROR:", conditionMessage(e), "\n"); NULL })
  if (!is.null(w)) cat("null =", nul, tt, " F:", num(w$Fstat), " df_denom:", num(w$df_denom), " p:", num(w$p_val), "\n") }
cat("\nDONE\n")
