## Oracle for effect-size-converter/tests/esplus-b8-measures.test.cjs: metafor::escalc with its defaults
## (vtype "LS", correct = TRUE), run with Rscript. Measures the "From study data" panel lacked: SMD (Hedges' g from
## means, SDs and n) and the one-group MNLN, CVLN and SDLN. Inputs escalc stops on, or scores as NA/Inf, are
## recorded with yi/vi null and the R error message (if any).
## Usage: Rscript esplus-b8-oracle.R > esplus-b8-oracle.json
suppressMessages(library(metafor)); library(jsonlite)
cases <- list(
  list(measure = "SMD", m1i = 5.2, sd1i = 1.9, n1i = 12, m2i = 4.1, sd2i = 2.3, n2i = 15),
  list(measure = "SMD", m1i = -3, sd1i = 0.5, n1i = 3, m2i = 2, sd2i = 0.7, n2i = 2),
  list(measure = "SMD", m1i = 100, sd1i = 15, n1i = 250, m2i = 100.5, sd2i = 14, n2i = 260),
  list(measure = "SMD", m1i = 1e-8, sd1i = 2e-9, n1i = 40, m2i = 2e-8, sd2i = 3e-9, n2i = 41),
  list(measure = "SMD", m1i = 5, sd1i = 1, n1i = 1, m2i = 4, sd2i = 1, n2i = 2),
  list(measure = "SMD", m1i = 5, sd1i = 0, n1i = 10, m2i = 4, sd2i = 0, n2i = 10),
  list(measure = "MNLN", mi = 12.5, sdi = 4.2, ni = 30),
  list(measure = "MNLN", mi = 0.003, sdi = 0.001, ni = 8),
  list(measure = "MNLN", mi = -2, sdi = 1, ni = 10),
  list(measure = "MNLN", mi = 0, sdi = 1, ni = 10),
  list(measure = "CVLN", mi = 12.5, sdi = 4.2, ni = 30),
  list(measure = "CVLN", mi = 50, sdi = 0.5, ni = 2),
  list(measure = "CVLN", mi = 5, sdi = 1, ni = 1),
  list(measure = "SDLN", sdi = 4.2, ni = 30),
  list(measure = "SDLN", sdi = 1e-6, ni = 5),
  list(measure = "SDLN", sdi = 0, ni = 5))
out <- lapply(cases, function(x) {
  r <- tryCatch(suppressWarnings(do.call(escalc, x)), error = function(e) e)
  if (inherits(r, "error")) return(c(x, list(yi = NULL, vi = NULL, error = conditionMessage(r))))
  yi <- as.numeric(r$yi); vi <- as.numeric(r$vi)
  if (!is.finite(yi) || !is.finite(vi)) return(c(x, list(yi = NULL, vi = NULL, error = "NA or Inf")))
  s <- summary(r)
  c(x, list(yi = yi, vi = vi, sei = as.numeric(s$sei), ci.lb = as.numeric(s$ci.lb), ci.ub = as.numeric(s$ci.ub)))
})
cat(toJSON(list(source = sprintf("R %s, metafor %s, escalc defaults", getRversion(), packageVersion("metafor")), cases = out),
           digits = I(17), auto_unbox = TRUE, pretty = TRUE, null = "null"), "\n")
