suppressMessages({ library(jsonlite); library(BenfordTests); library(benford.analysis) })
a <- commandArgs(TRUE); sets <- fromJSON(a[1], simplifyVector = FALSE); out <- list()
for (s in sets) {
  x <- unlist(s$x)
  # first digit of the decimal value, 15 significant digits (0.0006 is a 6): what a person reads and what the page counts
  d <- as.integer(substr(formatC(abs(x), format = "e", digits = 14), 1, 1)); cnt <- tabulate(d, 9)
  # the first digit the two packages compute: x / 10^floor(log10(x)), which drifts (0.0006 / 1e-4 = 5.999999999999999)
  dpkg <- floor(abs(x) / 10^floor(log10(abs(x)))); drift <- sum(dpkg != d)
  ch <- suppressWarnings(chisq.test(cnt, p = log10(1 + 1 / (1:9))))
  mad <- mean(abs(cnt / sum(cnt) - log10(1 + 1 / (1:9))))
  bt <- chisq.benftest(x, digits = 1, pvalmethod = "asymptotic")
  ba <- tryCatch(suppressWarnings(benford(x, number.of.digits = 1, sign = "positive", discrete = FALSE)), error = function(e) NULL)
  out[[length(out) + 1]] <- list(id = s$id, counts = cnt, drift = drift, base_stat = as.numeric(ch$statistic), base_p = ch$p.value, base_mad = mad, bt_stat = as.numeric(bt$statistic), bt_p = bt$p.value,
    ba_mad = if (is.null(ba)) NULL else ba$MAD, ba_chisq = if (is.null(ba)) NULL else as.numeric(ba$stats$chisq$statistic), ba_p = if (is.null(ba)) NULL else ba$stats$chisq$p.value)
}
write_json(out, a[2], auto_unbox = TRUE, digits = NA, null = "null")
