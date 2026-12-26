# Independent base-R reference for effect-size-converter/lnm.js. Run through webR (see RESULTS.md). Writes reference.json.
# SAFE is checked without simulation: the mean, variance and valid share of lnM* are computed by numerical integration.
# lnM* = 0.5 (log(MSB*/MSW* - 1) - log n0) given MSB* > MSW*, MSB* = (n0/2) D^2, D ~ N(delta, varD).
library(numDeriv)
raw <- list(
 list(design="independent", m1=10, sd1=2,   n1=30, m2=7,    sd2=3,   n2=30),   # orchaRd's help-page example
 list(design="independent", m1=0,  sd1=1,   n1=5,  m2=0.7,  sd2=1,   n2=5),    # MSB < MSW
 list(design="independent", m1=5,  sd1=1,   n1=40, m2=5,    sd2=1,   n2=40),   # no difference
 list(design="independent", m1=11.5, sd1=1.76, n1=4, m2=12, sd2=1.66, n2=12),
 list(design="independent", m1=3,  sd1=0.5, n1=7,  m2=1.2,  sd2=1.4, n2=3),
 list(design="independent", m1=100, sd1=15, n1=200, m2=92,  sd2=12,  n2=150),
 list(design="independent", m1=0,  sd1=1,   n1=10, m2=0.46, sd2=1,   n2=10),   # just above the boundary
 list(design="independent", m1=1,  sd1=1,   n1=2,  m2=4,    sd2=2,   n2=2),    # smallest n
 list(design="paired", m1=10, sd1=2, n1=30, m2=7, sd2=3, r=0.5),
 list(design="paired", m1=5,  sd1=1, n1=40, m2=5, sd2=1, r=0.8),
 list(design="paired", m1=2,  sd1=1, n1=8,  m2=3, sd2=1.6, r=-0.3),
 list(design="paired", m1=0,  sd1=1, n1=12, m2=0.6, sd2=1.1, r=0.7))
one <- function(p) {
  paired <- p$design == "paired"; n2 <- if (paired) p$n1 else p$n2; n1 <- p$n1
  n0 <- 2*n1*n2/(n1+n2)
  lnM <- function(z) { dl <- z[1]-z[2]; msb <- n0/2*dl^2
    msw <- if (paired) (z[3]+z[4])/2 else ((n1-1)*z[3]+(n2-1)*z[4])/(n1+n2-2); log(sqrt((msb-msw)/n0)/sqrt(msw)) }
  v1 <- p$sd1^2; v2 <- p$sd2^2; cv <- if (paired) p$r*p$sd1*p$sd2 else 0
  z <- c(p$m1, p$m2, v1, v2)
  # delta method by numerical gradient over the 4 summary statistics, plus the second-order term of (delta)^2 that eq 5/6 keep
  S <- matrix(0,4,4); S[1,1] <- v1/n1; S[2,2] <- v2/n2; S[1,2] <- S[2,1] <- if (paired) cv/n1 else 0
  S[3,3] <- 2*v1^2/(n1-1); S[4,4] <- 2*v2^2/(n2-1); S[3,4] <- S[4,3] <- if (paired) 2*cv^2/(n1-1) else 0
  varD <- S[1,1]+S[2,2]-2*S[1,2]
  msb <- n0/2*(p$m1-p$m2)^2; msw <- if (paired) (v1+v2)/2 else ((n1-1)*v1+(n2-1)*v2)/(n1+n2-2)
  def <- msb > msw; pi <- NA; vd <- NA; first <- NA
  if (def) { pi <- lnM(z); g <- grad(lnM, z)
    # eq 5 uses 2 MSW^2/(N-2) for var(MSW); the plug-in of var(s1^2), var(s2^2) equals it only when s1 = s2
    if (!paired) { S[3,3] <- 2*msw^2/(n1-1); S[4,4] <- 2*msw^2/(n2-1) }
    first <- drop(t(g) %*% S %*% g); vd <- first + (n0/2)^2*2*varD^2/(4*(msb-msw)^2) }
  # weights of the two chi-squares in MSW*
  if (paired) { l <- eigen(matrix(c(v1,cv,cv,v2),2), symmetric=TRUE)$values; w <- l/(2*(n1-1)); df <- c(n1-1,n1-1) }
  else { w <- c(v1,v2)/(n1+n2-2); df <- c(n1-1,n2-1) }
  dl <- abs(p$m1-p$m2); sD <- sqrt(varD)
  # given MSW* = m: integrate over D beyond +-c, with D = +-(c + t^2) to remove the log singularity's effect
  inner <- function(m) { c0 <- sqrt(2*m/n0)
    f <- function(k) { h <- function(t) { D <- c0+t^2; y <- 0.5*(log(n0/2*D^2/m-1)-log(n0)); y[t==0] <- 0
      2*t*y^k*(dnorm(D,dl,sD)+dnorm(-D,dl,sD)) }
      hi <- sqrt(max(dl+10*sD-c0, 6*sD)); mid <- sqrt(max(dl-c0, 0)); br <- unique(sort(c(0, min(.3*hi, .5), mid, hi)))
      s <- 0; for (i in seq_len(length(br)-1)) s <- s + integrate(h, br[i], br[i+1], rel.tol=1e-10, subdivisions=2000, stop.on.error=FALSE)$value; s }
    c(pnorm(-c0,dl,sD)+pnorm(c0,dl,sD,lower.tail=FALSE), f(1), f(2)) }
  # mix over MSW*: Gauss-type midpoint rule in the quantiles of both chi-squares, on a smooth transform with thin tails
  u <- (seq_len(600)-0.5)/600; q <- u^3*(10-15*u+6*u^2); wq <- 30*u^2*(1-u)^2; wq <- wq/sum(wq)
  a <- w[1]*qchisq(q,df[1]); b <- w[2]*qchisq(q,df[2]); M <- outer(a,b,"+"); W <- outer(wq,wq)
  gr <- exp(seq(log(min(M))-1e-6, log(max(M))+1e-6, length.out=400)); G <- vapply(gr, inner, numeric(3))
  I <- vapply(1:3, function(k) sum(W*splinefun(log(gr), G[k,])(log(M))), 0)
  mean <- I[2]/I[1]; var <- I[3]/I[1]-mean^2
  list(n0=n0, MSB=msb, MSW=msw, lnM=pi, varDelta=vd, undefinedShare=1-I[1], bootMean=mean, vi=var, yi=if (def) 2*pi-mean else mean)
}
js <- function(x) if (is.character(x)) paste0('"',x,'"') else if (is.na(x)) "null" else format(x, digits=12, scientific=FALSE, trim=TRUE)
ob <- function(l) paste0("{", paste0('"', names(l), '": ', vapply(l, js, ""), collapse=", "), "}")
res <- lapply(raw, one)
# Noncentral F check of the undefined share of the plug-in itself (theta = 0.2, n = 3 and 7: the paper reports 63.5%)
f37 <- pf(1, 1, 8, ncp = 3*7/10*0.2^2)
writeLines(c("{", paste0('"R": "', R.version.string, '",'), paste0('"undefined_3_7_theta0.2": ', format(f37, digits=10), ","),
  '"cases": [', paste0('{"input": ', vapply(raw, ob, ""), ', "expected": ', vapply(res, ob, ""), "}", c(rep(",", length(raw)-1), "")), "]}"),
  "/host/wt/lnm/validation/lnm/reference.json")
cat(vapply(res, ob, ""), sep="\n"); print(f37)
