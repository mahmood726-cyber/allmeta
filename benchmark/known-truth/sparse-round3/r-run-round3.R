stopifnot(requireNamespace("metafor"), requireNamespace("meta"), requireNamespace("jsonlite"))
args <- commandArgs(TRUE)
d <- read.csv(args[1]); d <- d[d$rep <= as.integer(args[3]), ]
stopifnot(all(c("id", "rep", "study", "e1", "n1", "e0", "n0") %in% names(d)))
# Catch failures separately for each call; warnings are retained per output arm.
fit <- function(expr, extractor) {
  warnings <- character()
  tryCatch(withCallingHandlers({
    f <- force(expr); v <- as.numeric(extractor(f))
    if (length(v) != 3 || any(!is.finite(v)) || v[2] > v[3]) stop("no finite estimate/interval")
    list(ok=TRUE, est=v[1], lo=v[2], hi=v[3], warnings=warnings)
  }, warning=function(w) { warnings <<- c(warnings, conditionMessage(w)); invokeRestart("muffleWarning") }),
    error=function(e) list(ok=FALSE, reason=conditionMessage(e), warnings=warnings))
}
rf <- function(f) c(f$b[1], f$ci.lb[1], f$ci.ub[1])
common <- function(f) c(f$TE.common, f$lower.common, f$upper.common)
random <- function(f) c(f$TE.random, f$lower.random, f$upper.random)
records <- list()
for (x in split(d, interaction(d$id, d$rep, drop=TRUE))) {
  fits <- list(
    rma_default=fit(metafor::rma(measure="OR", ai=e1, n1i=n1, ci=e0, n2i=n0, data=x), rf),
    rma_knha=fit(metafor::rma(measure="OR", ai=e1, n1i=n1, ci=e0, n2i=n0, data=x, test="knha"), rf),
    rma_mh=fit(metafor::rma.mh(measure="OR", ai=e1, n1i=n1, ci=e0, n2i=n0, data=x), rf),
    metabin_common=fit(meta::metabin(e1, n1, e0, n0, data=x, sm="OR"), common),
    metabin_random=fit(meta::metabin(e1, n1, e0, n0, data=x, sm="OR"), random),
    metabin_random_hk=fit(meta::metabin(e1, n1, e0, n0, data=x, sm="OR", method.random.ci="HK"), random))
  if (all(x$e1 == 0 & x$e0 == 0)) fits <- lapply(fits, function(f) list(ok=FALSE, reason="no_events_in_any_study"))
  for (arm in names(fits)) records[[length(records)+1L]] <- c(list(id=x$id[1], rep=x$rep[1], arm=arm), fits[[arm]])
}
jsonlite::write_json(list(versions=list(R=R.version.string, metafor=as.character(packageVersion("metafor")),
  meta=as.character(packageVersion("meta"))), records=records), args[2], auto_unbox=TRUE, digits=17, null="null")
