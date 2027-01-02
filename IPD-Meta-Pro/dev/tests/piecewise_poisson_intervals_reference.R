# Reference for piecewise_poisson_intervals.test.cjs (R stats::glm, metafor).
# Within each trial: time is cut at m equal intervals up to tau (the 95th percentile of all times, type 7), each
# patient gives events and person-time per interval, and the log hazard ratio is the treatment coefficient of
#   glm(events ~ treatment + factor(interval) + offset(log(pt)), family = poisson)
# fitted to the per-arm, per-interval totals. Trials are pooled with rma(method = "REML"). A trial with no events in
# one arm is not fitted here (its maximum-likelihood value is infinite): the page uses the ratio of the overall rates
# with 0.5 added to both arms, which is reproduced below by hand.
# Run: node piecewise_poisson_intervals_data.cjs ; Rscript piecewise_poisson_intervals_reference.R
suppressMessages(library(metafor))
num <- function(x) formatC(x, digits = 15, format = "g")
d <- read.csv("piecewise_poisson_intervals_data.csv")
tau <- as.numeric(quantile(d$time, 0.95, type = 7))
out <- list(tau = tau, m = list())
for (m in c(3, 8, 20)) {
  w <- tau / m; rec <- list()
  for (sid in unique(d$study)) {
    s <- d[d$study == sid, ]; agg <- NULL
    for (j in 1:m) for (a in 0:1) {
      x <- s[s$treatment == a, ]
      pt <- sum(pmax(0, pmin(pmin(x$time, tau), j * w) - (j - 1) * w))
      ev <- sum(x$event == 1 & x$time <= tau & x$time > (j - 1) * w & x$time <= j * w)
      agg <- rbind(agg, data.frame(interval = j, treatment = a, ev = ev, pt = pt))
    }
    e1 <- sum(agg$ev[agg$treatment == 1]); e0 <- sum(agg$ev[agg$treatment == 0])
    if (e1 > 0 && e0 > 0) {
      keep <- sapply(1:m, function(j) sum(agg$ev[agg$interval == j]) > 0 && all(agg$pt[agg$interval == j] > 0))
      g <- agg[agg$interval %in% which(keep), ]
      f <- glm(ev ~ treatment + factor(interval) + offset(log(pt)), family = poisson, data = g,
               control = glm.control(epsilon = 1e-14, maxit = 200))
      rec[[sid]] <- list(study = sid, yi = unname(coef(f)["treatment"]), se = unname(sqrt(diag(vcov(f)))["treatment"]), corrected = FALSE)
    } else {
      pt1 <- sum(agg$pt[agg$treatment == 1]); pt0 <- sum(agg$pt[agg$treatment == 0])
      rec[[sid]] <- list(study = sid, yi = log((e1 + 0.5) / pt1) - log((e0 + 0.5) / pt0), se = sqrt(1 / (e1 + 0.5) + 1 / (e0 + 0.5)), corrected = TRUE)
    }
  }
  yi <- sapply(rec, function(r) r$yi); vi <- sapply(rec, function(r) r$se^2)
  fit <- rma(yi, vi, method = "REML", control = list(threshold = 1e-12, maxiter = 10000))
  out$m[[as.character(m)]] <- list(studies = unname(rec), logHR = as.numeric(fit$b[1]), se = as.numeric(fit$se), tau2 = as.numeric(fit$tau2))
}
js <- sapply(names(out$m), function(m) { o <- out$m[[m]]
  st <- sapply(o$studies, function(r) sprintf('{"study": "%s", "yi": %s, "se": %s, "corrected": %s}', r$study, num(r$yi), num(r$se), tolower(r$corrected)))
  sprintf('"%s": {"logHR": %s, "se": %s, "tau2": %s, "studies": [\n    %s]}', m, num(o$logHR), num(o$se), num(o$tau2), paste(st, collapse = ",\n    ")) })
writeLines(sprintf('{"tau": %s, "m": {\n  %s\n}}', num(out$tau), paste(js, collapse = ",\n  ")), "piecewise_poisson_intervals_reference.json")
