suppressPackageStartupMessages({library(PublicationBias); library(metafor); library(robumeta)})
options(width=200, digits=7)
T <- function(label, expr) {
  cat("\n---", label, "---\n")
  r <- tryCatch(withCallingHandlers(expr, warning=function(w){cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning")},
                message=function(m){cat("  [message]", conditionMessage(m)); invokeRestart("muffleMessage")}),
                error=function(e){cat("  [ERROR]", conditionMessage(e), "\n"); NULL})
  invisible(r)
}
Q <- function(expr) suppressMessages(suppressWarnings(expr))
st <- function(o) as.data.frame(o$stats)
t0 <- Sys.time()
cat("\n==================== A. fixed-effects S-value when the naive CI already contains q ====================\n")
yi <- c(0.122, -0.058, 0.172, -0.069, 0.815); vi <- c(0.122, 0.031, 0.17, 0.07, 0.159)
T("naive fixed meta", print(st(Q(pubbias_meta(yi, vi, selection_ratio=1, model_type="fixed")))))
T("pubbias_svalue fixed (expected: sval_ci = '--' with the message that the naive CI already contains q)", print(st(pubbias_svalue(yi, vi, model_type="fixed"))))
T("pubbias_svalue fixed small=FALSE", print(st(pubbias_svalue(yi, vi, model_type="fixed", small=FALSE))))
T("pubbias_svalue robust, same data", print(st(pubbias_svalue(yi, vi, model_type="robust"))))
set.seed(1); n <- 0; nerr <- 0; ndash <- 0; nnaive <- 0; msgs <- character(0)
for (i in 1:600) { k <- sample(4:15,1); v <- runif(k,.01,.2); y <- rnorm(k, runif(1,0,.4), sqrt(v+runif(1,0,.2)^2)); af <- 2*pnorm(-abs(y)/sqrt(v)) < .05 & y > 0; if (!any(af) || all(af)) next
  m0 <- Q(pubbias_meta(y, v, selection_ratio=1, model_type="fixed")); if (m0$stats$estimate <= 0) next; n <- n+1; inc <- m0$stats$ci_lower < 0; nnaive <- nnaive + inc
  r <- tryCatch(Q(pubbias_svalue(y, v, model_type="fixed")), error=function(e) conditionMessage(e)); if (is.character(r)) { if (inc) nerr <- nerr+1; msgs <- c(msgs, r) } else if (identical(r$stats$sval_ci, "--")) ndash <- ndash+1 }
cat("random meta-analyses with positive pooled estimate:", n, "; naive 95% CI contains 0 in", nnaive, "; of those pubbias_svalue(model_type='fixed') stops with an error in", nerr, "and returns '--' in", ndash, "\n"); print(table(msgs))

cat("\n==================== B. S-values vs brute force over random data ====================\n")
gridB <- exp(seq(0, log(200), length.out=70))
bf <- function(y, v, q, mt, cl=1:length(y)) { f <- t(sapply(gridB, function(e) unlist(Q(pubbias_meta(y, v, cluster=cl, selection_ratio=e, model_type=mt))$stats[c("estimate","ci_lower")])))
  one <- function(col, nm) { j <- which(col <= q)[1]; if (is.na(j)) return(Inf); if (j == 1) return(1); uniroot(function(e) Q(pubbias_meta(y, v, cluster=cl, selection_ratio=e, model_type=mt))$stats[[nm]] - q, gridB[c(j-1,j)], tol=1e-7)$root }
  list(est=one(f[,1], "estimate"), ci=one(f[,2], "ci_lower"), nonmono_est=any(diff(f[,1]) > 1e-10), nonmono_ci=any(diff(f[,2]) > 1e-10), f=f) }
num <- function(x) suppressWarnings(as.numeric(x))
set.seed(77)
for (mt in c("fixed","robust")) { ND <- if (mt == "fixed") 150 else 70; res <- NULL; shown <- 0
  for (i in 1:ND) { k <- sample(c(8,12,20,40),1); v <- runif(k,.01,.15); mu <- runif(1,.1,.5); tau <- if (mt=="fixed") 0 else runif(1,0,.3); y <- rnorm(k, mu, sqrt(v+tau^2)); q <- sample(c(0, .05, .1),1)
    af <- 2*pnorm(-abs(y)/sqrt(v)) < .05 & y > 0; if (!any(af) || all(af)) next
    r <- tryCatch(Q(pubbias_svalue(y, v, q=q, model_type=mt)), error=function(e) NULL); if (is.null(r)) next
    b <- bf(y, v, q, mt); se <- r$stats$sval_est; sc <- r$stats$sval_ci
    okf <- function(pk, br) { if (identical(pk, "--")) return(NA); n <- num(pk); if (!is.na(n)) return(is.finite(br) && abs(n-br) <= 1e-3*br + 1e-3); if (pk == "Not possible" || grepl("^>", pk)) return(!is.finite(br)); NA }
    res <- rbind(res, data.frame(i=i, k=k, q=q, pk_est=format(se), bf_est=b$est, ok_est=okf(se, b$est), pk_ci=format(sc), bf_ci=b$ci, ok_ci=okf(sc, b$ci), nonmono_est=b$nonmono_est, nonmono_ci=b$nonmono_ci))
    if ((isFALSE(okf(se, b$est)) || isFALSE(okf(sc, b$ci))) && shown < 6) { shown <- shown+1; cat("MISMATCH dataset", i, "k", k, "q", q, ": pkg est", format(se), "brute", b$est, "| pkg ci", format(sc), "brute", b$ci, "\n")
      if (shown <= 2) { cat("  yi <- "); dput(round(y,4)); cat("  vi <- "); dput(round(v,4)) } } }
  cat("\nmodel", mt, ": datasets", nrow(res), "; sval_est agrees with brute force:", sum(res$ok_est, na.rm=TRUE), "disagrees:", sum(!res$ok_est, na.rm=TRUE), "; sval_ci agrees:", sum(res$ok_ci, na.rm=TRUE), "disagrees:", sum(!res$ok_ci, na.rm=TRUE), " ('--':", sum(res$pk_ci=="--"), ")\n")
  cat("non-monotone corrected estimate in eta:", sum(res$nonmono_est), "; non-monotone CI lower limit:", sum(res$nonmono_ci), "\n"); print(table(est=ifelse(is.na(num(res$pk_est)), res$pk_est, "numeric"), brute_finite=is.finite(res$bf_est))); print(table(ci=ifelse(is.na(num(res$pk_ci)), res$pk_ci, "numeric"), brute_finite=is.finite(res$bf_ci)))
  print(head(res[which(!res$ok_est | !res$ok_ci),], 12)); cat("elapsed min", round(as.numeric(difftime(Sys.time(), t0, units="mins")),2), "\n") }

cat("\n==================== C. selection_ratio_max and the '> max' flag (robust) ====================\n")
set.seed(5); k <- 30; v <- runif(k,.01,.05); y <- rnorm(k,.5,sqrt(v+.01)); y[1:6] <- c(.02,.05,.08,.01,.1,.06); v[1:6] <- .02
T("robust default max=200", print(st(Q(pubbias_svalue(y, v)))))
b <- sapply(c(1,5,20,50,100,200,500,1000,5000,1e4,1e5), function(e) unlist(Q(pubbias_meta(y, v, selection_ratio=e))$stats[c("estimate","ci_lower")])); colnames(b) <- c(1,5,20,50,100,200,500,1000,5000,1e4,1e5); print(round(b,5))
for (mx in c(2, 5, 20, 50, 100, 200, 500, 1000, 5000, 10000, 1e5)) { r <- tryCatch(Q(pubbias_svalue(y, v, selection_ratio_max=mx)), error=function(e) NULL); if (!is.null(r)) cat(sprintf("selection_ratio_max=%g: sval_est=%s (class %s)  sval_ci=%s\n", mx, format(r$stats$sval_est, digits=12), class(r$stats$sval_est), format(r$stats$sval_ci, digits=12))) }
cat("worst-case:\n"); print(st(Q(pubbias_meta(y, v, selection_ratio=1, return_worst_meta=TRUE))))

cat("\n==================== D. coverage of pubbias_meta CI under its own model (selection ratio known) ====================\n")
simsel <- function(k, mu, tau, eta) { y <- v <- numeric(0); while (length(y) < k) { n <- 200; vv <- runif(n,.01,.15); yy <- rnorm(n, mu, sqrt(vv+tau^2)); af <- yy/sqrt(vv) > qnorm(.975); s <- af | runif(n) < 1/eta; y <- c(y, yy[s]); v <- c(v, vv[s]) }; list(y=y[1:k], v=v[1:k]) }
set.seed(2026); tab <- NULL
for (cfg in list(list(mt="fixed", k=20, mu=.2, tau=0, eta=5, small=TRUE), list(mt="fixed", k=20, mu=.2, tau=0, eta=5, small=FALSE), list(mt="fixed", k=50, mu=.2, tau=0, eta=5, small=TRUE), list(mt="fixed", k=20, mu=0, tau=0, eta=10, small=TRUE),
                 list(mt="robust", k=20, mu=.2, tau=0, eta=5, small=TRUE), list(mt="robust", k=20, mu=.2, tau=.2, eta=5, small=TRUE), list(mt="robust", k=50, mu=.2, tau=.2, eta=5, small=TRUE), list(mt="robust", k=20, mu=.2, tau=.2, eta=1, small=TRUE))) {
  R <- 1000; est <- lo <- hi <- rep(NA, R); nskip <- 0
  for (r in 1:R) { d <- simsel(cfg$k, cfg$mu, cfg$tau, cfg$eta); o <- tryCatch(Q(pubbias_meta(d$y, d$v, selection_ratio=cfg$eta, model_type=cfg$mt, small=cfg$small)), error=function(e) NULL); if (is.null(o)) { nskip <- nskip+1; next }; est[r] <- o$stats$estimate; lo[r] <- o$stats$ci_lower; hi[r] <- o$stats$ci_upper }
  ok <- !is.na(est); cov <- mean(lo[ok] <= cfg$mu & hi[ok] >= cfg$mu)
  tab <- rbind(tab, data.frame(model=cfg$mt, k=cfg$k, mu=cfg$mu, tau=cfg$tau, eta=cfg$eta, small=cfg$small, n=sum(ok), errors=nskip, mean_est=round(mean(est[ok]),4), coverage=round(cov,4), mcse=round(sqrt(cov*(1-cov)/sum(ok)),4), miss_low=round(mean(hi[ok] < cfg$mu),4), miss_high=round(mean(lo[ok] > cfg$mu),4)))
  cat("done", cfg$mt, cfg$k, "elapsed min", round(as.numeric(difftime(Sys.time(), t0, units="mins")),2), "\n") }
print(tab, row.names=FALSE); write.csv(tab, "rp_pb2_coverage.csv", row.names=FALSE)
cat("\nDONE\n")
