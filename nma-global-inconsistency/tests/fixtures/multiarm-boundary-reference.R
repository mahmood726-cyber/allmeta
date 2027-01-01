# From repository root: Rscript --vanilla nma-global-inconsistency/tests/fixtures/multiarm-boundary-reference.R
# Offline generator; inputs live explicitly in the Node test, not in clinical data.
for (p in c("netmeta", "meta", "jsonlite")) {
  if (!requireNamespace(p, quietly = TRUE)) stop("Required installed package missing: ", p)
}
script <- normalizePath(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)), winslash = "/")
root <- normalizePath(file.path(dirname(script), "../../.."), winslash = "/")
node_test <- file.path(root, "hub/shared/tests/unit/nma-global-inconsistency-multiarm-boundary.test.mjs")
raw <- system2("node", c(shQuote(node_test), "--emit-inputs"), stdout = TRUE)
if (!is.null(attr(raw, "status"))) stop("Could not read synthetic test inputs")
inputs <- jsonlite::fromJSON(paste(raw, collapse = "\n"), simplifyVector = FALSE)

fit <- function(rows, independent) {
  d <- data.frame(
    study = vapply(rows, function(r) r[[1]], ""),
    t1 = vapply(rows, function(r) r[[2]], ""), t2 = vapply(rows, function(r) r[[3]], ""),
    te = vapply(rows, function(r) r[[4]], 0.0), se = vapply(rows, function(r) r[[5]], 0.0))
  if (independent) d$study <- paste0("independent", seq_len(nrow(d)))
  nm <- netmeta::netmeta(TE = d$te, seTE = d$se, treat1 = d$t1, treat2 = d$t2,
                        studlab = d$study, sm = "MD", common = TRUE, random = FALSE,
                        reference.group = "A")
  qd <- netmeta::decomp.design(nm)$Q.decomp
  extract <- function(label) list(Q = unname(qd[label, "Q"]), df = unname(qd[label, "df"]), p = unname(qd[label, "pval"]))
  result <- list(cons = extract("Total"), full = extract("Within designs"), between = extract("Between designs"),
                 effects = as.list(nm$TE.common[, "A"]))
  stopifnot(all(is.finite(unlist(result))))
  result
}
results <- lapply(inputs, function(c) list(id = c$id, multiarm = fit(c$rows, FALSE), independent = fit(c$rows, TRUE)))
reference <- list(
  R = R.version.string,
  packages = setNames(lapply(c("netmeta", "meta", "jsonlite"), function(p) as.character(utils::packageVersion(p))), c("netmeta", "meta", "jsonlite")),
  call = 'netmeta::netmeta(TE=d$te, seTE=d$se, treat1=d$t1, treat2=d$t2, studlab=d$study, sm="MD", common=TRUE, random=FALSE, reference.group="A"); netmeta::decomp.design(nm)$Q.decomp',
  scope = "Multi-arm R output versus documented page refusal; numeric agreement only for independent two-arm controls.",
  inputs = inputs, cases = results)
out <- file.path(dirname(script), "multiarm-boundary-reference.json")
writeLines(jsonlite::toJSON(reference, auto_unbox = TRUE, pretty = TRUE, digits = NA), out, useBytes = TRUE)
cat(R.version.string, "\n")
print(reference$packages)
for (r in results) cat(r$id, "multi-arm between Q/df/p:", unlist(r$multiarm$between),
                       "; independent:", unlist(r$independent$between), "\n")
