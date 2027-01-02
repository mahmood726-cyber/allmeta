# Synthetic follow-up to H009's exact k=2 reference; no clinical data or downloads.
# Run from any directory: Rscript --vanilla <this file>
for (p in c("metafor", "jsonlite")) {
  if (!requireNamespace(p, quietly = TRUE)) stop("Required installed package: ", p)
}
here <- dirname(normalizePath(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])))
cases <- list(
  list(id = "dominant-rct-k3", y = c(0, 3, -2), v = c(1e-6, 1, .5), obs = c(0, 1, 1), alpha = .25),
  list(id = "dominant-obs-k4", y = c(-1, .5, 2, -3), v = c(.3, .6, 1e-6, 1), obs = c(0, 0, 1, 1), alpha = .75),
  list(id = "dominant-middle-k5", y = c(2, -1, .2, 3, -.5), v = c(.4, .8, 1e-6, .3, 1), obs = c(0, 1, 0, 1, 1), alpha = .1),
  list(id = "dominant-null-k3", y = c(.1, .12, .08), v = c(1e-6, .5, 1), obs = c(0, 1, 1), alpha = .5)
)
for (i in seq_along(cases)) {
  cs <- cases[[i]]
  y <- cs$y; v <- cs$v; a <- ifelse(cs$obs == 1, cs$alpha, 1)
  tau2 <- metafor::rma.uni(yi = y, vi = v, method = "GENQ", weights = a / v)$tau2
  # GENQ's custom fitting weights are not the page's final power-prior weights.
  # At fixed tau2 the powered Gaussian likelihood is an FE model with variance (v + tau2)/a.
  pool <- metafor::rma.uni(yi = y, vi = (v + tau2) / a, method = "FE", test = "z")
  values <- c(tau2 = tau2, mu = as.numeric(pool$b), sePost = pool$se,
              ci_lo = pool$ci.lb, ci_hi = pool$ci.ub)
  stopifnot(all(is.finite(values)))
  cases[[i]]$expected <- as.list(values)
}
out <- list(
  R = R.version.string,
  packages = list(metafor = as.character(packageVersion("metafor")),
                  jsonlite = as.character(packageVersion("jsonlite"))),
  calls = c('metafor::rma.uni(yi = y, vi = v, method = "GENQ", weights = a / v)$tau2',
            'metafor::rma.uni(yi = y, vi = (v + tau2) / a, method = "FE", test = "z")'),
  tolerance_absolute = 1e-6,
  cases = cases
)
target <- file.path(here, "cross-design-genq-multistudy-reference.json")
jsonlite::write_json(out, target, auto_unbox = TRUE, pretty = TRUE, digits = NA)
cat(R.version.string, "\nmetafor", out$packages$metafor, "jsonlite", out$packages$jsonlite,
    "\nWrote", length(cases), "synthetic cases to", basename(target), "\n")
