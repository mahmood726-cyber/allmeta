# Independent H010 oracle: base R adaptive integration, not the JS quadrature.
# Run from the repository root with R 4.6.0. Diagnostic inputs, not study data.
stopifnot(getRversion() == "4.6.0")
library(jsonlite)
sds <- c(0, 1e-10, .01, .5, .999, 1, 1.001, 2, 10, 100, 300, 1000, 10000, 1e6)
cases <- lapply(sds, function(sd) {
  # For large SD integrate the complement after u = sqrt(2)*sd*x.
  # The omitted tail above u=50 is bounded by 2*dnorm(0)*exp(-50)/(sqrt(2)*sd).
  c <- if (sd == 0) .5 else if (sd < 1) {
    2 * integrate(function(x) plogis(sqrt(2)*sd*x)*dnorm(x),
                  0, Inf, rel.tol=1e-13, abs.tol=1e-14)$value
  } else {
    1 - 2/(sqrt(2)*sd) * integrate(function(u) plogis(-u)*dnorm(u/(sqrt(2)*sd)),
                                  0, 50, rel.tol=1e-13, abs.tol=1e-14)$value
  }
  variance <- c*(1-c)*(1+49*(1-c)/(2-c)+49*c/(1+c))/(50*50)
  theta <- qlogis(c)
  se <- sqrt(variance)/(c*(1-c))
  list(sd=sd, c=c, theta=theta, se=se,
       ciLb=plogis(theta-qnorm(.975)*se), ciUb=plogis(theta+qnorm(.975)*se))
})
write_json(list(R=R.version.string, N=100, O=50, approx=4, cases=cases),
           "prediction-model-ma/validate/sdlp-reference.json", auto_unbox=TRUE, digits=16, pretty=TRUE)
