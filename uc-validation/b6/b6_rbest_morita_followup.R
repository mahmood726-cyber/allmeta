## Follow-up to b6_rbest_checks.R: does the page-vs-RBesT Morita/ELIR gap follow the number of mixture components?
## Same AS data and priors; one seed; same gMAP draws refitted with 2, 3 and 4 beta components (RBesT mixfit / automixfit).
suppressPackageStartupMessages(library(RBesT)); cat("RBesT", as.character(packageVersion("RBesT")), "\n")
d <- data.frame(study = 1:8, r = c(23,12,19,9,39,6,9,10), n = c(107,44,51,39,139,20,78,35))
set.seed(20261104)
fit <- gMAP(cbind(r, n - r) ~ 1 | study, data = d, family = binomial, tau.dist = "HalfNormal", tau.prior = 1, beta.prior = cbind(0, 2), chains = 4, iter = 20000, warmup = 5000)
cat("page: robust ESS moment 5.63037 morita 47.0483 elir 24.1897 | MAP ESS moment 24.2190 morita 55.2775 elir 34.6892 | MAP mean 0.258527\n")
for (nc in 2:4) { m <- mixfit(fit, Nc = nc, constrain_gt1 = TRUE); rb <- robustify(m, weight = 0.2, mean = 0.5)
  cat(sprintf("Nc=%d: MAP mean %.4f | MAP ESS moment %.3f morita %.3f elir %.3f | robust ESS moment %.3f morita %.3f elir %.3f\n", nc, summary(m)["mean"],
      ess(m, "moment"), ess(m, "morita"), ess(m, "elir"), ess(rb, "moment"), ess(rb, "morita"), ess(rb, "elir"))) }
a <- automixfit(fit); cat("automixfit chose", length(a[1,]), "components\n")
