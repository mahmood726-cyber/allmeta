# Synthetic one-event CM.EL likelihood checks; no fitted-variance parity claim.
# From repo root: Rscript --vanilla rare-events-glmm/tests/cmel-one-event-oracle.R
options(warn = 2)
packages <- c('metafor', 'BiasedUrn', 'jsonlite')
for (p in packages) if (!requireNamespace(p, quietly = TRUE)) stop('Missing package: ', p)
args <- commandArgs(trailingOnly = FALSE)
script <- sub('^--file=', '', args[grepl('^--file=', args)])
stopifnot(length(script) == 1L)
output <- file.path(dirname(normalizePath(script)), 'fixtures', 'cmel-one-event-oracle.json')

# Each row is [events_T, n_T, events_C, n_C]. Explicit software inputs only.
cases <- list(
  list(id = 'balanced-ridge', ridge = TRUE, beta = 0,
       rows = list(c(1,40,0,40), c(0,60,1,60), c(1,90,0,90), c(0,120,1,120))),
  list(id = 'allocation-offset-ridge', ridge = TRUE, beta = -log(2),
       rows = list(c(1,80,0,40), c(0,120,1,60), c(1,180,0,90), c(0,240,1,120))),
  list(id = 'varying-allocation', ridge = FALSE, beta = -0.4,
       rows = list(c(1,30,0,60), c(0,100,1,50), c(1,75,0,100), c(0,150,1,60)))
)

# This is rma.glmm's exact conditional negative log likelihood, evaluated at
# fixed parameters. It avoids the nonidentifiable joint optimizer/Hessian.
# The internal API is version-recorded; changed arguments fail closed.
reference <- function(rows, beta, tau2) {
  d <- do.call(rbind, rows)
  nll <- metafor:::.dnchg(
    parms = if (tau2 == 0) beta else c(beta, log(tau2)),
    ai = d[,1], bi = d[,2] - d[,1], ci = d[,3], di = d[,4] - d[,3],
    X.fit = matrix(1, nrow(d), 1), random = tau2 > 0,
    verbose = FALSE, digits = list(fit = 12, est = 12, var = 12),
    dnchgcalc = 'dFNCHypergeo', dnchgprec = 1e-12,
    intCtrl = list(lower = -Inf, upper = Inf, rel.tol = 1e-12, subdivisions = 1000L)
  )
  stopifnot(length(nll) == 1L, is.finite(nll))
  nll
}
for (i in seq_along(cases)) {
  c <- cases[[i]]
  points <- list()
  for (offset in c(0, 0.7)) for (tau2 in c(0, 0.25, 4)) {
    beta <- c$beta + offset
    points[[length(points) + 1L]] <- list(beta = beta, tau2 = tau2,
                                        nll = reference(c$rows, beta, tau2))
  }
  if (c$ridge) stopifnot(all(abs(vapply(points[1:3], `[[`, numeric(1), 'nll') -
                                    length(c$rows) * log(2)) < 1e-10))
  cases[[i]]$points <- points
}
out <- list(
  scope = 'Fixed-parameter CM.EL negative log likelihood; one event per study; no unique variance or SE claim',
  R = R.version.string,
  packages = setNames(lapply(packages, function(p) as.character(utils::packageVersion(p))), packages),
  call = paste(deparse(body(reference), width.cutoff = 100L), collapse = '\n'),
  tolerance_absolute = 1e-6,
  cases = cases
)
jsonlite::write_json(out, output, auto_unbox = TRUE, pretty = TRUE, digits = NA)
cat(R.version.string, '\n')
for (p in packages) cat(p, out$packages[[p]], '\n')
cat('Wrote 3 synthetic cases, 18 fixed-parameter likelihood evaluations to', output, '\n')
