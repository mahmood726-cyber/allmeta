## b5-input-parsing.R - reference fixture for tests/b5_input_parsing.test.cjs.
## R 4.3.3, IPDfromKM 0.1.10, survival 3.5-8. Run from km-reconstructor/tests/fixtures:
##   Rscript b5-input-parsing.R      -> b5-input-parsing.json
## The page's built-in example curve with digitiser overshoot (first point 1.002 on the 0..1 scale), reconstructed
## by IPDfromKM with maxy = 1 (the scale it is on) and maxy = 100 (the scale the page's "Auto" picked before the fix),
## and the same curve and table as R reads them from a semicolon / decimal-comma file (read.csv2).
suppressPackageStartupMessages({ library(IPDfromKM); library(survival); library(jsonlite) })
t <- c(0, 3, 6, 9, 12, 15, 18, 21, 24, 30, 36)
s <- c(1.002, 0.95, 0.88, 0.82, 0.75, 0.68, 0.62, 0.56, 0.5, 0.42, 0.35)
tr <- c(0, 6, 12, 18, 24, 36); nr <- c(200, 165, 125, 92, 60, 28)
fit <- function(d, trisk, nrisk, maxy) {
  ipd <- getIPD(preprocess(d, trisk = trisk, nrisk = nrisk, maxy = maxy))$IPD
  list(n = nrow(ipd), events = sum(ipd$status), time = ipd$time, status = ipd$status,
       median = unname(summary(survfit(Surv(time, status) ~ 1, data = ipd))$table["median"]))
}
## decimal-comma file with ';' separators, read as R users read such files
csv2 <- paste0(c("time;surv", paste(gsub(".", ",", t, fixed = TRUE), gsub(".", ",", c(1, s[-1]), fixed = TRUE), sep = ";")), collapse = "\n")
d2 <- read.csv2(text = csv2)
out <- list(
  overshoot_maxy1 = fit(data.frame(t, s), tr, nr, 1),
  overshoot_maxy100 = fit(data.frame(t, s), tr, nr, 100),
  csv2_text = csv2,
  csv2 = fit(d2, tr, nr, 1))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA), "b5-input-parsing.json")
cat("wrote b5-input-parsing.json\n")
