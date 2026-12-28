# Independent defining formulas; no application code or fitted output is used.
# Run from the repository root with R 4.6.0. Writes the adjacent stored oracle.
stopifnot(as.character(getRversion()) == "4.6.0")
library(jsonlite)
cases <- list(
  list(id="H004-exact", y=c(-2,3), v=c(.01,2)),
  list(id="three-study", y=c(-1,0,2), v=c(.04,.3,1)),
  list(id="identical", y=c(1,1,1), v=c(.01,.04,1)),
  list(id="below-boundary", y=c(0,.1), v=c(1,2))
)
reference <- lapply(cases, function(x) {
  y <- x$y; v <- x$v; k <- length(y)
  Q <- function(t) { w <- 1/(v+t); sum(w*(y-weighted.mean(y,w))^2) }
  t0 <- mean((y-mean(y))^2)
  eb <- if (Q(0) <= k-1) 0 else if (k == 2) (diff(y)^2-sum(v))/2 else
    uniroot(function(t) Q(t)-(k-1), c(0,sum((y-mean(y))^2)/(k-1)), tol=1e-12)$root
  tau <- list(HS=max(0,(Q(0)-k)/sum(1/v)), SJ=t0*Q(t0)/(k-1), EB=eb)
  x$expected <- lapply(tau, function(t) {
    w <- 1/(v+t); mu <- weighted.mean(y,w); se <- sqrt(1/sum(w)); z <- mu/se
    list(tau2=t,theta=mu,se=se,ci_lower=mu-qnorm(.975)*se,
         ci_upper=mu+qnorm(.975)*se,p_value=2*pnorm(-abs(z)),
         weights=w,weights_pct=100*w/sum(w))
  })
  x
})
write_json(list(R=R.version.string, source="Independent HS/SJ formulas and EB Q(t)=k-1; exact two-study EB", cases=reference),
           "hub/shared/tests/unit/h004-pairwise-estimators-reference.json",
           auto_unbox=TRUE, pretty=TRUE, digits=16)
