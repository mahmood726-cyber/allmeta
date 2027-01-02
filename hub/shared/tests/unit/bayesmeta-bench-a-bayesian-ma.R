## bayesmeta-bench-a-bayesian-ma.R -- reference for bayesmeta-bench-a-bayesian-ma.test.mjs (shrinkage estimates).
## Independent of both the page and bayesmeta: trapezoid rule in log tau, half-normal tau prior, flat mu prior.
## bayesmeta 3.5 values (theta mode etc.) are written beside it for the record: its shrinkage modes are searched
## inside the 10% to 90% quantiles of the overall mean (finding 1 of the 24 Dec 2026 audit), so they are wrong for
## studies outside that range. BM_SRC: file that loads metafor and bayesmeta (library(bayesmeta) on a desktop R).
## Run: Rscript bayesmeta-bench-a-bayesian-ma.R  (each line of output is one case of the .json)
if (nzchar(Sys.getenv("BM_SRC"))) source(Sys.getenv("BM_SRC")) else { library(metafor); library(bayesmeta) }
if (!exists("SidikJonkman2007")) data("SidikJonkman2007")
options(digits=12)
num <- function(x) paste(formatC(x, digits=14, format="g"), collapse=",")
# independent reference: trapezoid in log tau (6001 points), half-normal tau prior, flat mu
ref <- function(y, se, hnscale) {
  v <- se^2; k <- length(y); sc <- sqrt(mean(v))
  u <- seq(log(sc)-30, log(sc)+12, length=6001); t <- exp(u)
  lp <- sapply(t, function(tt){ w <- 1/(v+tt^2); m <- sum(w*y)/sum(w); sum(dnorm(y, m, sqrt(v+tt^2), log=TRUE)) - 0.5*log(sum(w)) + log(2)+dnorm(tt,0,hnscale,log=TRUE) + log(tt) })
  W <- exp(lp-max(lp)); W[c(1,length(W))] <- W[c(1,length(W))]/2; W <- W/sum(W)
  cm <- t(sapply(t, function(tt){ w <- 1/(v+tt^2); c(sum(w*y)/sum(w), 1/sum(w)) }))
  keep <- W > 1e-18*max(W); W <- W[keep]; t <- t[keep]; cm <- cm[keep,,drop=FALSE]
  out <- list()
  for (i in 1:k) {
    m <- (y[i]*t^2 + cm[,1]*v[i])/(v[i]+t^2); s <- sqrt(v[i]*t^2/(v[i]+t^2) + (v[i]/(v[i]+t^2))^2*cm[,2])
    pdf <- function(x) sapply(x, function(xx) sum(W*dnorm(xx, m, s))); cdf <- function(x) sapply(x, function(xx) sum(W*pnorm(xx, m, s)))
    q <- function(p) uniroot(function(x) cdf(x)-p, c(min(m)-12*max(s), max(m)+12*max(s)), tol=1e-13)$root
    a <- q(1e-5); b <- q(1-1e-5); g <- seq(a,b,length=4001); d <- pdf(g); j <- which.max(d)
    mo <- optimize(pdf, c(g[max(1,j-1)], g[min(4001,j+1)]), maximum=TRUE, tol=1e-12)$maximum
    nloc <- sum(diff(sign(diff(d)))==-2)
    mean <- sum(W*m); sd <- sqrt(sum(W*(s^2+m^2))-mean^2)
    out[[i]] <- c(mode=mo, median=q(.5), mean=mean, sd=sd, lower=q(.025), upper=q(.975), nloc=nloc)
  }
  do.call(rbind,out)
}
run <- function(id, y, se, hs) {
  r <- ref(y, se, hs)
  b <- bayesmeta(y, se, tau.prior=function(t) dhalfnormal(t, scale=hs))
  cat(sprintf('{"id":"%s","y":[%s],"se":[%s],"hn":%s,"mode":[%s],"median":[%s],"mean":[%s],"sd":[%s],"lower":[%s],"upper":[%s],"nloc":[%s],"bm_mode":[%s],"bm_median":[%s],"bm_lower":[%s],"bm_upper":[%s]}\n',
    id, num(y), num(se), hs, num(r[,"mode"]), num(r[,"median"]), num(r[,"mean"]), num(r[,"sd"]), num(r[,"lower"]), num(r[,"upper"]), num(r[,"nloc"]),
    num(b$theta["mode",]), num(b$theta["median",]), num(b$theta["95% lower",]), num(b$theta["95% upper",])))
}
run("outlier", c(0,0,0,0,0,5), rep(.3,6), 0.5)
run("outlier-hn2", c(0,0,0,0,0,5), rep(.3,6), 2)
es <- escalc(measure="OR", ai=lihr.events, n1i=lihr.cases, ci=oihr.events, n2i=oihr.cases, data=SidikJonkman2007)
run("sj2007", as.numeric(es$yi), sqrt(as.numeric(es$vi)), 1)
