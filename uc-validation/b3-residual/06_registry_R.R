# R side for registry-pubbias: published-only and registry-complete pools (Paule-Mandel tau2, z CI, PI with t_{k-1}),
# measured shift, and Egger intercept p (lm of y/se on 1/se, t on k-2 df).  metafor 5.x.
suppressMessages(library(metafor))
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")
TOL <- 1e-12   # tight PM convergence; metafor's default tol is looser than the page's bisection (second pass below uses the default)
pool <- function(d) { f <- rma(d$est, sei = d$se, method = "PM", test = "z", control = if (TOL < 1e-6) list(tol = TOL) else list())
  k <- f$k; pi <- as.numeric(f$beta) + c(-1, 1) * qt(.975, k - 1) * sqrt(f$tau2 + f$se^2)
  data.frame(mu = as.numeric(f$beta), se = f$se, ciLo = f$ci.lb, ciHi = f$ci.ub, tau2 = f$tau2, I2 = f$I2, k = k, piLo = pi[1], piHi = pi[2]) }
out <- NULL
for (c in c("reg_case1", "reg_case2", "reg_case3")) {
  pub <- read.csv(paste0(c, "_pub.csv")); gh <- read.csv(paste0(c, "_ghost.csv"))
  p <- pool(pub); cm <- pool(rbind(pub, gh))
  eg <- summary(lm(I(est / se) ~ I(1 / se), data = pub))$coefficients
  out <- rbind(out, data.frame(case = c, quantity = c(paste0("pub_", names(p)), paste0("complete_", names(cm)), "shift", "egger_intercept", "egger_p"),
    R = c(unlist(p), unlist(cm), cm$mu - p$mu, eg[1, 1], eg[1, 4])))
}
print(out, digits = 10); write.csv(out, "06_registry_R.csv", row.names = FALSE)
TOL <- 1; out2 <- NULL   # same, metafor default PM convergence (control = list()), kept to show the size of the R-setting effect
for (c in c("reg_case1", "reg_case2", "reg_case3")) { pub <- read.csv(paste0(c, "_pub.csv")); gh <- read.csv(paste0(c, "_ghost.csv")); p <- pool(pub); cm <- pool(rbind(pub, gh))
  out2 <- rbind(out2, data.frame(case = c, quantity = c(paste0("pub_", names(p)), paste0("complete_", names(cm)), "shift"), R = c(unlist(p), unlist(cm), cm$mu - p$mu))) }
write.csv(out2, "06_registry_R_default_tol.csv", row.names = FALSE)
