## Direct likelihood tools used for part 3(i) and part 4.
## (1) bivariate normal (RE)ML of mada::reitsma written directly; (2) Laplace likelihood of the bivariate binomial-normal (glmer) model.
rs_data <- function(d, correction = 0.5) {
  TP <- d$TP; FN <- d$FN; FP <- d$FP; TN <- d$TN
  if (any(c(TP, FN, FP, TN) == 0)) { TP <- TP + correction; FN <- FN + correction; FP <- FP + correction; TN <- TN + correction }
  list(y1 = qlogis(TP / (TP + FN)), y2 = qlogis(FP / (FP + TN)), v1 = 1 / TP + 1 / FN, v2 = 1 / FP + 1 / TN)
}
## negative profile (RE)ML in theta = (log s1, log s2, atanh rho); mu profiled out by GLS
reit_nll <- function(th, D, reml = TRUE, ret = FALSE) {
  s1 <- exp(th[1]); s2 <- exp(th[2]); r <- tanh(th[3]); c12 <- r * s1 * s2
  a <- s1^2 + D$v1; b <- c12; d <- s2^2 + D$v2; det <- a * d - b^2
  if (any(!is.finite(det)) || any(det <= 0)) return(1e10)
  i11 <- d / det; i22 <- a / det; i12 <- -b / det
  S11 <- sum(i11); S12 <- sum(i12); S22 <- sum(i22)
  t1 <- sum(i11 * D$y1 + i12 * D$y2); t2 <- sum(i12 * D$y1 + i22 * D$y2)
  dt <- S11 * S22 - S12^2; m1 <- (S22 * t1 - S12 * t2) / dt; m2 <- (S11 * t2 - S12 * t1) / dt
  e1 <- D$y1 - m1; e2 <- D$y2 - m2
  q <- sum(i11 * e1^2 + 2 * i12 * e1 * e2 + i22 * e2^2)
  ll <- -0.5 * (sum(log(det)) + q) - length(D$y1) * log(2 * pi)
  if (reml) ll <- ll - 0.5 * log(dt) + log(2 * pi)      # REML adjustment (-0.5 log|X'V^-1X| + (p/2) log 2pi, p=2)
  if (ret) return(list(ll = ll, mu = c(m1, m2), s = c(s1, s2), rho = r))
  -ll
}
reit_direct <- function(D, reml = TRUE, nstart = 20, seed = 1) {
  set.seed(seed); best <- NULL; res <- list()
  for (i in 1:nstart) {
    th0 <- c(runif(1, -3, 1), runif(1, -3, 1), rnorm(1, 0, 1))
    for (meth in c("BFGS", "Nelder-Mead")) {
      o <- tryCatch(optim(th0, reit_nll, D = D, reml = reml, method = meth, control = list(maxit = 2000, reltol = 1e-12)), error = function(e) NULL)
      if (!is.null(o) && is.finite(o$value) && o$value < 1e9 && (is.null(best) || o$value < best$value)) best <- o
    }
  }
  r <- reit_nll(best$par, D, reml, ret = TRUE); r$par <- best$par; r
}
## ---- binomial-normal Laplace likelihood (same model as glmer(cbind(y, n-y) ~ 0 + se + sp + (0 + se + sp | study), binomial))
laplace_ll <- function(par, tp, n1, tn, n2) {
  mu1 <- par[1]; mu2 <- par[2]; s1 <- exp(par[3]); s2 <- exp(par[4]); r <- tanh(par[5]); c12 <- r * s1 * s2
  detS <- s1^2 * s2^2 - c12^2; P11 <- s2^2 / detS; P22 <- s1^2 / detS; P12 <- -c12 / detS    # Sigma^-1
  k <- length(tp); b1 <- rep(0, k); b2 <- rep(0, k)
  for (it in 1:60) {
    p1 <- plogis(mu1 + b1); p2 <- plogis(mu2 + b2)
    g1 <- tp - n1 * p1 - (P11 * b1 + P12 * b2); g2 <- tn - n2 * p2 - (P12 * b1 + P22 * b2)
    w1 <- n1 * p1 * (1 - p1); w2 <- n2 * p2 * (1 - p2)
    a <- w1 + P11; b <- P12; d <- w2 + P22; det <- a * d - b^2
    d1 <- (d * g1 - b * g2) / det; d2 <- (-b * g1 + a * g2) / det
    ## damped step
    st <- pmin(1, 5 / pmax(abs(d1), abs(d2), 1e-12)); b1 <- b1 + st * d1; b2 <- b2 + st * d2
    if (max(abs(d1), abs(d2)) < 1e-10) break
  }
  p1 <- plogis(mu1 + b1); p2 <- plogis(mu2 + b2)
  w1 <- n1 * p1 * (1 - p1); w2 <- n2 * p2 * (1 - p2); a <- w1 + P11; b <- P12; d <- w2 + P22; det <- a * d - b^2
  quad <- P11 * b1^2 + 2 * P12 * b1 * b2 + P22 * b2^2
  ll <- dbinom(tp, n1, p1, log = TRUE) + dbinom(tn, n2, p2, log = TRUE) - 0.5 * quad - 0.5 * log(detS) - 0.5 * log(det)
  if (any(!is.finite(ll))) return(-1e10)
  sum(ll)
}
laplace_direct <- function(dd, nstart = 20, seed = 1) {
  tp <- dd$TP; n1 <- dd$TP + dd$FN; tn <- dd$TN; n2 <- dd$FP + dd$TN
  set.seed(seed); best <- NULL
  f <- function(p) -laplace_ll(p, tp, n1, tn, n2)
  m0 <- c(qlogis(min(max(sum(tp) / sum(n1), 0.01), 0.99)), qlogis(min(max(sum(tn) / sum(n2), 0.01), 0.99)))
  for (i in 1:nstart) {
    p0 <- c(m0 + rnorm(2, 0, 1), runif(2, -2.5, 0.8), rnorm(1, 0, 1))
    for (meth in c("BFGS", "Nelder-Mead")) {
      o <- tryCatch(optim(p0, f, method = meth, control = list(maxit = 3000, reltol = 1e-12)), error = function(e) NULL)
      if (!is.null(o) && is.finite(o$value) && o$value < 1e9 && (is.null(best) || o$value < best$value)) best <- o
    }
  }
  list(ll = -best$value, par = best$par)
}
glmer_fit <- function(dd) {
  k <- nrow(dd); long <- data.frame(study = factor(rep(1:k, 2)), y = c(dd$TP, dd$TN), n = c(dd$TP + dd$FN, dd$FP + dd$TN), se = rep(c(1, 0), each = k), sp = rep(c(0, 1), each = k))
  msgs <- character(0)
  g <- withCallingHandlers(tryCatch(lme4::glmer(cbind(y, n - y) ~ 0 + se + sp + (0 + se + sp | study), data = long, family = binomial, nAGQ = 1), error = function(e) NULL),
                           warning = function(w) { msgs <<- c(msgs, conditionMessage(w)); invokeRestart("muffleWarning") }, message = function(m) { msgs <<- c(msgs, conditionMessage(m)); invokeRestart("muffleMessage") })
  list(fit = g, msgs = msgs)
}
glmer_par <- function(g) { vc <- lme4::VarCorr(g)$study; sd <- attr(vc, "stddev"); r <- attr(vc, "correlation")[1, 2]; c(lme4::fixef(g), log(sd), atanh(max(min(r, 0.999999), -0.999999))) }
sim_dta <- function(seed) {
  set.seed(seed); k <- sample(c(5, 10, 20), 1); sparse <- runif(1) < 0.4
  mu <- c(runif(1, 0.3, 3.8), runif(1, 0.3, 3.8)); tau <- exp(runif(2, log(0.1), log(1.6))); rho <- runif(1, -0.9, 0.9)
  n1 <- if (sparse) sample(8:40, k, TRUE) else sample(30:300, k, TRUE); n2 <- if (sparse) sample(8:40, k, TRUE) else sample(30:300, k, TRUE)
  S <- matrix(c(tau[1]^2, rho * prod(tau), rho * prod(tau), tau[2]^2), 2); th <- MASS::mvrnorm(k, mu, S)
  tp <- rbinom(k, n1, plogis(th[, 1])); tn <- rbinom(k, n2, plogis(th[, 2]))
  data.frame(TP = tp, FN = n1 - tp, FP = n2 - tn, TN = tn)
}
