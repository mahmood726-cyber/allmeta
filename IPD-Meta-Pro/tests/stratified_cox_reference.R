## stratified Cox partial likelihood in base R (independent of the page): Breslow and Efron ties
cox_ll <- function(beta, time, status, X, strata, ties) {
  ll <- 0
  for (s in unique(strata)) {
    i <- strata == s; t <- time[i]; d <- status[i]; x <- X[i, , drop = FALSE]
    eta <- as.vector(x %*% beta); r <- exp(eta)
    for (u in sort(unique(t[d == 1]))) {
      D <- which(t == u & d == 1); m <- length(D); R <- sum(r[t >= u]); sd <- sum(r[D])
      ll <- ll + sum(eta[D])
      if (ties == "breslow") ll <- ll - m * log(R)
      else for (k in 0:(m - 1)) ll <- ll - log(R - k / m * sd)
    }
  }
  ll
}
fit <- function(time, status, X, strata, ties) {
  p <- ncol(X)
  f <- function(b) -cox_ll(b, time, status, X, strata, ties)
  o <- optim(rep(0, p), f, method = "BFGS", control = list(reltol = 1e-15, maxit = 500))
  o <- optim(o$par, f, method = "BFGS", control = list(reltol = 1e-15, maxit = 500))
  H <- optimHess(o$par, f)
  list(beta = o$par, se = sqrt(diag(solve(H))), ll = -o$value)
}
num <- function(x) sprintf("%.15g", x)
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
set.seed(2201)
out <- c()
mk <- function(id, round_times) {
  K <- 4; n <- 50
  st <- rep(paste0("S", 1:K), each = n); trt <- rep(c(0, 1), length.out = K * n)
  age <- round(rnorm(K * n, 60, 8))
  lam <- rep(c(.04, .06, .03, .08), each = n)
  t0 <- rexp(K * n, lam * exp(-0.4 * trt + 0.02 * (age - 60)))
  cens <- runif(K * n, 5, 40)
  time <- pmin(t0, cens); status <- as.integer(t0 <= cens)
  time <- if (round_times) pmax(1, round(time)) else time
  X1 <- cbind(trt); X2 <- cbind(trt, age = age - 60)
  rs <- list()
  for (ties in c("breslow", "efron")) for (nm in c("trt", "trt+age")) {
    X <- if (nm == "trt") X1 else X2; f <- fit(time, status, X, st, ties)
    rs[[length(rs) + 1]] <- sprintf('{"ties":"%s","model":"%s","beta":%s,"se":%s}', ties, nm, arr(f$beta), arr(f$se))
  }
  nt <- length(unique(time[status == 1]))
  sprintf('{"id":"%s","study":["%s"],"trt":%s,"age":%s,"time":%s,"status":%s,"distinct_event_times":%d,"events":%d,"fits":[%s]}',
    id, paste(st, collapse = '","'), arr(trt), arr(age), arr(time), arr(status), nt, sum(status), paste(rs, collapse = ","))
}
out <- c(mk("continuous", FALSE), mk("integer-times", TRUE))
cat("JSON_START\n[", paste(out, collapse = ","), "]\nJSON_END\n", sep = "")
