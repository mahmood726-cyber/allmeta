source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])), "../lib.R"))
library(pimeta)
cat("pimeta", as.character(packageVersion("pimeta")), "\n")
for (d in inp$datasets) {
  y <- num(d$y); se <- num(d$se)
  for (alpha in unlist(inp$alphas)) for (m in c("HTS", "HK", "SJ", "KR", "APX", "PL", "BC")) {
    g <- paste(d$id, alpha, m, sep = "|")
    fit <- try_(if (m %in% c("PL", "BC")) cima(y, se, alpha = alpha, method = m) else pima(y, se, alpha = alpha, method = m))
    for (f in c("muhat", "tau2h", "lpi", "upi", "lci", "uci")) {
      if (m %in% c("PL", "BC") && f %in% c("lpi", "upi")) next
      put(paste(g, f, sep = "|"), if (is.null(fit)) NULL else fit[[f]])
    }
  }
}
i <- 0
for (d in inp$datasets) {
  i <- i + 1
  if (length(d$y) > 12) next
  y <- num(d$y); se <- num(d$se); seed <- 1000L + (i - 1L); g <- paste(d$id, "0.05", "boot", sep = "|")
  RNGkind("Mersenne-Twister", "Inversion", "Rejection")
  fit <- try_(pima(y = y, se = se, alpha = 0.05, method = "boot", B = 6000L, seed = seed, parallel = FALSE, sampling = "table", nodes = 400L))
  for (f in c("muhat", "tau2h", "lpi", "upi", "lci", "uci")) put(paste(g, f, sep = "|"), if (is.null(fit)) NULL else fit[[f]])
}
save()
