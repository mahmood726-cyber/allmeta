# Black-box oracle for P24 required-quantile and order refusals. estmeansd is used as a black box only:
# its exported functions are called; no package source is read or ported. No installation or network.
# Regenerate (from the repo root):
#   Rscript --vanilla median-to-mean/tests/quantile-refusal-oracle.R > median-to-mean/tests/fixtures/quantile-refusal-oracle.json
stopifnot(as.character(packageVersion("estmeansd")) == "1.0.1")
base <- c(a = 2.1, q1 = 3.5, m = 4.8, q3 = 6.1, b = 9.9); n <- 50   # the page's default inputs
required <- list(C1 = c("a", "q1", "m", "q3", "b"), C2 = c("a", "m", "b"), C3 = c("q1", "m", "q3"))
rname <- c(a = "min.val", q1 = "q1.val", m = "med.val", q3 = "q3.val", b = "max.val")
cases <- list()
add <- function(id, scenario, kind, v) cases[[length(cases) + 1]] <<- list(id = id, scenario = scenario, kind = kind, v = v)
for (s in names(required)) {
  k <- required[[s]]
  for (i in seq_len(length(k) - 1)) {
    v <- base[k]; v[c(i, i + 1)] <- v[c(i + 1, i)]   # one adjacent pair swapped, everything else ordered
    add(paste(s, "order", k[i], k[i + 1], sep = "-"), s, "unordered", v)
    v <- base[k]; v[i] <- v[i + 1]                     # one adjacent tie, still in order
    add(paste(s, "tie", k[i], k[i + 1], sep = "-"), s, "tie", v)
  }
  for (f in k) { v <- base[k]; v[f] <- NA; add(paste(s, "missing", f, sep = "-"), s, "missing", v) }  # blank field
}
call <- function(fun, v) {
  args <- c(setNames(as.list(unname(v)), rname[names(v)]), list(n = n))   # a blank field is passed as NA
  if (fun == "bc.mean.sd") args$avoid.mc <- TRUE
  set.seed(156); warn <- character(0)
  r <- tryCatch(withCallingHandlers(do.call(getExportedValue("estmeansd", fun), args),
         warning = function(w) { warn <<- c(warn, conditionMessage(w)); invokeRestart("muffleWarning") }),
         error = function(e) list(error = conditionMessage(e)))
  if (!is.null(r$error)) return(list(verdict = "refuse", error = gsub("[[:space:]]+", " ", r$error)))
  list(verdict = "accept", est.mean = r$est.mean, est.sd = r$est.sd, tieWarning = any(grepl("equal to each other", warn)))
}
out <- lapply(cases, function(x) list(id = x$id, scenario = x$scenario, kind = x$kind,
  fields = lapply(as.list(x$v), function(z) if (is.na(z)) NULL else z),
  R = lapply(c(bc = "bc.mean.sd", qe = "qe.mean.sd", mln = "mln.mean.sd"), call, v = x$v)))
meta <- list(package = "estmeansd", version = as.character(packageVersion("estmeansd")), R = R.version.string, n = n,
  note = "a null field is blank on the page and NA in R; bc.mean.sd uses avoid.mc = TRUE")
cat(jsonlite::toJSON(list(meta = meta, cases = out), auto_unbox = TRUE, digits = 17, pretty = TRUE, null = "null"), "\n")
