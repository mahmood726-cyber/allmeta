# Run from the checkout root with R 4.6.0. Entirely synthetic data, no external data.
# Independent base-R weighted least squares and residual DL variance for the new delimiters.
d <- read.csv2(text = 'te;se;mod;label
-0,22;0,11;1,5;A
-0,31;0,14;2,5;B
0,04;0,19;3,5;C
-0,18;0,09;4,5;D', stringsAsFactors = FALSE)
stopifnot(identical(d$te, c(-.22, -.31, .04, -.18)))
fit <- function(d) {
  X <- cbind(1, d$mod)
  w <- 1/d$se^2
  beta <- lm.wfit(X, d$te, w)$coefficients
  Q <- sum(w * (d$te - drop(X %*% beta))^2)
  A <- crossprod(X, w * X)
  C <- sum(w) - sum(diag(solve(A, crossprod(X, w^2 * X))))
  tau2 <- max(0, (Q - (nrow(d)-2))/C)
  wr <- 1/(d$se^2 + tau2)
  b <- lm.wfit(X, d$te, wr)$coefficients
  c(b0=unname(b[1]), b1=unname(b[2]), seB1=sqrt(solve(crossprod(X, wr * X))[2,2]), tau2=tau2)
}
whole <- fit(d)
slopes <- unlist(lapply(3:4, function(k) apply(combn(4,k), 2, function(i) unname(fit(d[i,])[2]))))
ref <- c(whole, slope_median=median(slopes), slope_mean=mean(slopes), slope_sd=sd(slopes), prop_positive=mean(slopes > 0), n_subsets_fitted=length(slopes))
out <- paste0('{', paste(sprintf('"%s":%.17g', names(ref), ref), collapse=','), '}')
writeLines(out, 'gosh-metareg/tests/fixtures/pr549-synthetic.json')
cat(R.version.string, '\n', out, '\n')
