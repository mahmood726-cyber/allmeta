suppressPackageStartupMessages({library(PublicationBias); library(metafor); library(robumeta)})
options(width=200, digits=7)
Q <- function(expr) suppressMessages(suppressWarnings(expr))
st <- function(o) as.data.frame(o$stats)
t0 <- Sys.time(); el <- function() round(as.numeric(difftime(Sys.time(), t0, units="mins")), 2)
cat("==================== C. selection_ratio_max and the '> max' flag (robust) ====================\n")
set.seed(5); k <- 30; v <- runif(k,.01,.05); y <- rnorm(k,.5,sqrt(v+.01)); y[1:6] <- c(.02,.05,.08,.01,.1,.06); v[1:6] <- .02
f <- function(e) Q(pubbias_meta(y, v, selection_ratio=e))$stats$estimate
for (q in c(.135, .13, .127, .126)) { tr <- tryCatch(uniroot(function(e) f(e)-q, c(1, 1e6), tol=1e-6)$root, error=function(e) NA); cat(sprintf("\nq=%.3f: selection ratio at which the corrected estimate equals q (root search to 1e6): %.3f\n", q, tr))
  for (mx in c(50, 100, 200, 500, 1000, 5000, 1e4, 1e5)) { r <- tryCatch(Q(pubbias_svalue(y, v, q=q, selection_ratio_max=mx)), error=function(e) NULL); if (is.null(r)) next
    exp <- if (is.na(tr) || tr > mx) paste(">", mx) else format(tr, digits=8)
    cat(sprintf("   selection_ratio_max=%g: sval_est=%s (%s) | expected %s %s\n", mx, format(r$stats$sval_est, digits=12), class(r$stats$sval_est), exp, if (is.numeric(r$stats$sval_est) && grepl(">", exp)) "<-- numeric value returned although the S-value lies above the maximum" else "")) } }
cat("elapsed", el(), "\n")
cat("\n==================== D. coverage of pubbias_meta CI under its own model (selection ratio known and correctly specified) ====================\n")
simsel <- function(k, mu, tau, eta) { y <- v <- numeric(0); while (length(y) < k) { n <- 200; vv <- runif(n,.01,.15); yy <- rnorm(n, mu, sqrt(vv+tau^2)); af <- yy/sqrt(vv) > qnorm(.975); s <- af | runif(n) < 1/eta; y <- c(y, yy[s]); v <- c(v, vv[s]) }; list(y=y[1:k], v=v[1:k]) }
set.seed(2026); tab <- NULL
cfgs <- list(list(mt="fixed", k=20, mu=.2, tau=0, eta=5, small=TRUE, R=1000), list(mt="fixed", k=20, mu=.2, tau=0, eta=5, small=FALSE, R=1000), list(mt="fixed", k=20, mu=0, tau=0, eta=10, small=TRUE, R=1000),
             list(mt="robust", k=20, mu=.2, tau=.2, eta=5, small=TRUE, R=600), list(mt="robust", k=20, mu=.2, tau=0, eta=5, small=TRUE, R=600), list(mt="robust", k=40, mu=.2, tau=.2, eta=5, small=TRUE, R=400), list(mt="robust", k=20, mu=.2, tau=.2, eta=1, small=TRUE, R=400))
for (cfg in cfgs) { if (el() > 22) { cat("time budget reached\n"); break }; R <- cfg$R; est <- lo <- hi <- rep(NA, R); nskip <- 0
  for (r in 1:R) { d <- simsel(cfg$k, cfg$mu, cfg$tau, cfg$eta); o <- tryCatch(Q(pubbias_meta(d$y, d$v, selection_ratio=cfg$eta, model_type=cfg$mt, small=cfg$small)), error=function(e) NULL); if (is.null(o)) { nskip <- nskip+1; next }; est[r] <- o$stats$estimate; lo[r] <- o$stats$ci_lower; hi[r] <- o$stats$ci_upper }
  ok <- !is.na(est); cov <- mean(lo[ok] <= cfg$mu & hi[ok] >= cfg$mu)
  row <- data.frame(model=cfg$mt, k=cfg$k, mu=cfg$mu, tau=cfg$tau, eta=cfg$eta, small=cfg$small, n=sum(ok), errors_zero_aff_or_nonaff=nskip, mean_est=round(mean(est[ok]),4), coverage=round(cov,4), mcse=round(sqrt(cov*(1-cov)/sum(ok)),4), miss_low=round(mean(hi[ok] < cfg$mu),4), miss_high=round(mean(lo[ok] > cfg$mu),4))
  tab <- rbind(tab, row); print(row, row.names=FALSE); cat("  elapsed", el(), "\n") }
cat("\nFull table\n"); print(tab, row.names=FALSE)
cat("\nDONE\n")
