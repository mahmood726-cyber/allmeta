## b5-two-arm.R - reference fixture for tests/b5_two_arm.test.cjs.
## R 4.3.3, IPDfromKM 0.1.10, survival 3.5-8. Run from km-reconstructor/tests/fixtures:
##   Rscript b5-two-arm.R      -> b5-two-arm.json
## Two-arm comparison as IPDfromKM::survreport(ipd1, ipd2, arms = 2) reports it (coxph(Surv(time, status) ~ treat),
## Efron ties: log HR, SE, "Logrank test p-value" = summary(fit)$sctest) plus the 95% CI, the Wald p and survdiff.
##  - "radiation": IPDfromKM's own example (Radiationdata: radiotherapy vs radiotherapy plus cetuximab, with the
##    published numbers at risk), each arm reconstructed with preprocess + getIPD;
##  - 25 simulated two-arm trials (set.seed(20261209)), each arm digitised from its true KM and at-risk table;
##  - IPD-level cases: heavy ties, times 1e-10 apart (merged by survival's timefix), no events in one arm.
suppressPackageStartupMessages({ library(IPDfromKM); library(survival); library(jsonlite) })
g <- function(x) sprintf("%.15g", x)
na <- function(x) if (length(x) == 0 || is.na(x)) NULL else unname(x)
stats <- function(ipd1, ipd2) {
  d <- rbind(data.frame(time = ipd1$time, status = ipd1$status, treat = 0), data.frame(time = ipd2$time, status = ipd2$status, treat = 1))
  fit <- suppressWarnings(coxph(Surv(time, status) ~ treat, data = d)); s <- summary(fit)
  ld <- survdiff(Surv(time, status) ~ treat, data = d)
  est <- sum(d$status[d$treat == 1]) > 0 && sum(d$status[d$treat == 0]) > 0
  list(n1 = nrow(ipd1), n2 = nrow(ipd2), beta = if (est) na(coef(fit)) else NULL, se = if (est) na(sqrt(fit$var[1, 1])) else NULL,
       hr = if (est) na(s$conf.int[1, 1]) else NULL, lo = if (est) na(s$conf.int[1, 3]) else NULL, hi = if (est) na(s$conf.int[1, 4]) else NULL,
       wald_p = if (est) na(s$coefficients[1, 5]) else NULL,
       score_chisq = na(s$sctest[["test"]]), score_p = na(s$sctest[["pvalue"]]),
       lr_chisq = na(ld$chisq), lr_p = na(pchisq(ld$chisq, 1, lower.tail = FALSE)),
       lr_obs = unname(ld$obs), lr_exp = unname(ld$exp))
}
arm <- function(t, s, maxy, trisk, nrisk) {
  ipd <- getIPD(preprocess(data.frame(t, s), trisk = trisk, nrisk = nrisk, maxy = maxy))$IPD
  list(curve_txt = paste(g(t), g(s), sep = ", ", collapse = "\n"), risk_txt = paste(g(trisk), g(nrisk), sep = ", ", collapse = "\n"),
       maxy = maxy, ipd = ipd)
}
rd <- Radiationdata
a1 <- arm(rd$radio$V1, rd$radio$V2, 100, rd$trisk[1:6], rd$nrisk.radio)   # 6 at-risk counts for 8 table times: the first 6, as IPDfromKM's example
a2 <- arm(rd$radioplus$V1, rd$radioplus$V2, 100, rd$trisk[1:6], rd$nrisk.radioplus)
pairs <- list(c(list(id = "radiation", arm1 = a1[1:3], arm2 = a2[1:3]), stats(a1$ipd, a2$ipd)))
set.seed(20261209)
sim_arm <- function(n, rate, fu) {
  ev <- rexp(n, rate); ce <- runif(n, fu / 3, fu); tt <- pmin(ev, ce); st <- as.numeric(ev <= ce)
  f0 <- survfit(Surv(tt, st) ~ 1)
  grid <- sort(unique(c(0, round(seq(0, max(tt), length.out = sample(15:40, 1)), 2))))
  S <- round(summary(f0, times = grid, extend = TRUE)$surv, 4)
  tr <- round(seq(0, max(tt) * 0.9, length.out = sample(4:7, 1)), 1)
  arm(grid, S, 1, tr, vapply(tr, function(t) sum(tt >= t), 0))
}
for (k in 1:25) {
  n <- sample(c(30, 80, 150, 300), 1); rate <- runif(1, 0.02, 0.15); fu <- sample(c(24, 36, 60), 1)
  r <- tryCatch({ b1 <- sim_arm(n, rate, fu); b2 <- sim_arm(n, rate * runif(1, 0.4, 1.3), fu)
    c(list(id = paste0("sim", k), arm1 = b1[1:3], arm2 = b2[1:3]), stats(b1$ipd, b2$ipd)) }, error = function(e) NULL)
  if (!is.null(r)) pairs[[length(pairs) + 1]] <- r
}
ipd <- function(time, status) data.frame(time = time, status = status)
ipds <- list(
  c(list(id = "ties", arm1 = ipd(rep(1:5, each = 4), rep(c(1, 1, 0, 1), 5)), arm2 = ipd(rep(1:5, each = 3), rep(c(1, 0, 0), 5))),
    stats(ipd(rep(1:5, each = 4), rep(c(1, 1, 0, 1), 5)), ipd(rep(1:5, each = 3), rep(c(1, 0, 0), 5)))),
  c(list(id = "near_ties", arm1 = ipd(c(1, 2, 3, 4, 5, 6), c(1, 1, 1, 0, 1, 0)), arm2 = ipd(c(1 + 1e-10, 2 + 1e-10, 3.5, 4, 5 + 1e-10, 7), c(1, 0, 1, 1, 1, 0))),
    stats(ipd(c(1, 2, 3, 4, 5, 6), c(1, 1, 1, 0, 1, 0)), ipd(c(1 + 1e-10, 2 + 1e-10, 3.5, 4, 5 + 1e-10, 7), c(1, 0, 1, 1, 1, 0)))),
  c(list(id = "no_events_arm2", arm1 = ipd(1:8, c(1, 1, 0, 1, 1, 0, 1, 0)), arm2 = ipd(1:6, rep(0, 6))),
    stats(ipd(1:8, c(1, 1, 0, 1, 1, 0, 1, 0)), ipd(1:6, rep(0, 6)))))
writeLines(toJSON(list(pairs = pairs, ipds = ipds), auto_unbox = TRUE, digits = NA, null = "null", dataframe = "columns"), "b5-two-arm.json")
cat("wrote b5-two-arm.json:", length(pairs), "reconstructed pairs\n")
