suppressMessages({ library(jsonlite); library(BenfordTests); library(benford.analysis) })
a <- commandArgs(TRUE); sets <- fromJSON(a[1], simplifyVector = FALSE); out <- list()
for (s in sets) {
  x <- unlist(s$x); d <- as.integer(substr(formatC(abs(x), format = "e", digits = 15), 1, 1))
  cnt <- tabulate(d, 9)
  bt <- chisq.benftest(x, digits = 1, pvalmethod = "asymptotic")
  ba <- tryCatch(suppressWarnings(benford(x, number.of.digits = 1, sign = "positive", discrete = FALSE)), error = function(e) NULL)
  out[[length(out) + 1]] <- list(id = s$id, counts = cnt, bt_stat = as.numeric(bt$statistic), bt_p = bt$p.value,
    ba_mad = if (is.null(ba)) NULL else ba$MAD, ba_chisq = if (is.null(ba)) NULL else as.numeric(ba$stats$chisq$statistic), ba_p = if (is.null(ba)) NULL else ba$stats$chisq$p.value)
}
write_json(out, a[2], auto_unbox = TRUE, digits = NA, null = "null")
