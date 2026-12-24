## ---- preamble: load weightr (installed on pc2; sourced from CRAN files in cloud webR) ----
if (requireNamespace("weightr", quietly=TRUE)) { suppressWarnings(suppressMessages(library(weightr))); cat("weightr", as.character(packageVersion("weightr")), "(installed)  ") 
} else { for (f in c("weightfunct.R","misc.func.hidden.R","print.weightfunct.R","predict.weightfunct.R")) source(file.path("/host/cran/weightr/R", f)); cat("weightr 2.0.2 (sourced)  ") }
suppressWarnings(suppressMessages({library(metafor); library(numDeriv)})); cat("metafor", as.character(packageVersion("metafor")), R.version.string, "\n")
wf <- function(...) { w <- character(0); r <- withCallingHandlers(tryCatch(weightfunct(...), error=function(e) structure(list(err=conditionMessage(e)), class="wferr")),
        warning=function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }); attr(r, "warn") <- w; r }
iserr <- function(r) inherits(r, "wferr")
## weightr's own likelihood (R/weightfunct.R:144-194), random-effects, no moderators; par = (tau2, mu, w2..wJ)
nll_w <- function(par, y, v, steps, fe=FALSE) { J <- length(steps); if (fe) { vc <- 0; mu <- par[1]; w <- c(1, par[-1]) } else { vc <- par[1]; mu <- par[2]; w <- c(1, par[-(1:2)]) }
  if (any(v + vc <= 0) || any(w <= 0)) return(NA_real_)
  si <- sqrt(v); eta <- sqrt(v + vc); p <- 1 - pnorm(y/si); wt <- findInterval(p, c(-Inf, steps), left.open=TRUE)
  cuts <- c(Inf, -qnorm(steps[-J]), -Inf)            # z cutpoints, decreasing
  B <- sapply(1:J, function(j) pnorm((si*cuts[j] - mu)/eta) - pnorm((si*cuts[j+1] - mu)/eta))
  -sum(log(w[wt])) + sum(((y - mu)/eta)^2)/2 + sum(log(eta)) + sum(log(B %*% w)) }
## tight optimisation of that likelihood on a standardised scale (several starts), exact-as-possible Hessian by numDeriv
tight <- function(y, v, steps=c(.025,1), fe=FALSE, wlow=.01) { s <- sqrt(median(v)); ys <- y/s; vs <- v/s^2; J <- length(steps)
  f <- function(q) { r <- nll_w(q, ys, vs, steps, fe); if (is.na(r)) 1e10 else r }
  best <- NULL
  for (st in list(c(.25, mean(ys), rep(1, J-1)), c(.01, mean(ys), rep(.3, J-1)), c(2, 0, rep(.05, J-1)), c(1, median(ys), rep(3, J-1)))) {
    if (fe) st <- st[-1]
    lo <- c(if (!fe) 0, -Inf, rep(wlow, J-1))
    o <- nlminb(st, f, lower=lo, control=list(rel.tol=1e-14, x.tol=1e-12, iter.max=2000, eval.max=4000))
    if (is.null(best) || o$objective < best$objective) best <- o }
  par <- best$par; H <- tryCatch(hessian(function(q) nll_w(q, ys, vs, steps, fe), par, method.args=list(eps=1e-4, d=1e-4)), error=function(e) NULL)
  se <- if (is.null(H) || any(!is.finite(H))) rep(NA, length(par)) else tryCatch(suppressWarnings(sqrt(diag(solve(H)))), error=function(e) rep(NA, length(par)))
  sc <- if (fe) c(s, rep(1, J-1)) else c(s^2, s, rep(1, J-1))
  list(par=par*sc, se=se*sc, nll=best$objective + length(y)*log(s)) }
## simulate k studies from the three-parameter selection model (one-sided p < .025 always published, others with prob w)
sim3 <- function(k, mu, tau2, w, rv) { y <- v <- numeric(0); while (length(y) < k) { vv <- rv(4*k); yy <- rnorm(4*k, mu, sqrt(vv + tau2)); keep <- (1 - pnorm(yy/sqrt(vv)) < .025) | (runif(4*k) < w); y <- c(y, yy[keep]); v <- c(v, vv[keep]) }
  list(y=y[1:k], v=v[1:k]) }
RCOV <- 1500; SCSEL <- 1:2
cat("\n==== rw_w_cov: coverage of weightfunct()'s 95% Wald CI for the adjusted mean, data generated from the model it fits (3PSM, cutpoint .025) ====\n")
cat("v ~ U(.01,.2) (standardised mean differences). 'weightr' = ci.lb_adj/ci.ub_adj as returned; 'exact-H' = same Wald CI from a tight optimum and numDeriv Hessian of weightr's likelihood;\n")
cat("'LR' = likelihood-ratio (profile) interval membership of the true mean, from the tight optimiser. Monte-Carlo SE of a coverage near .95 with R replicates = sqrt(.95*.05/R).\n")
R <- if (exists("RCOV")) RCOV else 2000
prof_ok <- function(d, mu0, tg) { # is mu0 inside the 95% profile-likelihood interval?
  s <- sqrt(median(d$v)); f <- function(q) { r <- nll_w(c(q[1], mu0/s, q[2]), d$y/s, d$v/s^2, c(.025,1)); if (is.na(r)) 1e10 else r }
  b <- Inf; for (st in list(c(tg$par[1]/s^2, tg$par[3]), c(.5, 1), c(.01, .1))) { o <- nlminb(st, f, lower=c(0, .01)); b <- min(b, o$objective) }
  2*(b + length(d$y)*log(s) - tg$nll) <= qchisq(.95, 1) }
cat(sprintf("\n%-34s %4s %5s | %7s %7s %7s | %6s %6s | %7s %7s | %7s %6s | %s\n", "truth", "k", "R", "weightr", "exact-H", "LR", "err%", "NaN%", "bias mu", "med mu", "cov w", "LRT rej", "tau2hat=0 %, coverage of weightr CI when tau2hat=0 / >0"))
for (sc in list(list(mu=.2, tau2=.04, w=.3), list(mu=.2, tau2=.04, w=1), list(mu=0, tau2=.1, w=.1), list(mu=.3, tau2=0, w=.3))[SCSEL]) for (k in c(20, 50, 100)) {
  set.seed(4000 + k); o <- matrix(NA, R, 10)
  for (r in 1:R) { d <- sim3(k, sc$mu, sc$tau2, sc$w, function(n) runif(n, .01, .2)); f <- wf(d$y, d$v); tg <- tight(d$y, d$v)
    cw <- if (iserr(f)) c(NA, NA, NA, NA, NA, NA) else c(f$ci.lb_adj[2] <= sc$mu & sc$mu <= f$ci.ub_adj[2], f$adj_est[2], f$ci.lb_adj[3] <= sc$w & sc$w <= f$ci.ub_adj[3], 2*abs(f$output_unadj$value - f$output_adj$value) > qchisq(.95,1), f$adj_est[1] < 1e-8, is.finite(f$adj_se[2]))
    o[r, ] <- c(cw, abs(tg$par[2] - sc$mu) <= qnorm(.975)*tg$se[2], prof_ok(d, sc$mu, tg), iserr(f), tg$par[2]) }
  fin <- !is.na(o[,6]) & o[,6] == 1; cv <- o[,1]; cv[!fin] <- FALSE   # a CI that is NaN or missing does not cover
  cat(sprintf("mu=%.1f tau2=%.2f weight=%.1f %9s %4d %5d | %7.3f %7.3f %7.3f | %6.1f %6.1f | %7.3f %7.3f | %7.3f %6.3f | %.1f%%, %.3f / %.3f\n", sc$mu, sc$tau2, sc$w, "", k, R, mean(cv), mean(o[,7], na.rm=TRUE), mean(o[,8], na.rm=TRUE), 100*mean(o[,9]), 100*mean(!fin & !o[,9]),
     mean(o[,2], na.rm=TRUE) - sc$mu, median(o[,2], na.rm=TRUE), mean(o[,3], na.rm=TRUE), mean(o[,4], na.rm=TRUE), 100*mean(o[,5], na.rm=TRUE), mean(cv[which(o[,5] == 1)]), mean(cv[which(o[,5] == 0)]))) }
cat("\n(LRT rej = share of weightr likelihood-ratio tests with p < .05; with weight = 1 this is the type I error rate and should be .05.)\n")
