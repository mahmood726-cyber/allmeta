# Black-box oracle: estmeansd::bc.mean.sd is called; its source is not read or ported.
# Local only; no installation or network. Writes JSON to stdout:
#   Rscript parity-boxcox-sampled-oracle.R > fixtures/boxcox-sampled-oracle.json
# Complements parity-boxcox-oracle.R (round-number grids) with quantiles taken from
# seeded samples, i.e. irregular non-round inputs. Numerical test vectors, not clinical data.
stopifnot(as.character(packageVersion("estmeansd")) == "1.0.1")
RNGkind("Mersenne-Twister", "Inversion", "Rejection")
cases <- list()
add_sample <- function(x, prefix) {
 q <- as.numeric(stats::quantile(x, c(0, .25, .5, .75, 1), type = 7))
 for (scenario in c("S1", "S2", "S3")) {
  z <- list(id = paste(prefix, scenario, sep = "-"), med.val = q[3], n = length(x))
  if (scenario != "S2") { z$min.val <- q[1]; z$max.val <- q[5] }
  if (scenario != "S1") { z$q1.val <- q[2]; z$q3.val <- q[4] }
  cases[[length(cases) + 1L]] <<- z
 }
}
# Sample from the bc.mean.sd help example (set.seed(1); rlnorm(100, 2.5, 1)).
set.seed(1); add_sample(stats::rlnorm(100, 2.5, 1), "help")
for (seed in c(2401L, 2402L)) for (n in c(5L, 30L, 100L, 500L))
 for (dist in c("lognormal", "gamma", "uniform")) {
  set.seed(seed)
  x <- switch(dist, lognormal = stats::rlnorm(n, 1, .5),
              gamma = stats::rgamma(n, 4, scale = 3), uniform = stats::runif(n, 1, 9))
  add_sample(x, paste(dist, seed, n, sep = "-"))
 }
# Skew probes: median close to the maximum (left skew) and far from it (strong right skew).
cases[[length(cases) + 1L]] <- list(id = "probe-left-skew", min.val = 1, med.val = 9, max.val = 10, n = 100)
cases[[length(cases) + 1L]] <- list(id = "probe-right-skew", min.val = 1, med.val = 2, max.val = 80, n = 100)
cases[[length(cases) + 1L]] <- list(id = "probe-geometric", min.val = 1, q1.val = 2, med.val = 4, q3.val = 8, max.val = 16, n = 50)
stopifnot(!anyDuplicated(vapply(cases, `[[`, "", "id")))
out <- lapply(cases, function(x) {
 id <- x$id; x$id <- NULL; set.seed(156)
 result <- tryCatch(do.call(estmeansd::bc.mean.sd, c(x, list(avoid.mc = TRUE, preserve.tail = FALSE))),
                    error = function(e) list(error = conditionMessage(e)))
 if (!is.null(result$bc.norm.rvs)) { result$used.mc <- length(result$bc.norm.rvs) > 1; result$bc.norm.rvs <- NULL }
 list(id = id, input = x, result = unclass(result))
})
meta <- list(estmeansd = as.character(packageVersion("estmeansd")), R = R.version.string,
             options = "avoid.mc=TRUE, preserve.tail=FALSE")
cat(jsonlite::toJSON(list(meta = meta, cases = out), auto_unbox = TRUE, digits = 17, pretty = TRUE, na = "null"))
