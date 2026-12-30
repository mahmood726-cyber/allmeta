# Synthetic numerical counterexamples, not clinical observations.
# Run from the repository root with R 4.6.0. No packages are downloaded.
library(jsonlite)
stopifnot(getRversion() == '4.6.0')
two <- function(y, v, a) {
  # For TWO observations, Q = f * diff(y)^2 and E(Q) = f * (sum(v) + 2*tau2).
  # The positive common factor f cancels, independently of the power weights.
  tau2 <- max(0, (diff(y)^2 - sum(v))/2)
  w <- a/(v + tau2)
  mu <- sum(w*y)/sum(w); se <- sqrt(1/sum(w))
  list(y=y, v=v, a=a, tau2=tau2, mu=mu, se=se,
       lo=mu-qnorm(.975)*se, hi=mu+qnorm(.975)*se)
}
cross <- list(two(c(0,10), c(1e-13,1), c(1,.5)),
              two(c(0,10), c(1e-20,1), c(1,.5)),
              two(c(0,10), c(1e-13,1), c(1,1e-8)),
              two(c(1,1), c(1e-13,1), c(1,.5)))
network <- two(c(0,10), c(1e-20,1), c(1,1))
# A three-treatment star has two independent weighted means. Compute Q and C
# directly per pair; no inverse, trace subtraction or production JS is used.
y <- c(0,10,1,5); v <- c(1e-20,1,.5,2)
f <- c(1/sum(v[1:2]), 1/sum(v[3:4]))
Q <- sum(f*c(diff(y[1:2])^2, diff(y[3:4])^2))
star <- list(y=y, v=v, tau2=max(0,(Q-2)/(2*sum(f))))
out <- list(R=R.version.string, method='Exact two-observation generalized-Q identity; independent pairwise star decomposition',
            cross=cross, network=network, star=star)
write_json(out, 'hub/shared/tests/unit/h009-dominant-weight-reference.json', auto_unbox=TRUE, digits=16, pretty=TRUE)
print(out)
