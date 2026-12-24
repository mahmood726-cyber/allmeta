# lane B (pimeta 1.1.4): running time and behaviour of the bootstrap when within-study SEs differ a lot / many studies
suppressMessages(library(pimeta)); options(digits = 10, width = 200)
f <- function(x) paste(formatC(as.numeric(x), digits = 9, format = "g"), collapse = " ")
run <- function(expr) withCallingHandlers(tryCatch(expr, error = function(e) { cat("  [ERROR]", conditionMessage(e), "\n"); NULL }),
  warning = function(w) { cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") })
go <- function(tag, y, se, ...) { t0 <- proc.time()[3]; r <- run(pima(y, se, seed = 1, ...)); el <- proc.time()[3] - t0
  cat(sprintf("%s: k=%d se ratio %.0f  sec %.1f  lpi upi lci uci %s  tau2 DL %s  draws: median %s max finite %s zero %d Inf %d NA %d\n", tag, length(y), max(se)/min(se), el, f(unlist(r[c("lpi", "upi", "lci", "uci")])), f(r$tau2h),
    f(median(r$rnd, na.rm = TRUE)), f(max(r$rnd[is.finite(r$rnd)])), sum(r$rnd == 0, na.rm = TRUE), sum(is.infinite(r$rnd)), sum(is.na(r$rnd)))); flush.console(); invisible(r) }
set.seed(1)
mk <- function(k, lo, hi, tau) { se <- exp(seq(log(lo), log(hi), length.out = k))[sample(k)]; list(y = rnorm(k, 0.2, sqrt(tau^2 + se^2)), se = se) }
cat("A. the pwchisq series: terms needed grows with the ratio of the largest to the smallest eigenvalue\n")
for (rat in c(10, 100, 1000, 1e4)) { lam <- exp(seq(0, log(rat), length.out = 8)); t0 <- proc.time()[3]; p <- run(pwchisq(sum(lam), lambda = lam, nu = rep(1, 8), delta = rep(0, 8))); cat("  ratio", rat, "prob", f(p), "sec", round(proc.time()[3] - t0, 3), "\n") }
cat("B. pima boot, default arguments\n")
d <- mk(10, 0.05, 0.5, 0.2); go("k10 ratio 10", d$y, d$se)
d <- mk(10, 0.03, 0.6, 0.2); go("k10 ratio 20", d$y, d$se)
d <- mk(30, 0.05, 0.5, 0.2); go("k30 ratio 10", d$y, d$se)
d <- mk(60, 0.05, 0.5, 0.2); go("k60 ratio 10", d$y, d$se)
d <- mk(10, 0.02, 0.8, 0.3); go("k10 ratio 40", d$y, d$se)
d <- mk(100, 0.05, 0.5, 0.2); go("k100 ratio 10", d$y, d$se)
d <- mk(8, 0.01, 1, 0.3); go("k8 ratio 100", d$y, d$se)
d <- mk(200, 0.05, 0.5, 0.2); go("k200 ratio 10", d$y, d$se)
d <- mk(8, 0.005, 1, 0.3); go("k8 ratio 200, maxit1 20000", d$y, d$se, maxit1 = 20000)
d <- mk(400, 0.05, 0.5, 0.2); go("k400 ratio 10", d$y, d$se)
cat("DONE\n")
