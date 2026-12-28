# Run from the checkout root with Rscript dose-response-ma/tests/pmdl-reference.R.
# Only the draft's repo-contained A/B rows and simulated extreme study X are used.
suppressPackageStartupMessages({ library(dosresmeta); library(metafor); library(jsonlite) })
make_study <- function(id, dose, cases, n, logrr, se) {
  data.frame(id = id, dose = dose, cases = cases, n = n, logrr = logrr, se = se, type = "cc")
}
A <- make_study("A", c(0, 9.06, 27), c(126, 61, 69), c(414, 261, 228), c(0, -.223144, -.0001), c(NA, .223338, .233752))
B <- make_study("B", c(0, 16.05, 46.425), c(77, 88, 24), c(258, 413, 202), c(0, -.430783, -1.07881), c(NA, .221305, .297565))
X <- make_study("X", 0:2, c(3, 50, 60), rep(100, 3), c(0, -4, -5), c(NA, sqrt(.1), sqrt(.1)))
fit <- function(d) dosresmeta(logrr ~ dose, id = id, type = type, cases = cases, n = n, se = se, data = d, method = "fixed")
individual <- lapply(list(A, B), fit)
yi <- vapply(individual, function(f) unname(coef(f)[1]), 0)
vi <- vapply(individual, function(f) unname(vcov(f)[1, 1]), 0)
pooled <- lapply(c("DL", "PM"), function(method) {
  f <- rma.uni(yi = yi, vi = vi, method = method, control = list(tol = 1e-12))
  list(slope = unname(coef(f)[1]), se = f$se, tau2 = f$tau2)
})
names(pooled) <- c("DL", "PM")
all <- fit(rbind(A, B, X))
stopifnot(length(all$bi) == 3L)
reference <- list(R = R.version.string, dosresmeta = as.character(packageVersion("dosresmeta")),
  metafor = as.character(packageVersion("metafor")), pooled = pooled,
  all_fixed = list(k = 3, slope = unname(coef(all)[1]), se = sqrt(vcov(all)[1, 1])))
write_json(reference, "dose-response-ma/tests/pmdl-reference.json", auto_unbox = TRUE, digits = NA, pretty = TRUE)
print(reference)
