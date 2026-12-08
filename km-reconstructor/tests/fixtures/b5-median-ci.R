## b5-median-ci.R - reference fixture for tests/b5_median_ci.test.cjs.
## R 4.3.3, IPDfromKM 0.1.10, survival 3.5-8. Run from km-reconstructor/tests/fixtures:
##   Rscript b5-median-ci.R      -> b5-median-ci.json
## 40 simulated trials (set.seed(20261208)): exponential event and uniform censoring times; the digitised curve is the
## true KM read at a time grid (rounded to 4 decimals) and the at-risk table is the true count at 4-7 table times.
## Each is reconstructed with IPDfromKM (preprocess + getIPD) and summarised with survival::survfit: the median and its
## 95% CI exactly as print(survfit) / summary(survfit)$table report them (log transform, Greenwood variance).
suppressPackageStartupMessages({ library(IPDfromKM); library(survival); library(jsonlite) })
set.seed(20261208)
g <- function(x) sprintf("%.15g", x)
out <- list()
for (k in 1:40) {
  n <- sample(c(15, 40, 120, 300), 1); rate <- runif(1, 0.02, 0.2); fu <- sample(c(24, 36, 60), 1)
  ev <- rexp(n, rate); ce <- runif(n, fu / 3, fu); tt <- pmin(ev, ce); st <- as.numeric(ev <= ce)
  f0 <- survfit(Surv(tt, st) ~ 1)
  grid <- sort(unique(c(0, round(seq(0, max(tt), length.out = sample(15:40, 1)), 2))))
  S <- round(summary(f0, times = grid, extend = TRUE)$surv, 4)
  tr <- round(seq(0, max(tt) * 0.9, length.out = sample(4:7, 1)), 1)
  nr <- vapply(tr, function(t) sum(tt >= t), 0)
  r <- tryCatch({
    ipd <- getIPD(preprocess(data.frame(grid, S), trisk = tr, nrisk = nr, maxy = 1))$IPD
    tb <- summary(survfit(Surv(time, status) ~ 1, data = ipd))$table
    na <- function(x) if (is.na(x)) NULL else unname(x)
    list(refused = FALSE, n = nrow(ipd), events = sum(ipd$status), median = na(tb["median"]),
         lcl = na(tb["0.95LCL"]), ucl = na(tb["0.95UCL"]))
  }, error = function(e) list(refused = TRUE))
  out[[k]] <- c(list(id = paste0("sim", k), curve_txt = paste(g(grid), g(S), sep = ", ", collapse = "\n"),
                     risk_txt = paste(g(tr), g(nr), sep = ", ", collapse = "\n")), r)
}
## edge: median exactly 0.5 on a plateau (midpoint rule), and survival 0 (log CI undefined there)
half <- list(time = c(1:5, rep(10, 5)), status = c(rep(1, 5), rep(0, 5)))
tbh <- summary(survfit(Surv(half$time, half$status) ~ 1))$table
allev <- list(time = 1:20, status = rep(1, 20))
tba <- summary(survfit(Surv(allev$time, allev$status) ~ 1))$table
na <- function(x) if (is.na(x)) NULL else unname(x)
ipds <- list(c(half, list(id = "plateau_half", median = na(tbh["median"]), lcl = na(tbh["0.95LCL"]), ucl = na(tbh["0.95UCL"]))),
             c(allev, list(id = "all_events", median = na(tba["median"]), lcl = na(tba["0.95LCL"]), ucl = na(tba["0.95UCL"]))))
writeLines(toJSON(list(cases = out, ipds = ipds), auto_unbox = TRUE, digits = NA, null = "null"), "b5-median-ci.json")
cat("wrote b5-median-ci.json\n")
