# Offline reference: installed pimeta's compiled bootstrap, not bootport.R.
# From repo root: Rscript --vanilla prediction-interval-ma/validate/pimeta-bootstrap-native.R
for (p in c("pimeta", "jsonlite")) {
  if (!requireNamespace(p, quietly = TRUE)) stop(paste("Required local package missing:", p))
}
script <- sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])
here <- dirname(normalizePath(script, winslash = "/"))
RNGkind("Mersenne-Twister", "Inversion", "Rejection")
# Invented inputs only. These same literal vectors/options are pinned in the Node test.
cases <- list(
  list(id = "three-mixed", y = c(-0.3, 0.2, 0.8), se = c(0.2, 0.3, 0.25), alpha = 0.05, seed = 42L),
  list(id = "four-heterogeneous", y = c(-0.8, -0.1, 0.5, 1.2), se = c(0.15, 0.35, 0.2, 0.45), alpha = 0.1, seed = 3141592L),
  list(id = "six-low-spread", y = c(0.1, 0.12, 0.08, 0.11, 0.09, 0.13), se = c(0.2, 0.25, 0.3, 0.22, 0.27, 0.18), alpha = 0.05, seed = 20261229L)
)
fields <- c("muhat", "tau2h", "lpi", "upi", "lci", "uci", "nup", "nuc")
records <- lapply(cases, function(s) {
  # Each call seeds its own RNG; parallel=FALSE uses one compiled sampler thread.
  fit <- pimeta::pima(y = s$y, se = s$se, alpha = s$alpha, method = "boot",
                      B = 6000L, seed = s$seed, parallel = FALSE,
                      sampling = "table", nodes = 400L)
  stopifnot(all(is.finite(unlist(fit[fields]))), length(fit$rnd) == 6000L,
            all(is.finite(fit$rnd)), all(fit$rnd >= 0))
  # A small reference: endpoints use all 6000 draws; retain eight to check stream alignment.
  list(id = s$id, y = s$y, se = s$se,
       options = list(method = "boot", B = 6000L, seed = s$seed,
                      alpha = s$alpha, sampling = "table", nodes = 400L),
       expected = fit[fields], first_draws = head(fit$rnd, 8L))
})
out <- list(
  provenance = list(R = R.version.string,
                    packages = list(pimeta = as.character(packageVersion("pimeta")),
                                    jsonlite = as.character(packageVersion("jsonlite"))),
                    RNGkind = RNGkind(),
                    call = paste('pimeta::pima(y = s$y, se = s$se, alpha = s$alpha, method = "boot",',
                                 'B = 6000L, seed = s$seed, parallel = FALSE, sampling = "table", nodes = 400L)'),
                    source = "Explicit synthetic inputs; installed compiled pimeta; no bootport.R"),
  tolerance = 1e-6, cases = records)
jsonlite::write_json(out, file.path(here, "pimeta-bootstrap-native.json"),
                     auto_unbox = TRUE, pretty = TRUE, digits = 17)
cat(R.version.string, "| pimeta", as.character(packageVersion("pimeta")),
    "| wrote", length(records), "synthetic cases\n")
