# Rscript --vanilla meta-regression/validate/location-scale-check.R meta-regression/validate/.location-scale-check.json
# Independent GLS, symbolic Hessian, and fresh metafor fits. No external data.
suppressPackageStartupMessages({ library(jsonlite); library(metafor) })
cases <- fromJSON(commandArgs(TRUE)[1], simplifyVector = FALSE)
ll <- quote(-0.5*log(2*pi) - 0.5*log(v + exp(a0+a1*x)) - (y-b0-b1*x)^2/(2*(v+exp(a0+a1*x))))
derivatives <- deriv3(ll, c("b0", "b1", "a0", "a1"), function.arg = c("b0", "b1", "a0", "a1", "y", "v", "x"))
near <- function(a, b, tol = 1e-7) stopifnot(all(is.finite(a)), max(abs(a-b)/pmax(1, abs(b))) < tol)
failed <- 0; lower <- 0; checkedSE <- 0; worstLL <- 0
for (c in cases) {
  y <- unlist(c$y); v <- unlist(c$v); x <- unlist(c$x); f <- c$fit
  a <- unlist(f$alpha); tau <- exp(a[1]+a[2]*x); w <- 1/(v+tau); X <- cbind(1,x)
  V <- solve(crossprod(X, w*X)); b <- drop(V %*% crossprod(X, w*y))
  rll <- sum(dnorm(y, drop(X %*% b), sqrt(v+tau), log=TRUE))
  near(rll, f$logLik); near(b, unlist(f$beta)); near(sqrt(diag(V)), unlist(f$betaSE)); near(tau, unlist(f$tau2))
  worstLL <- max(worstLL, abs(rll-f$logLik))
  # Evaluate the exact Hessian in a standardised basis, as in the page fit.
  xm <- mean(x); xs <- sqrt(mean((x-xm)^2)); z <- (x-xm)/xs
  r <- derivatives(b[1]+b[2]*xm, b[2]*xs, a[1]+a[2]*xm, a[2]*xs, y, v, z)
  H <- -apply(attr(r, "hessian"), c(2,3), sum)
  P <- H[3:4,3:4] - H[3:4,1:2] %*% solve(H[1:2,1:2], H[1:2,3:4])
  # Boundary Hessians do not identify scale SEs; check finite, identifiable fits.
  if (all(is.finite(P)) && min(eigen(P, symmetric=TRUE)$values) > 1e-7) {
    A <- matrix(c(1,0,-xm/xs,1/xs), 2,2)
    se <- sqrt(diag(A %*% solve(P) %*% t(A)))
    near(se, unlist(f$alphaSE), 1e-6)
    near(2*pnorm(-abs(a[2]/se[2])), 2*pnorm(-abs(a[2]/unlist(f$alphaSE)[2])))
    checkedSE <- checkedSE+1
  }
  m <- try(suppressWarnings(rma(y, v, mods=~x, scale=~x, method="ML", link="log")), silent=TRUE)
  if (inherits(m, "try-error")) failed <- failed+1 else if (rll < as.numeric(logLik(m))-1e-6) {
    lower <- lower+1; cat("PAGE LOWER:", c$id, rll, as.numeric(logLik(m)), "\n")
  }
  # Independently maximise the one-dimensional null profile, including tau2=0.
  # This also works where metafor's Fisher scoring fails to converge.
  nullLL <- function(tau2) {
    w0 <- 1/(v+tau2)
    b0 <- solve(crossprod(X, w0*X), crossprod(X, w0*y))
    sum(dnorm(y, drop(X %*% b0), sqrt(v+tau2), log=TRUE))
  }
  grid <- seq(-40, log(max(var(y), max(v), 1))+10, length.out=81)
  values <- vapply(grid, function(a) nullLL(exp(a)), 0.0)
  peaks <- which(values[2:80] >= values[1:79] & values[2:80] >= values[3:81])+1
  ll0 <- max(nullLL(0), values)
  for (i in peaks) ll0 <- max(ll0, optimize(function(a) nullLL(exp(a)), grid[c(i-1,i+1)], maximum=TRUE, tol=1e-12)$objective)
  near(ll0, c$test$logLik0, 1e-6)
  near(2*(rll-ll0), c$test$LRT, 1e-6)
  if (c$id %in% c("synthetic 1", "synthetic 77", "simulated 24", "simulated 30")) {
    cat(c$id, "logLik", format(rll, digits=16), "LRT", format(c$test$LRT, digits=16), "\n")
  }
}
cat(R.version.string, "metafor", as.character(packageVersion("metafor")), "\n")
cat(length(cases), "independent likelihood/location/tau2/LRT checks;", checkedSE, "identifiable scale SE checks; worst logLik error", worstLL, "\n")
cat("Fresh metafor fits:", lower, "page lower;", failed, "metafor failures.\n")
stopifnot(lower == 0)
