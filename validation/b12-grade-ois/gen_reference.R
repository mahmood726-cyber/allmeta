# Reference values for shared/grade-ois.js, computed only with base R.
# Rscript gen_reference.R > reference.json
suppressWarnings(library(jsonlite))
exact_power <- function(n, p0, p1, alpha) {
  zc <- qnorm(1 - alpha / 2); x <- 0:n
  d0 <- dbinom(x, n, p0); d1 <- dbinom(x, n, p1); tot <- 0
  for (a in x) {
    pb <- (a + x) / (2 * n); v <- pb * (1 - pb) * 2 / n
    z <- ifelse(v > 0, abs(a / n - x / n) / sqrt(v), 0)
    tot <- tot + d0[a + 1] * sum(d1[z > zc])
  }
  tot
}
g <- expand.grid(p0 = c(.01, .05, .1, .3, .5), rrr = c(.2, .25, .3, .5), power = c(.8, .9))
g$nPerArm <- mapply(function(p, r, w) power.prop.test(p1 = p, p2 = p * (1 - r), power = w,
                    sig.level = .05, tol = 1e-10)$n, g$p0, g$rrr, g$power)
e <- expand.grid(n = c(10, 60, 200), p0 = c(.1, .3, .5), rr = c(.5, .75, 1, 1.5))
e$power <- mapply(function(n, p, r) exact_power(n, p, p * r, .05), e$n, e$p0, e$rr)
s <- data.frame(lo = c(.4, .55, .9), hi = c(1.3, .85, 1.1)); s$se <- log(s$hi / s$lo) / (2 * qnorm(.975))
cat(toJSON(list(R = R.version.string, ois = g, exact = e, se = s,
  smd = data.frame(d = c(.2, .3, .5), nPerArm = 2 * (qnorm(.975) + qnorm(.8))^2 / c(.2, .3, .5)^2)),
  digits = NA, pretty = TRUE, auto_unbox = TRUE))
