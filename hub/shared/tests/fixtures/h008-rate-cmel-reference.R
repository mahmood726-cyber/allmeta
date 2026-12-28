# Constructed H008 regression input, not research observations. Base-R likelihood;
# no GLMM package or JavaScript calculation is used as the oracle.
# Run from the repository root with R 4.6.0.
stopifnot(getRversion() == '4.6.0')
input <- list(x1=c(0,1,1), t1=c(1,1,2), x2=c(1,0,0), t2=c(1,1,2))
successes <- sum(input$x1)
failures <- sum(input$x2)
probability <- successes / (successes + failures)
log_likelihood <- function(p) successes * log(p) + failures * log1p(-p)
marginal <- function(theta, tau) integrate(
  function(u) plogis(theta + tau*u) * dnorm(u), -Inf, Inf,
  rel.tol=1e-12, subdivisions=1000L)$value
# Parameters from the exact pre-fix reproduction, evaluated independently here.
old_theta <- 12.118826021984383
old_tau2 <- 15133.209364254006
old_probability <- marginal(old_theta, sqrt(old_tau2))
# Distinct theta/tau pairs attain the same maximum: neither is separately identified.
ridge <- lapply(c(0, 1, 3, 10), function(tau) {
  theta <- uniroot(function(theta) marginal(theta,tau)-probability,
                   c(-100,100), tol=1e-12)$root
  p <- marginal(theta,tau)
  list(theta=theta, tau2=tau^2, probability=p, logLik=log_likelihood(p))
})
out <- list(R=as.character(getRversion()), input=input,
            maxProbability=probability, maxLogLik=log_likelihood(probability),
            atOldParameters=list(theta=old_theta, tau2=old_tau2,
              probability=old_probability, logLik=log_likelihood(old_probability)),
            ridge=ridge)
jsonlite::write_json(out, 'hub/shared/tests/fixtures/h008-rate-cmel-reference.json',
                     auto_unbox=TRUE, digits=16, pretty=TRUE)
