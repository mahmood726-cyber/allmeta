# Synthetic-only follow-up: ML at extreme units, using an equivalent rescaled
# metafor call to avoid the raw-scale Fisher-scoring failure in the audit.
# Run from any directory: Rscript <path-to-this-file>
for (p in c("metafor", "jsonlite")) {
  if (!requireNamespace(p, quietly = TRUE)) stop("Required installed package: ", p)
}
here <- dirname(normalizePath(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])))
specs <- list(
  list(id = "equal-variance", scale = 1e75, y = c(-2, 0, 4), v = c(1, 1, 1)),
  list(id = "unequal-variance", scale = 1e75, y = c(-2, -0.5, 1, 3, 4), v = c(0.5, 1, 2, 0.75, 1.5)),
  list(id = "zero-heterogeneity", scale = 1e75, y = c(0.2, 0.2, 0.2, 0.2), v = c(1, 1, 1, 1))
)
exact_call <- 'metafor::rma.uni(yi = yi / scale, vi = vi / scale / scale, method = "ML", test = "z", control = list(threshold = 1e-12, maxiter = 10000))'
cases <- lapply(specs, function(s) {
  scale <- s$scale
  yi <- s$y * scale
  vi <- s$v * scale * scale
  f <- metafor::rma.uni(yi = yi / scale, vi = vi / scale / scale,
                       method = "ML", test = "z",
                       control = list(threshold = 1e-12, maxiter = 10000))
  list(id = s$id, scale = scale, y = s$y, v = s$v,
       reference = list(mu = unname(as.numeric(f$b)), se = unname(f$se),
                        tau2 = unname(f$tau2), lo = unname(f$ci.lb),
                        hi = unname(f$ci.ub), logLik = as.numeric(logLik(f))))
})
out <- list(R = R.version.string,
            packages = list(metafor = as.character(packageVersion("metafor")),
                            jsonlite = as.character(packageVersion("jsonlite"))),
            call = exact_call,
            units = "mu, se and CI divided by scale; tau2 divided by scale twice; logLik plus n*log(scale)",
            tolerance = 1e-6, cases = cases)
jsonlite::write_json(out, file.path(here, "everything-model-extreme-scale-reference.json"),
                     auto_unbox = TRUE, pretty = TRUE, digits = NA)
cat(out$R, "\nmetafor", out$packages$metafor, "jsonlite", out$packages$jsonlite,
    "\n", exact_call, "\nWrote", length(cases), "synthetic references\n")
