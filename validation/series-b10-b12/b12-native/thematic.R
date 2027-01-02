# Counts the typed quotations by theme and code in base R and compares them with the page. usage: Rscript thematic.R <folder>
library(jsonlite)
dir <- commandArgs(TRUE)[1]; P <- fromJSON(file.path(dir, "thematic_page.json"), simplifyVector = FALSE)
sep <- "\u0001"; f <- function(rows, k) vapply(rows, function(r) enc2utf8(as.character(r[[k]])), "")
flat <- function(e) {  # exported file, back to one line per quotation
  o <- character(0)
  for (i in seq_along(e$keys)) { th <- e$values[[i]]; for (j in seq_along(th$keys)) for (q in th$values[[j]]) { v <- setNames(q$values, unlist(q$keys)); o <- c(o, paste(v$study, v$quote, th$keys[[j]], e$keys[[i]], sep = sep)) } }
  enc2utf8(o)
}
ok <- c(export = 0, tree = 0, table = 0, reload = 0); n <- 0; quotes <- 0; cells <- 0; bad <- character(0)
one <- function(rows, page) {
  study <- f(rows, "study"); study[study == ""] <- "\u2014"; want <- paste(study, f(rows, "quote"), f(rows, "code"), f(rows, "theme"), sep = sep)
  tab <- table(paste(f(rows, "theme"), f(rows, "code"), sep = sep)); w <- setNames(as.integer(tab), names(tab))
  g <- setNames(vapply(page$tree, function(r) as.integer(r$count), 1L), vapply(page$tree, function(r) enc2utf8(paste(r$theme, r$code, sep = sep)), ""))
  shown <- vapply(page$rows, function(r) enc2utf8(paste(unlist(r), collapse = sep)), "")
  cells <<- cells + length(w); quotes <<- quotes + length(rows)
  c(export = identical(sort(want, method = "radix"), sort(flat(page$exported), method = "radix")),
    tree = !anyDuplicated(names(g)) && setequal(names(g), names(w)) && all(g[names(w)] == w),
    table = identical(shown, paste(study, f(rows, "code"), f(rows, "theme"), sep = sep)))
}
for (i in seq_along(P)) { p <- P[[i]]
  for (r in list(list(p$typed, p$first), list(p$rest, p$after))) if (!is.null(r[[2]])) { n <- n + 1; v <- one(r[[1]], r[[2]]); ok[names(v)] <- ok[names(v)] + v; if (!all(v)) bad <- c(bad, sprintf("project %d: %s", i, paste(names(v)[!v], collapse = " "))) }
  ok["reload"] <- ok["reload"] + isTRUE(p$reloadSame) }
res <- list(R = R.version.string, projects = length(P), states = n, quotations_typed = sum(vapply(P, function(p) length(p$typed), 1L)), theme_code_counts = cells, agree = as.list(ok), bad = as.list(head(bad, 20)))
writeLines(toJSON(res, auto_unbox = TRUE, pretty = TRUE), file.path(dir, "thematic_result.json")); print(ok); cat(n, "states,", length(P), "projects,", res$quotations_typed, "quotations,", cells, "counts\n"); if (length(bad)) { print(head(bad)); quit(status = 1) }
stopifnot(ok[c("export", "tree", "table")] == n, ok["reload"] == length(P))
