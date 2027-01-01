suppressMessages(library(lme4))
rows <- data.frame(x=c(1,9,3,14,2), n=c(30,40,25,35,22)); rows$id <- factor(seq_len(5))
full <- glmer(cbind(x,n-x)~1+(1|id), data=rows, family=binomial, nAGQ=7)
ll_full <- as.numeric(logLik(full)); cat("mu", fixef(full), "tau2", as.numeric(VarCorr(full)$id), "\n")
s2 <- 1/(rows$x+.5)+1/(rows$n-rows$x+.5)
C <- function(t2) sum((s2+t2)^-3)/(sum((s2+t2)^-1)*sum((s2+t2)^-2))
g <- function(b0){ f <- glmer(cbind(x,n-x)~0+offset(rep(b0,5))+(1|id), data=rows, family=binomial, nAGQ=7)
  T <- -2*as.numeric(logLik(f)) + 2*ll_full; T/(1+2*C(as.numeric(VarCorr(f)$id))) - qchisq(.95,1) }
mu <- fixef(full)[[1]]
lo <- uniroot(g, c(-6, mu), tol=1e-8)$root; hi <- uniroot(g, c(mu, 2), tol=1e-8)$root
cat(sprintf("ciLo %.6f ciHi %.6f\n", lo, hi))
