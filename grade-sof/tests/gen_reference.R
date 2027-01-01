# Constructed inputs only; statistical calculations use base R, JSON serialization uses jsonlite.
# From the repo root: Rscript grade-sof/tests/gen_reference.R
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
# All displayed binary quantities, including nondefault alpha/power and both measures.
a <- expand.grid(type = c("RR", "OR"), p0 = c(.05, .2, .5), alpha = c(.01, .05, .1),
                 power = c(.8, .9), stringsAsFactors = FALSE)
a$rrr <- .25; a$N <- 700; a$lo <- .4; a$hi <- .95
a$n <- mapply(function(p, alpha, power) power.prop.test(p1=p, p2=p*.75,
               sig.level=alpha, power=power, tol=1e-10)$n, a$p0, a$alpha, a$power)
a$total <- 2 * ceiling(a$n)
a$events <- ceiling(ceiling(a$n) * a$p0 * 1.75)
a$sizeFraction <- a$N / a$total
se_ois <- ifelse(a$type == "RR", sqrt((1-a$p0)/(a$n*a$p0) + (1-a$p0*.75)/(a$n*a$p0*.75)),
                 sqrt(1/(a$n*a$p0*(1-a$p0)) + 1/(a$n*a$p0*.75*(1-a$p0*.75))))
a$widthFraction <- (se_ois / (log(a$hi/a$lo)/(2*qnorm(.975))))^2
a$ratio <- a$hi / a$lo
a$ratioAtOIS <- exp(2 * qnorm(.975) * se_ois)
a$ratioAtHalfOIS <- exp(2 * qnorm(.975) * se_ois * sqrt(2))
for (key in c("ratio", "ratioAtOIS", "ratioAtHalfOIS")) a[[paste0(key, "Display")]] <- sprintf("%.2f", a[[key]])
reference <- toJSON(list(R = R.version.string, ois = g, exact = e, se = s, assess = a,
  smd = data.frame(d = c(.2, .3, .5), nPerArm = 2 * (qnorm(.975) + qnorm(.8))^2 / c(.2, .3, .5)^2)),
  digits = NA, auto_unbox = TRUE)
writeLines(reference, "grade-sof/tests/ois-reference.json", useBytes = TRUE)
cat(R.version.string, "\nValidated reference: 40 binary OIS, 36 exact powers, 3 SE, 3 continuous OIS, 36 displayed-value cases.\n")
