# Synthetic draft fixture only. Base R check of the weighted-median display
# and simulated global p value, using the page's existing random stream.
# Run: Rscript --vanilla HTA/tests/mr-panel-reference.R HTA/tests/mr-panel-reference.csv
bx <- c(.21, .12, .3, .08, .17, .25, .11, .19, .28, .14)
sx <- c(.01, .012, .02, .009, .015, .011, .013, .01, .018, .012)
by <- c(.07, .03, .12, .01, .05, .1, .02, .08, .09, .06)
sy <- c(.02, .025, .03, .015, .02, .022, .03, .018, .025, .02)
w <- (bx / sy)^2
median_weighted <- function(theta) {
  o <- order(theta)
  mid <- (cumsum(w[o]) - w[o] / 2) / sum(w)
  approx(mid, theta[o], xout = .5, rule = 2)$y
}
# Preserve JavaScript double arithmetic before the signed bitwise mask.
# This deliberately checks the existing stream; R's set.seed is a different RNG.
normal_stream <- function(seed) {
  state <- seed
  uniform <- function() {
    product <- state * 1103515245
    state <<- (product + 12345) %% 2^31
    if (state == 0) 1e-10 else state / (2^31 - 1)
  }
  function() {
    if (state == 0) state <<- 12345
    u1 <- uniform()
    u2 <- uniform()
    sqrt(-2 * log(u1)) * cos(2 * pi * u2)
  }
}
estimate <- median_weighted(by / bx)
ivw <- lm(by ~ 0 + bx, weights = 1 / sy^2)
observed_q <- sum((residuals(ivw) / sy)^2)
out <- list()
for (seed in c(12345, 7)) for (iterations in c(500, 1000)) {
  draw <- normal_stream(seed)
  boot <- replicate(iterations, {
    ratios <- vapply(seq_along(bx), function(i) {
      y <- by[i] + draw() * sy[i]
      x <- bx[i] + draw() * sx[i]
      y / x
    }, numeric(1))
    median_weighted(ratios)
  })
  se <- sd(boot)
  ci <- estimate + c(-1, 1) * qnorm(.975) * se
  draw <- normal_stream(seed)
  simulated_q <- replicate(iterations, {
    y <- coef(ivw)[1] * bx + vapply(sy, function(s) draw() * s, numeric(1))
    fit <- lm(y ~ 0 + bx, weights = 1 / sy^2)
    sum((residuals(fit) / sy)^2)
  })
  out[[length(out) + 1]] <- data.frame(seed, iterations, estimate, se,
    lower = ci[1], upper = ci[2], p = 2 * pnorm(-abs(estimate / se)),
    global_p = mean(simulated_q >= observed_q))
}
result <- do.call(rbind, out)
write.csv(result, commandArgs(trailingOnly = TRUE)[1], row.names = FALSE)
cat(R.version.string, "\n")
print(result, digits = 16, row.names = FALSE)
