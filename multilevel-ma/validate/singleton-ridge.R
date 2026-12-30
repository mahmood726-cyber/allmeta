# Offline synthetic singleton-cluster REML ridge; run from the repository root.
for (p in c("metafor", "jsonlite")) {
  if (!requireNamespace(p, quietly = TRUE)) stop("Missing installed package: ", p)
}
output <- "multilevel-ma/validate/singleton-ridge.json"
if (file.exists(output)) stop("Refusing to overwrite an existing reference: ", output)
cases <- list(
  list(id = "equal_variances", y = c(-1, 0, 2, 3), v = rep(0.1, 4)),
  list(id = "unequal_variances", y = c(-0.8, 0.1, 0.7, 1.5), v = c(0.04, 0.09, 0.16, 0.25)),
  list(id = "zero_heterogeneity", y = rep(0.2, 3), v = c(0.02, 0.06, 0.1))
)
calls <- c(
  'metafor::rma.uni(yi=y, vi=v, data=d, method="REML", test="z", control=list(threshold=1e-12, maxiter=10000))',
  'metafor::rma.mv(yi=y, V=v, random=~1|cluster/id, data=d, method="REML", test="z", sigma2=allocation, control=list(rel.tol=1e-12))'
)
values <- function(f, sigma2) list(mu = as.numeric(coef(f)), se = as.numeric(f$se),
  tau2 = sum(sigma2), logLik = as.numeric(logLik(f)), sigma2 = unname(sigma2))
results <- lapply(cases, function(cs) {
  d <- data.frame(y = cs$y, v = cs$v, cluster = seq_along(cs$y), id = seq_along(cs$y))
  u <- metafor::rma.uni(yi=y, vi=v, data=d, method="REML", test="z",
                       control=list(threshold=1e-12, maxiter=10000))
  # Evaluate three fixed allocations of the independently fitted univariate
  # total. Optimizing two nonidentifiable components would not select a true split.
  allocations <- list(between_only = c(u$tau2, 0), within_only = c(0, u$tau2),
                      midpoint = rep(u$tau2 / 2, 2))
  fits <- lapply(allocations, function(allocation) {
    f <- metafor::rma.mv(yi=y, V=v, random=~1|cluster/id, data=d,
      method="REML", test="z", sigma2=allocation, control=list(rel.tol=1e-12))
    values(f, f$sigma2)
  })
  fits <- c(list(univariate = values(u, c(u$tau2))), fits)
  # Fail closed if R does not establish the claimed ridge at the test tolerance.
  for (f in fits) for (key in c("mu", "se", "tau2", "logLik")) {
    stopifnot(is.finite(f[[key]]), abs(f[[key]] - fits$univariate[[key]]) <= 1e-6)
  }
  list(id = cs$id, y = cs$y, v = cs$v, fits = fits)
})
jsonlite::write_json(list(provenance = list(R = R.version.string,
  packages = list(metafor = as.character(packageVersion("metafor")),
                  jsonlite = as.character(packageVersion("jsonlite"))),
  calls = calls, allocation_order = "between, within", tolerance_absolute = 1e-6,
  data = "Three synthetic inputs written in singleton-ridge.R and multilevel-ma-singleton-ridge.test.mjs"),
  cases = results), output, auto_unbox = TRUE, pretty = TRUE, digits = NA)
cat(R.version.string, "\nmetafor", as.character(packageVersion("metafor")),
    "\nWrote", output, "\n")
