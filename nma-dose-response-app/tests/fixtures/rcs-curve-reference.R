# Run from any directory with Rscript --vanilla; local packages only.
# Inputs live in the Node test; no research data and no package installation.
for (pkg in c('Hmisc', 'jsonlite')) {
  if (!requireNamespace(pkg, quietly=TRUE)) stop('Required local package missing: ', pkg)
}
script <- sub('^--file=', '', grep('^--file=', commandArgs(FALSE), value=TRUE)[1])
here <- dirname(normalizePath(script, mustWork=TRUE))
input_file <- file.path(here, '..', '..', '..', 'hub', 'shared', 'tests', 'unit',
                        'nma-dose-response-app-rcs-curve-r.test.mjs')
node <- Sys.which('node')
if (!nzchar(node)) stop('Node is required to read the explicit test inputs')
raw <- system2(node, c(shQuote(input_file), '--inputs'), stdout=TRUE)
if (!is.null(attr(raw, 'status'))) stop('Input export failed')
cases <- jsonlite::fromJSON(paste(raw, collapse='\n'), simplifyVector=FALSE)
results <- lapply(cases, function(input) {
  dose <- unlist(input$dose)
  value <- unlist(input$value)
  weight <- unlist(input$weight)
  knots <- unlist(input$knots)
  basis <- function(x) {
    X <- Hmisc::rcspline.eval(x, knots=knots, inclx=TRUE, norm=0)
    if (input$freeBaseline) X <- cbind(1, X)
    X
  }
  X <- basis(dose)
  fit <- stats::lm.wfit(x=X, y=value, w=weight)
  stopifnot(fit$rank == ncol(X), all(is.finite(fit$coefficients)))
  list(input=input, coefficients=unname(fit$coefficients),
       sse=sum(weight * fit$residuals^2),
       predictions=as.numeric(basis(unlist(input$predictDose)) %*% fit$coefficients))
})
out <- list(
  versions=list(R=R.version.string, stats=as.character(packageVersion('stats')),
                Hmisc=as.character(packageVersion('Hmisc')), jsonlite=as.character(packageVersion('jsonlite'))),
  call='X <- Hmisc::rcspline.eval(dose, knots=knots, inclx=TRUE, norm=0); if (freeBaseline) X <- cbind(1, X); fit <- stats::lm.wfit(x=X, y=value, w=weight)',
  prediction_call='basis(predictDose) %*% fit$coefficients',
  tolerance=list(absolute=1e-6, reason='Deterministic weighted least squares; no optimizer tolerance'),
  cases=results)
jsonlite::write_json(out, file.path(here, 'rcs-curve-reference.json'),
                     auto_unbox=TRUE, pretty=TRUE, digits=NA)
cat(R.version.string, '; Hmisc ', as.character(packageVersion('Hmisc')),
    '; jsonlite ', as.character(packageVersion('jsonlite')), '\n', sep='')
cat(out$call, '\nWrote ', length(results), ' synthetic cases\n', sep='')
