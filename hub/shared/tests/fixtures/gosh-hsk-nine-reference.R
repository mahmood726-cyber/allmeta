# Synthetic nine-study HSk enumeration; no clinical data or network access.
# Run from any directory: Rscript path/to/gosh-hsk-nine-reference.R
for (p in c("metafor", "jsonlite")) {
  if (!requireNamespace(p, quietly = TRUE)) stop("Required installed package: ", p)
}
script <- sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE))
stopifnot(length(script) == 1L)
cases <- list(
  list(id = "mixed_precision", yi = c(-.8, .1, .6, -.3, 1.2, .4, -.5, .9, .2),
       sei = c(.08, .4, .15, .3, .12, .5, .2, .25, .1)),
  list(id = "zero_heterogeneity", yi = c(.20, .21, .19, .22, .18, .205, .195, .215, .185),
       sei = c(.1, .2, .15, .3, .12, .25, .18, .22, .16)),
  list(id = "outlier_last", yi = c(-.12, .08, .04, -.06, .11, -.03, .02, .09, 2.4),
       sei = c(.15, .2, .12, .18, .25, .14, .3, .16, .1))
)
control <- list(threshold = 1e-10, tol = 1e-10, maxiter = 1000)
results <- lapply(cases, function(d) {
  fit <- metafor::rma(yi = d$yi, sei = d$sei, method = "HSk", control = control)
  g <- metafor::gosh(fit, subsets = 2^length(d$yi) - 1, parallel = "no", progbar = FALSE)
  mask <- as.integer(g$incl %*% 2^(seq_along(d$yi) - 1))
  stopifnot(nrow(g$res) == 511L, all(g$fit), !anyNA(g$res),
            identical(sort(mask), seq_len(511L)),
            all(g$res$k == rowSums(g$incl)))
  list(id = d$id, yi = d$yi, sei = d$sei, mask = mask, size = g$res$k,
       estimate = g$res$estimate, QE = g$res$QE, I2 = g$res$I2,
       H2 = g$res$H2, tau2 = g$res$tau2)
})
out <- list(schema = "gosh-hsk-nine-reference-v1", R = R.version.string,
            metafor = as.character(utils::packageVersion("metafor")),
            jsonlite = as.character(utils::packageVersion("jsonlite")),
            call = paste('fit <- metafor::rma(yi = d$yi, sei = d$sei, method = "HSk",',
                         'control = list(threshold = 1e-10, tol = 1e-10, maxiter = 1000));',
                         'metafor::gosh(fit, subsets = 2^length(d$yi) - 1, parallel = "no", progbar = FALSE)'),
            cases = results)
dest <- file.path(dirname(normalizePath(script)), "gosh-hsk-nine-reference.json")
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA), dest, useBytes = TRUE)
cat(out$R, "| metafor", out$metafor, "| jsonlite", out$jsonlite, "\n")
cat("Wrote 3 synthetic cases, 1533 subset fits to", dest, "\n")
