# Run from the repository root; offline, synthetic inputs authored in the Node test.
# Rscript --vanilla nma-inconsistency/validate/netsplit-followup-reference.R
for (p in c("netmeta", "meta", "jsonlite")) {
  if (!requireNamespace(p, quietly = TRUE)) stop("Required installed package missing: ", p)
}
invisible(Sys.setlocale("LC_COLLATE", "C"))
test_file <- "hub/shared/tests/unit/nma-inconsistency-netsplit-followup.test.mjs"
out_file <- "nma-inconsistency/validate/netsplit-followup-reference.json"
stopifnot(file.exists(test_file), dir.exists(dirname(out_file)))
input_file <- tempfile(fileext = ".json")
status <- system2("node", c(shQuote(test_file), "--write-inputs", shQuote(input_file)))
if (status != 0L) stop("Node input export failed")
inputs <- jsonlite::read_json(input_file, simplifyVector = FALSE)
unlink(input_file)
results <- lapply(inputs, function(fixture) {
  d <- read.csv(text = fixture$csv, header = FALSE,
                col.names = c("A", "B", "te", "se", "study"))
  fit <- netmeta::netmeta(TE = d$te, seTE = d$se, treat1 = d$A, treat2 = d$B,
                         studlab = d$study, sm = "MD", common = TRUE, random = FALSE,
                         reference.group = "A")
  split <- netmeta::netsplit(fit, method = "Back-calculation", tol.direct = 0,
                            common = TRUE, random = FALSE)
  direct <- split$direct.common
  indirect <- split$indirect.common
  compare <- split$compare.common
  stopifnot(identical(direct$comparison, indirect$comparison),
            identical(direct$comparison, compare$comparison))
  keep <- which(is.finite(direct$TE) & is.finite(indirect$TE))
  rows <- lapply(keep, function(i) {
    pair <- strsplit(as.character(compare$comparison[i]), ":", fixed = TRUE)[[1]]
    stopifnot(length(pair) == 2L)
    sorted <- sort(pair)
    sign <- if (identical(pair, sorted)) 1 else -1
    values <- list(comparison = paste(sorted, collapse = " vs "),
                   direct = sign * direct$TE[i], directSE = direct$seTE[i],
                   indirect = sign * indirect$TE[i], indirectSE = indirect$seTE[i],
                   difference = sign * compare$TE[i], differenceSE = compare$seTE[i],
                   z = sign * compare$z[i], p = compare$p[i])
    stopifnot(all(is.finite(unlist(values[-1]))))
    values
  })
  rows <- rows[order(vapply(rows, `[[`, character(1), "comparison"))]
  stopifnot(length(rows) == 3L)
  list(id = fixture$id, splits = rows)
})
reference <- list(
  generated_date = as.character(Sys.Date()),
  R = R.version.string,
  packages = setNames(lapply(c("netmeta", "meta", "jsonlite"), function(p) as.character(packageVersion(p))),
                      c("netmeta", "meta", "jsonlite")),
  calls = c('netmeta::netmeta(TE=d$te, seTE=d$se, treat1=d$A, treat2=d$B, studlab=d$study, sm="MD", common=TRUE, random=FALSE, reference.group="A")',
            'netmeta::netsplit(fit, method="Back-calculation", tol.direct=0, common=TRUE, random=FALSE)'),
  scope = "Four synthetic independent two-arm networks; FE node splits only; signed effects normalized to lexical A vs B order.",
  absolute_tolerance = 1e-6, inputs = inputs, cases = results)
jsonlite::write_json(reference, out_file, auto_unbox = TRUE, pretty = TRUE, digits = NA)
cat("Wrote", out_file, "with", length(results), "synthetic cases\n")
cat(R.version.string, "\n")
print(reference$packages)
