# Runs netmeta::netpath (netmeta 3.9-0 or later) on Senn 2013 and on the stored simulated networks with heterogeneity.
#   Rscript path-netpath-check.R path-simulation.json [library folder that holds netmeta >= 3.9-0]
a <- commandArgs(TRUE)
if (length(a) > 1) .libPaths(c(a[2], .libPaths()))
suppressMessages({ library(netmeta); library(jsonlite) })
stopifnot(packageVersion("netmeta") >= "3.9-0")
cat("netmeta", as.character(packageVersion("netmeta")), "meta", as.character(packageVersion("meta")), "\n")
data(Senn2013)
nm <- netmeta(TE, seTE, treat1, treat2, studlab, data = Senn2013, common = TRUE, random = TRUE)
for (r in c(FALSE, TRUE)) {
  cat("Senn 2013, metf vs plac, random =", r, "\n")
  print(netpath(nm, random = r, node1 = "metf", node2 = "plac")$results, digits = 10)
}
s <- fromJSON(a[1], simplifyVector = FALSE)$sample
for (x in s) if (x$tau > 0) {
  d <- do.call(rbind, lapply(x$rows, function(r) data.frame(A = r$A, B = r$B, TE = r$te, seTE = r$se, study = r$study)))
  nm <- netmeta(TE, seTE, A, B, study, data = d, common = TRUE, random = TRUE, tau.preset = sqrt(x$tau2))
  q <- tryCatch(unlist(netpath(nm, random = TRUE, node1 = "a", node2 = "b")$results), error = function(e) conditionMessage(e))
  cat(x$scenario, "tau2", signif(x$tau2, 4), "page Q", x$path$Q, "df", x$path$df, "| netpath(random = TRUE)", q, "\n")
}
