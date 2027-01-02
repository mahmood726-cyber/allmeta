# cinema/validate/cinema-reference.R: R reference for cinema/cinema-data.js.
# netmeta: network estimates, prediction intervals, study contributions (netcontrib, shortest path, study = TRUE),
# SIDE by back-calculation (netsplit) and the design-by-treatment test (decomp.design), common and random effects,
# on three networks shipped with netmeta. Writes cinema-reference.tsv (network, model, quantity, row, col, value).
# Run: Rscript cinema-reference.R  (netmeta 3.4-0 was used; the version is written to the file)
suppressMessages(library(netmeta))
# netmeta orders treatment labels with sort(): the order of "NRI" and "NaSSa" depends on the locale (C: NRI first, en_US: NaSSa first), which
# swapped the row and column of 7 comparisons of Linde2015 between the committed file (R 4.5.1, webR) and a run in a UTF-8 locale. Fix the order.
invisible(Sys.setlocale("LC_COLLATE", "C"))
out <- file("cinema-reference.tsv", "w")
put <- function(net, model, q, row, col, v) cat(net, model, q, row, col, format(v, digits = 15), sep = "\t", file = out, "\n")
cat("# netmeta", as.character(packageVersion("netmeta")), R.version.string, "\n", file = out)
inp <- file("cinema-input.tsv", "w")
cat("network\tstudy\tA\tB\test\tse\n", file = inp)
run <- function(id, d) {
  # page convention: estimate = B minus A; netmeta: TE = treat1 minus treat2
  for (k in seq_len(nrow(d))) cat(id, as.character(d$studlab[k]), as.character(d$treat2[k]), as.character(d$treat1[k]), format(d$TE[k], digits = 15), format(d$seTE[k], digits = 15), sep = "\t", file = inp, "\n")
  nm <- netmeta(TE, seTE, treat1, treat2, studlab, data = d, sm = "MD", common = TRUE, random = TRUE, prediction = TRUE)
  put(id, "random", "tau2", "", "", nm$tau2)
  dd <- decomp.design(nm)
  put(id, "common", "Qinc", "", "", dd$Q.decomp$Q[3]); put(id, "common", "dfinc", "", "", dd$Q.decomp$df[3]); put(id, "common", "pinc", "", "", dd$Q.decomp$pval[3])
  tr <- nm$trts
  for (model in c("common", "random")) {
    TE <- nm[[paste0("TE.", model)]]; lo <- nm[[paste0("lower.", model)]]; up <- nm[[paste0("upper.", model)]]
    for (i in seq_along(tr)) for (j in seq_along(tr)) if (i < j) {
      put(id, model, "TE", tr[i], tr[j], TE[i, j]); put(id, model, "lower", tr[i], tr[j], lo[i, j]); put(id, model, "upper", tr[i], tr[j], up[i, j])
      if (model == "random") { put(id, model, "pilower", tr[i], tr[j], nm$lower.predict[i, j]); put(id, model, "piupper", tr[i], tr[j], nm$upper.predict[i, j]) }
    }
    nc <- netcontrib(nm, method = "shortestpath", study = TRUE)[[paste0("study.", model)]]
    for (k in seq_len(nrow(nc))) put(id, model, "studycontrib", as.character(nc$comparison[k]), as.character(nc$study[k]), nc$contribution[k])
    ns <- netsplit(nm)
    cmp <- ns$comparison; di <- ns[[paste0("direct.", model)]]; ind <- ns[[paste0("indirect.", model)]]; cp <- ns[[paste0("compare.", model)]]; pr <- ns[[paste0("prop.", model)]]
    for (k in seq_along(cmp)) {
      # netsplit names a comparison "x:y" with the effect x minus y; the page reports the sorted pair, so turn it
      ab <- strsplit(cmp[k], ":", fixed = TRUE)[[1]]; flip <- which(tr == ab[1]) > which(tr == ab[2])
      key <- if (flip) paste(ab[2], ab[1], sep = ":") else cmp[k]
      turn <- function(z) if (flip) list(TE = -z$TE[k], lower = -z$upper[k], upper = -z$lower[k]) else list(TE = z$TE[k], lower = z$lower[k], upper = z$upper[k])
      put(id, model, "prop", key, "", pr[k])
      a <- turn(di); b <- turn(ind)
      for (f in c("TE", "lower", "upper")) { put(id, model, paste0("direct", f), key, "", a[[f]]); put(id, model, paste0("indirect", f), key, "", b[[f]]) }
      put(id, model, "sidep", key, "", cp$p[k])
    }
  }
}
data(Senn2013); run("Senn2013", Senn2013)
run("Senn2013twoarm", subset(Senn2013, studlab != "Willms1999"))
data(Linde2015)
p3 <- pairwise(treat = list(treatment1, treatment2, treatment3), event = list(resp1, resp2, resp3), n = list(n1, n2, n3), studlab = id, data = Linde2015, sm = "OR")
run("Linde2015", subset(as.data.frame(p3), !is.na(TE) & !is.na(seTE)))
close(out); close(inp)
