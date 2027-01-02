# B7 item 8: TSA numbers on metafor::dat.egger2001 -- independent R (metafor + base R + gsDesign), no page code.
suppressMessages({library(metafor); library(metadat); library(gsDesign)})
options(digits=10)
args <- commandArgs(FALSE); here <- dirname(sub("--file=","",args[grep("--file=",args)]))
cat("R", as.character(getRversion()), " metafor", as.character(packageVersion("metafor")), " gsDesign", as.character(packageVersion("gsDesign")), "\n")
cat("names(dat.egger2001):", names(dat.egger2001), "\n"); cat("rows:", nrow(dat.egger2001), "\n")
d <- escalc(measure="OR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.egger2001, add=1/2, to="only0")
write.table(data.frame(label=paste(dat.egger2001$study, dat.egger2001$year), yi=format(d$yi, digits=17), se=format(sqrt(d$vi), digits=17)),
            file.path(here,"egger2001_logOR.csv"), sep=", ", quote=FALSE, row.names=FALSE, col.names=FALSE)
cat("trial order:\n"); print(data.frame(i=1:nrow(d), study=dat.egger2001$study, year=dat.egger2001$year, yi=round(d$yi,6), se=round(sqrt(d$vi),6)))
# sanity: B7's stored 14 trials
b7se <- c(1.24701755815502,0.414070587395139,0.808139217621511,1.4295099922585,0.489168390521827,1.07220757606265,1.19373363863133,1.66129214737083,0.536177649535554,1.10964799883507,0.780726244313484,0.618448568984222,0.625866150036147,0.146572865786758)
cat("max |se(first 14) - B7 extended-data se| =", max(abs(sqrt(d$vi[1:14])-b7se)), "\n")

# total-alpha Lan-DeMets O'Brien-Fleming spending, a(t)=2-2*Phi(z_{1-a/2}/sqrt(t)) (the page's stated convention), solved look by look
# with gsDesign::gsProbability (exact two-sided crossing probability under H0 given the earlier bounds).
atot <- function(t, alpha=0.05) ifelse(t>=1, alpha, 2-2*pnorm(qnorm(1-alpha/2)/sqrt(pmin(t,1))))
bounds_total <- function(info, ris, alpha=0.05) {
  tt <- info/ris; K <- length(tt); j <- which(tt >= 1)[1]; m <- if (is.na(j)) K else j
  tcap <- pmin(tt,1); b <- numeric(m); prev <- 0
  for (k in 1:m) { inc <- atot(tcap[k],alpha) - atot(prev,alpha); prev <- tcap[k]
    f <- function(bk) { bb <- c(b[seq_len(k-1)], bk); p <- gsProbability(k=k, theta=0, n.I=info[1:k], a=-bb, b=bb)
      (p$upper$prob[k,1] + p$lower$prob[k,1]) - inc }
    b[k] <- if (inc < 1e-14) qnorm(1-inc/2) else uniroot(f, c(0.3, 12), tol=1e-12)$root }
  if (is.na(j)) b else c(b, rep(b[m], K-m)) }
run <- function(label, n, delta_or, model, alpha=0.05, power=0.8) {
  e <- d[1:n,]; delta <- abs(log(delta_or))
  RIS <- (qnorm(1-alpha/2)+qnorm(power))^2/delta^2
  fit <- rma(yi,vi,data=e,method=model); fe <- rma(yi,vi,data=e,method="FE")
  D2 <- if (model=="DL") (fit$se^2-fe$se^2)/fit$se^2 else 0
  ris <- if (model=="DL") RIS/(1-D2) else RIS
  info <- cumsum(1/e$vi); tt <- info/ris
  # cumulative DL at each look for the boundary schedule (the page spends on every look)
  b <- bounds_total(info, ris); bn <- b[length(b)]
  cat(sprintf("\n[%s] k=%d model=%s target OR %.4g (delta %.6f) alpha %.3f power %.2f\n", label, n, model, delta_or, delta, alpha, power))
  cat(sprintf("  RIS (no heterogeneity adjustment) %.10f\n", RIS))
  if (model=="DL") cat(sprintf("  tau2 (DL) %.12f  D2 %.12f  DARIS %.10f\n", fit$tau2, D2, ris))
  cat(sprintf("  current information sum(1/vi) %.6f = %.10f %% of %s\n", info[n], 100*info[n]/ris, if (model=="DL") "DARIS" else "RIS"))
  cat(sprintf("  pooled (%s) %.12f  95%% CI %.12f to %.12f  cumulative Z %.12f\n", model, coef(fit), fit$ci.lb, fit$ci.ub, fit$zval))
  cat(sprintf("  boundary now %.10f  crossed %s  TSA-adjusted CI %.10f to %.10f\n", bn, abs(fit$zval)>bn, coef(fit)-bn*fit$se, coef(fit)+bn*fit$se))
  invisible(NULL) }
cat("\n######## B7 text configuration: first 14 trials (to LIMIT-2), target OR 0.75, alpha 0.05 two-sided, power 0.80\n")
run("B7-DL",14,0.75,"DL"); run("B7-FE",14,0.75,"FE")
cat("\n######## Re-check configuration: all 16 trials, typed delta 0.2231 (OR 0.80), alpha 0.05, power 0.80\n")
RISt <- (qnorm(.975)+qnorm(.8))^2/0.2231^2; cat(sprintf("RIS with delta typed as 0.2231: %.4f ; with exact log(0.8) %.4f\n", RISt, (qnorm(.975)+qnorm(.8))^2/log(.8)^2))
run("RC-DL",16,0.8,"DL"); run("RC-FE",16,0.8,"FE")
dd <- rma(yi,vi,data=d,method="DL"); fe <- rma(yi,vi,data=d,method="FE"); D2 <- (dd$se^2-fe$se^2)/dd$se^2
cat(sprintf("RC DARIS with typed 0.2231: RIS %.4f / (1-D2 %.6f) = %.4f\n", RISt, D2, RISt/(1-D2)))
cat("\n######## gsDesign events (group-sequential item; not in B7 text)\n")
x <- nEvents(hr=.7, alpha=.025, beta=.1, ratio=1, sided=1); cat("nEvents fixed design:", x, "\n")
xx <- gsDesign(k=4,test.type=1,alpha=.025,beta=.1,sfu=sfLDOF,n.fix=x); cat("group-sequential events at final look:", xx$n.I[4], " ratio", xx$n.I[4]/x, "\n")
cat("\nDONE\n")
