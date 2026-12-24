# rf lane: trimfill / regtest / ranktest / fsn / tes / hc checks, metafor 5.2-1 on pc2
library(metafor)
cat("metafor", as.character(packageVersion("metafor")), R.version.string, "\n")
BODY <- r"---(
tc <- function(expr) withCallingHandlers(tryCatch(expr, error=function(e) {cat("  ERROR:", conditionMessage(e), "\n"); NULL}), warning=function(w) {cat("  WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")})
sec <- function(s) cat("\n==================== ", s, " ====================\n")
d <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)

sec("B1 hc(): level other than 95")
for (lv in c(90,95,99,99.9)) { r <- rma(yi, vi, data=d, level=lv); h <- tc(hc(r)); if (!is.null(h)) cat("bcg level", lv, "hc:", h$beta, h$ci.lb, h$ci.ub, "\n") }
set.seed(3); y <- rnorm(20, .3, .1); v <- rep(.01,20)
for (lv in c(95,98,99)) { r <- rma(y, v, level=lv); cat("homogeneous k=20, level", lv, ": "); h <- tc(hc(r)); if (!is.null(h)) cat(h$beta, h$ci.lb, h$ci.ub, " (DL/EE CI:", r$ci.lb, r$ci.ub, ")\n") }
set.seed(4); nfail <- 0; nrun <- 0
for (i in 1:300) { k <- sample(4:30,1); v <- runif(k,.01,.2); y <- rnorm(k,.2,sqrt(v+sample(c(0,.02,.1),1))); r <- rma(y, v, level=99); nrun <- nrun+1; h <- tryCatch(hc(r), error=function(e) NULL); if (is.null(h)) nfail <- nfail+1 }
cat("hc() with level=99 on 300 random datasets (tau2 in 0,.02,.1): failures =", nfail, "of", nrun, "\n")
nfail <- 0; for (i in 1:300) { k <- sample(4:30,1); v <- runif(k,.01,.2); y <- rnorm(k,.2,sqrt(v+sample(c(0,.02,.1),1))); r <- rma(y, v); h <- tryCatch(hc(r), error=function(e) NULL); if (is.null(h)) nfail <- nfail+1 }
cat("hc() with level=95 on 300 random datasets: failures =", nfail, "\n")

sec("B2 hc(): Monte-Carlo check of the percentage point u0 (independent of the gamma approximation)")
hcq <- function(vi, tau2, B=4e5) { wi <- 1/vi; k <- length(vi); W1 <- sum(wi); W2 <- sum(wi^2)/W1
  sd <- sqrt(vi+tau2); Y <- matrix(rnorm(B*k, 0, rep(sd, each=B)), B, k)
  b <- as.vector(Y %*% wi)/W1; Q <- as.vector((Y^2) %*% wi) - W1*b^2; t2 <- pmax(0, (Q-(k-1))/(W1-W2)); U <- b/sqrt((t2*W2+1)/W1); quantile(abs(U), .95) }
for (nm in c("bcg","hine","homog")) {
  if (nm=="bcg") r <- rma(yi, vi, data=d, method="DL")
  if (nm=="hine") { dh <- escalc(measure="RD", n1i=n1i, n2i=n2i, ai=ai, ci=ci, data=dat.hine1989); r <- rma(yi, vi, data=dh, method="DL") }
  if (nm=="homog") { set.seed(11); v <- runif(12,.02,.2); r <- rma(rnorm(12,.3,sqrt(v)), v, method="DL") }
  h <- hc(r); u0 <- (h$ci.ub - h$beta)/h$se; set.seed(99); q <- hcq(r$vi, h$tau2)
  cat(nm, ": k =", r$k, " tau2_DL =", h$tau2, " hc est", h$beta, "CI", h$ci.lb, h$ci.ub, " u0 from hc() =", u0, "  Monte-Carlo 95% point of |U| =", q, "\n")
}
cat("hc est equals inverse-variance (EE) estimate: ", all.equal(c(hc(rma(yi,vi,data=d))$beta), c(rma(yi,vi,data=d,method="EE")$beta)), "\n")
print(hc(rma(yi, vi, data=dh, method="DL")))

sec("B3 trimfill(): equal sampling variances, side not given")
set.seed(3); y <- rnorm(20, .3, .1); v <- rep(.01,20)
r <- rma(y, v); t <- tc(trimfill(r)); if (!is.null(t)) cat("k0", t$k0, "\n")
t <- tc(trimfill(r, side="left")); if (!is.null(t)) cat("with side='left': k0", t$k0, "\n")
dz <- escalc(measure="ZCOR", ri=c(.1,.3,.35,.2,.5,.45,.6,.25), ni=rep(50,8)); r <- rma(yi, vi, data=dz); cat("ZCOR, all n=50: "); t <- tc(trimfill(r)); if (!is.null(t)) cat("k0", t$k0, "\n")
cat("regtest on same object: "); tc(print(regtest(r)$zval))

sec("B4 trimfill(): estimator Q0 with sqrt of negative number")
r <- rma(c(0,1,2,3,4), c(1e-6,1,1,1,1), method="EE")
for (e in c("L0","R0","Q0")) { cat(e, ": "); t <- tc(trimfill(r, side="left", estimator=e)); if (!is.null(t)) cat("k0 =", t$k0, "\n") }
r <- rma(c(0.10,0.35,0.5,0.62,0.9,1.3), c(.0004,.04,.05,.06,.08,.1), method="EE")
for (e in c("L0","R0","Q0")) { cat(e, ": "); t <- tc(trimfill(r, side="left", estimator=e)); if (!is.null(t)) cat("k0 =", t$k0, "\n") }
set.seed(5); nq <- 0; nl <- 0; nn <- 0
for (i in 1:2000) { k <- sample(5:30,1); v <- exp(runif(k, log(.001), log(.5))); y <- rnorm(k,.3,sqrt(v+.02)); keep <- y/sqrt(v) > rnorm(k,.5,1); if (sum(keep)<5) next; y <- y[keep]; v <- v[keep]; r <- rma(y, v, method="EE"); nn <- nn+1
  a <- tryCatch(suppressWarnings(trimfill(r, estimator="Q0"))$k0, error=function(e) NA); b <- tryCatch(suppressWarnings(trimfill(r, estimator="L0"))$k0, error=function(e) NA); if (is.na(a)) nq <- nq+1; if (is.na(b)) nl <- nl+1 }
cat("random selected datasets (EE, auto side):", nn, " Q0 errors:", nq, " L0 errors:", nl, "\n")

sec("B5 trimfill(): metafor vs independent hand implementation; mirror; row order")
tf <- function(yi, vi, side, est="L0", method="EE") {
  if (side=="right") yi <- -yi
  o <- order(yi); yi <- yi[o]; vi <- vi[o]; k <- length(yi); k0 <- 0; old <- -1; it <- 0
  pool <- function(y, v) { w <- 1/v; b <- sum(w*y)/sum(w); if (method=="DL") { Q <- sum(w*(y-b)^2); t2 <- max(0,(Q-(length(y)-1))/(sum(w)-sum(w^2)/sum(w))); w <- 1/(v+t2); b <- sum(w*y)/sum(w) }; b }
  while (k0 != old && it < 100) { it <- it+1; old <- k0
    b <- pool(yi[1:(k-k0)], vi[1:(k-k0)]); dd <- yi - b; rk <- rank(abs(dd), ties.method="first"); Tn <- sum(rk[dd>0])
    if (est=="L0") k0r <- (4*Tn - k*(k+1))/(2*k-1)
    if (est=="Q0") k0r <- k - .5 - sqrt(2*k^2 - 4*Tn + .25)
    if (est=="R0") { neg <- rk[dd<0]; k0r <- k - max(neg) - 1 }
    k0 <- max(0, round(k0r)) }
  if (k0 > 0) { yf <- c(yi, 2*b - yi[(k-k0+1):k]); vf <- c(vi, vi[(k-k0+1):k]) } else { yf <- yi; vf <- vi }
  bf <- pool(yf, vf); if (side=="right") bf <- -bf
  c(k0=k0, b=bf)
}
set.seed(7); nd <- 0; nt <- 0; nm <- 0; no <- 0; nerr <- 0; k0tab <- c()
for (i in 1:400) {
  k <- sample(5:40,1); vi <- runif(k,.01,.3); yi <- rnorm(k,.3,sqrt(vi+.02)); keep <- yi/sqrt(vi) > rnorm(k, .3, 1); if (sum(keep) < 5) next; yi <- yi[keep]; vi <- vi[keep]
  for (m in c("EE","DL")) for (e in c("L0","R0","Q0")) for (s in c("left","right")) {
    r <- rma(yi, vi, method=m); a <- tryCatch({t <- suppressWarnings(trimfill(r, side=s, estimator=e)); c(t$k0, t$beta[1])}, error=function(e) c(NA,NA))
    h <- tryCatch(suppressWarnings(tf(yi, vi, s, e, m)), error=function(e) c(NA,NA)); nt <- nt+1; if (anyNA(a)) nerr <- nerr+1; k0tab <- c(k0tab, a[1])
    if (anyNA(a) != anyNA(h) || (!anyNA(a) && (a[1]!=h[1] || abs(a[2]-h[2])>1e-8))) { nd <- nd+1; if (nd<=5) cat("DIFF", m, e, s, "k=",length(yi), "metafor:", a, " hand:", h, "\n") }
    r2 <- rma(-yi, vi, method=m); a2 <- tryCatch({t <- suppressWarnings(trimfill(r2, side=setdiff(c("left","right"), s), estimator=e)); c(t$k0, -t$beta[1])}, error=function(e) c(NA,NA))
    if (anyNA(a) != anyNA(a2) || (!anyNA(a) && (a[1]!=a2[1] || abs(a[2]-a2[2])>1e-8))) { nm <- nm+1; if (nm<=5) cat("MIRRORDIFF", m, e, s, a, a2, "\n") }
    o <- sample(length(yi)); r3 <- rma(yi[o], vi[o], method=m); a3 <- tryCatch({t <- suppressWarnings(trimfill(r3, side=s, estimator=e)); c(t$k0, t$beta[1])}, error=function(e) c(NA,NA))
    if (anyNA(a) != anyNA(a3) || (!anyNA(a) && (a[1]!=a3[1] || abs(a[2]-a3[2])>1e-8))) { no <- no+1; if (no<=5) cat("ORDERDIFF", m, e, s, a, a3, "\n") }
  }
}
cat("comparisons:", nt, " metafor-vs-hand diffs:", nd, " mirror diffs:", nm, " row-order diffs:", no, " metafor errors/NA:", nerr, "\n"); print(table(k0=k0tab, useNA="ifany"))
cat("auto side vs mirror: "); set.seed(8); bad <- 0; for (i in 1:200) { k <- 15; vi <- runif(k,.01,.3); yi <- rnorm(k,.3,sqrt(vi)); a <- trimfill(rma(yi,vi,method="EE")); b <- trimfill(rma(-yi,vi,method="EE")); if (a$side==b$side || a$k0!=b$k0 || abs(a$beta+b$beta)>1e-8) bad <- bad+1 }; cat("mismatches", bad, "of 200\n")
cat("unit invariance (c=1e-4,1e3; EE, DL, REML): "); set.seed(9); k <- 20; vi <- runif(k,.01,.3); yi <- rnorm(k,.3,sqrt(vi+.05))+ sqrt(vi)
for (m in c("EE","DL","REML")) { a <- trimfill(rma(yi,vi,method=m), side="left"); for (cc in c(1e-2,1e-4,1e3)) { b <- tc(trimfill(rma(yi*cc,vi*cc^2,method=m), side="left")); cat(m, cc, "k0", a$k0, b$k0, "rel diff est", signif((b$beta/cc-a$beta)/a$beta,3), " tau2", signif(a$tau2,6), signif(b$tau2/cc^2,6), "; "); cat(" auto side: "); b2 <- tc(trimfill(rma(yi*cc,vi*cc^2,method=m))); if (!is.null(b2)) cat("k0", b2$k0, b2$side, "\n") } }; cat("\n")
cat("hackshaw1998 (Duval & Tweedie passive smoking example):\n")
dh2 <- dat.hackshaw1998; for (m in c("EE","DL","REML")) for (e in c("L0","R0","Q0")) { r <- rma(yi, vi, data=dh2, method=m); t <- trimfill(r, estimator=e); cat(" ", m, e, "k0=", t$k0, "side", t$side, "RR", round(exp(r$beta[1]),4), "->", round(exp(t$beta[1]),4), "CI", round(exp(t$ci.lb),4), round(exp(t$ci.ub),4), "p.k0", t$p.k0, "se.k0", round(t$se.k0,3), "\n") }
cat("R0 p-value vs 0.5^(k0+1): "); r <- rma(yi, vi, data=dh2, method="EE"); t <- trimfill(r, estimator="R0"); cat(t$p.k0, 0.5^(t$k0+1), "\n")
cat("NA rows + k0=0 / k0>0: fill length, funnel:\n"); d2 <- dh2; d2$yi[3] <- NA; r <- tc(rma(yi, vi, data=d2)); t <- tc(trimfill(r)); cat(" k0", t$k0, "length(fill)", length(t$fill), "k", t$k, "k.f", t$k.f, "\n"); pdf(NULL); tc(funnel(t)); d3 <- d; d3$yi[3] <- NA; r <- tc(rma(yi, vi, data=d3)); t <- tc(trimfill(r, side="left")); cat(" bcg k0", t$k0, "length(fill)", length(t$fill), "k", t$k, "k.f", t$k.f, "\n"); tc(funnel(t)); invisible(dev.off())
cat("ties in yi (different vi), row order:\n"); y <- c(-.2,.1,.3,.5,.9,1.2,1.2,1.2); v <- c(.01,.02,.03,.1,.2,.3,.05,.6)
for (o in list(1:8, c(1,2,3,4,5,8,7,6), 8:1)) { r <- rma(y[o], v[o], method="EE"); t <- trimfill(r, side="left"); cat("  k0", t$k0, "est", t$beta[1], "\n") }
cat("moderators refused: "); tc(trimfill(rma(yi, vi, mods=~ablat, data=d)))
cat("maxiter: "); tc(trimfill(rma(yi, vi, data=dh2), maxiter=1))
cat("test/level carried to filled model? (same as metafor register rows M06/M68): "); r <- rma(yi, vi, data=dh2, test="knha", level=90); t <- trimfill(r); cat("orig test", r$test, "level", r$level, " filled test", t$test, "level", t$level, "\n")

sec("B6 regtest()")
de <- dat.egger2001; de <- escalc(measure="OR", ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=de)
r <- rma(yi, vi, data=de)
for (p in c("sei","vi","ni","ninv","sqrtni","sqrtninv")) for (m in c("rma","lm")) {
  a <- tc(regtest(r, model=m, predictor=p)); x <- switch(p, sei=sqrt(de$vi), vi=de$vi, ni=de$n1i+de$n2i, ninv=1/(de$n1i+de$n2i), sqrtni=sqrt(de$n1i+de$n2i), sqrtninv=1/sqrt(de$n1i+de$n2i))
  if (m=="lm") { f <- summary(lm(yi ~ x, weights=1/vi, data=de)); h <- c(coef(f)[2,3], coef(f)[2,4], f$df[2], coef(f)[1,1], coef(f)[1,1]-qt(.975,f$df[2])*coef(f)[1,2]) } else { f <- rma(yi, vi, mods=~x, data=de); h <- c(f$zval[2], f$pval[2], NA, f$beta[1], f$ci.lb[1]) }
  cat(sprintf("%-8s %-3s  stat %.6f p %.6f df %s est %s ci.lb %s | hand: %.6f %.6f %s %.6f %.6f\n", p, m, a$zval, a$pval, format(a$ddf), format(a$est), format(a$ci.lb), h[1], h[2], format(h[3]), h[4], h[5])) }
cat("classical Egger (lm of z on precision, intercept t): "); f <- summary(lm(I(yi/sqrt(vi)) ~ I(1/sqrt(vi)), data=de)); cat(coef(f)[1,3], coef(f)[1,4], " regtest lm/sei:", regtest(r, model="lm")$zval, regtest(r, model="lm")$pval, "\n")
cat("mirror: "); r2 <- rma(-yi, vi, data=de); for (m in c("rma","lm")) { a <- regtest(r, model=m); b <- regtest(r2, model=m); cat(m, a$zval + b$zval, a$est + b$est, a$ci.lb + b$ci.ub, "; ") }; cat("\n")
cat("row order: "); o <- sample(nrow(de)); r3 <- rma(yi, vi, data=de[o,]); for (m in c("rma","lm")) cat(m, regtest(r, model=m)$zval - regtest(r3, model=m)$zval, "; "); cat("\n")
cat("unit invariance of z (yi*c, vi*c^2):\n"); for (cc in c(1e-4,1e-2,10,1e3)) { for (m in c("rma","lm")) for (meth in c("REML","DL","EE")) { a <- regtest(de$yi, de$vi, model=m, method=meth); b <- tc(regtest(de$yi*cc, de$vi*cc^2, model=m, method=meth)); cat(sprintf("  c=%g %s %s: z %.8f vs %.8f; est/c %.8f vs %.8f\n", cc, m, meth, a$zval, b$zval, a$est, b$est/cc)) } }
cat("equal SE: "); tc(regtest(c(.1,.2,.3,.4), vi=rep(.01,4)))
cat("k=3: "); a <- tc(regtest(c(.1,.5,.3), vi=c(.01,.04,.09))); cat(a$zval, a$pval, "\n"); cat("k=3 lm: "); a <- tc(regtest(c(.1,.5,.3), vi=c(.01,.04,.09), model="lm")); cat(a$zval, a$pval, a$ddf, "\n")
cat("k=2: "); a <- tc(regtest(c(.1,.5), vi=c(.01,.04))); cat("k=2 lm: "); a <- tc(regtest(c(.1,.5), vi=c(.01,.04), model="lm")); if (!is.null(a)) cat(a$zval, a$pval, a$ddf, "\n")
cat("ni missing: "); tc(regtest(c(.1,.5,.3,.2), vi=c(.01,.04,.09,.02), predictor="ni"))
cat("ni with NA in vector interface: "); a <- tc(regtest(c(.1,.5,.3,.2,.4), vi=c(.01,.04,.09,.02,.05), ni=c(100,25,11,50,NA), predictor="ninv")); cat(a$zval, "\n")
cat("ni with NA via model object (same as metafor register row M28): "); rr <- rma(c(.1,.5,.3,.2,.4), c(.01,.04,.09,.02,.05)); a <- tc(regtest(rr, ni=c(100,25,11,50,NA), predictor="ninv")); cat(a$zval, " fit k:", a$fit$k, "\n")
cat("object with moderators: "); rm1 <- rma(yi, vi, mods=~ablat, data=d); a <- regtest(rm1); f <- rma(yi, vi, mods=~ablat+sqrt(vi), data=d); cat(a$zval, f$zval[3], is.null(a$est), "\n")
cat("knha object: "); rk <- rma(yi, vi, data=de, test="knha"); a <- regtest(rk); f <- rma(yi, vi, mods=~sqrt(vi), data=de, test="knha"); cat(a$zval, f$zval[2], a$ddf, f$ddf, a$pval, f$pval[2], "\n")
cat("rma.mh object: "); rmh <- rma.mh(ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=dat.egger2001); a <- tc(regtest(rmh)); cat(a$zval, a$pval, a$fit$method, "\n")
cat("Peters / Macaskill / Harbord vs meta::metabias (information only):\n")
if (requireNamespace("meta", quietly=TRUE)) { mm <- meta::metabin(ai, n1i, ci, n2i, data=dat.egger2001, sm="OR", method="Inverse")
  pb <- meta::metabias(mm, method.bias="Peters"); cat("  meta Peters t =", pb$statistic, "p =", pb$p.value, " | metafor lm/ninv t =", regtest(r, model="lm", predictor="ninv")$zval, "p =", regtest(r, model="lm", predictor="ninv")$pval, "\n")
  pb <- meta::metabias(mm, method.bias="Egger"); cat("  meta Egger t =", pb$statistic, "p =", pb$p.value, " | metafor lm/sei t =", regtest(r, model="lm")$zval, "\n")
  pb <- meta::metabias(mm, method.bias="Macaskill"); cat("  meta Macaskill t =", pb$statistic, "p =", pb$p.value, " | metafor lm/ni t =", regtest(r, model="lm", predictor="ni")$zval, "\n")
  pb <- meta::metabias(mm, method.bias="Begg"); cat("  meta Begg z =", pb$statistic, "p =", pb$p.value, " | metafor ranktest tau =", ranktest(r)$tau, "p =", ranktest(r)$pval, "\n") }

sec("B7 ranktest()")
yi <- de$yi; vi <- de$vi; w <- 1/vi; th <- sum(w*yi)/sum(w); vs <- vi - 1/sum(w); ts <- (yi-th)/sqrt(vs)
a <- ranktest(yi, vi); h <- cor.test(ts, vi, method="kendall"); cat("tau", a$tau, h$estimate, " p", a$pval, h$p.value, "\n")
# Begg & Mazumdar by hand: z = (P-Q)/sqrt(k(k-1)(2k+5)/18)
k <- length(yi); S <- 0; for (i in 1:(k-1)) for (j in (i+1):k) S <- S + sign(ts[i]-ts[j])*sign(vi[i]-vi[j]); z <- S/sqrt(k*(k-1)*(2*k+5)/18); cat("hand: tau", S/(k*(k-1)/2), " normal-approx z", z, "p", 2*pnorm(-abs(z)), " ranktest exact=FALSE p", ranktest(yi, vi, exact=FALSE)$pval, " exact=TRUE p", ranktest(yi, vi, exact=TRUE)$pval, "\n")
cat("ties (two equal vi): "); vt <- vi; vt[2] <- vt[1]; a <- tc(ranktest(yi, vt)); h <- suppressWarnings(cor.test((yi-sum(yi/vt)/sum(1/vt))/sqrt(vt-1/sum(1/vt)), vt, method="kendall")); cat(a$tau, h$estimate, a$pval, h$p.value, "\n")
cat("row order: "); o <- sample(k); b <- ranktest(yi[o], vi[o]); cat(a0 <- ranktest(yi, vi)$tau - b$tau, ranktest(yi, vi)$pval - b$pval, "\n")
cat("mirror: "); b <- ranktest(-yi, vi); cat(ranktest(yi, vi)$tau + b$tau, ranktest(yi, vi)$pval - b$pval, "\n")
cat("unit: "); for (cc in c(1e-4,1e3)) { b <- ranktest(yi*cc, vi*cc^2); cat(cc, b$tau - ranktest(yi, vi)$tau, b$pval - ranktest(yi, vi)$pval, "; ") }; cat("\n")
cat("k=2: "); a <- tc(ranktest(c(.1,.5), c(.01,.04))); if (!is.null(a)) cat(a$tau, a$pval, "\n"); cat("k=3: "); a <- tc(ranktest(c(.1,.5,.3), c(.01,.04,.09))); cat(a$tau, a$pval, "\n")
cat("equal vi: "); a <- tc(ranktest(c(.1,.5,.3,.2), rep(.01,4))); if (!is.null(a)) cat(a$tau, a$pval, "\n")
cat("k=60 (exact p not available beyond 49): "); set.seed(2); v60 <- runif(60,.01,.3); y60 <- rnorm(60,0,sqrt(v60)); a <- tc(ranktest(y60, v60)); cat(a$tau, a$pval, " exact=TRUE:", tc(ranktest(y60, v60, exact=TRUE))$pval, "\n")
cat("model with moderators: "); a <- tc(ranktest(rm1)); if (!is.null(a)) cat(a$tau, a$pval, " (same as for intercept-only: ", ranktest(rma(yi,vi,data=d))$tau, ")\n")

sec("B8 fsn()")
yi <- d$yi; vi <- d$vi; k <- length(yi); zi <- yi/sqrt(vi)
a <- fsn(yi, vi); cat("Rosenthal:", a$fsnum, " hand:", (sum(zi)/qnorm(.95))^2 - k, " p", a$pval, pnorm(abs(sum(zi))/sqrt(k), lower.tail=FALSE), "\n")
a <- fsn(yi, vi, alpha=.01); cat("Rosenthal alpha=.01:", a$fsnum, " hand:", (sum(zi)/qnorm(.99))^2 - k, "\n")
a <- fsn(-yi, vi); cat("Rosenthal mirrored:", a$fsnum, "\n")
a <- fsn(yi, vi, type="Orwin"); w <- 1/vi; est <- sum(w*yi)/sum(w); cat("Orwin default target:", a$fsnum, a$target, " hand:", k, est/2, "\n")
a <- fsn(yi, vi, type="Orwin", target=-.1); cat("Orwin target -.1:", a$fsnum, " hand:", k*(est+.1)/(-.1), "\n")
a <- fsn(yi, vi, type="Orwin", target=.1); cat("Orwin target +.1 (opposite sign, documented flip):", a$fsnum, a$target, "\n")
a <- fsn(yi, type="Orwin", target=-.1); cat("Orwin unweighted:", a$fsnum, " hand:", k*(mean(yi)+.1)/(-.1), "\n")
a <- fsn(yi, vi, type="Orwin", target=-2); cat("Orwin target beyond estimate:", a$fsnum, "\n")
a <- tc(fsn(yi, vi, type="Orwin", target=0)); cat("Orwin target 0:", a$fsnum, "\n"); a <- tc(fsn(-yi, vi, type="Orwin", target=0L)); cat("Orwin target 0L (integer zero), positive estimate:", a$fsnum, "; negative estimate:", tc(fsn(yi, vi, type="Orwin", target=0L))$fsnum, "\n")
a <- fsn(yi, vi, type="Rosenberg"); cat("Rosenberg:", a$fsnum, " hand:", k*((sum(w*yi)/qnorm(.975))^2 - sum(w))/sum(w), " p", a$pval, 2*pnorm(-abs(est*sqrt(sum(w)))), "\n")
a <- fsn(yi, vi, type="Binomial"); kp <- sum(yi>0); n <- 0; while (binom.test(kp+n/2, k+n)$p.value < .05) n <- n+2; cat("Binomial:", a$fsnum, " hand:", n, "\n")
cat("exact integer result is not bumped by ceiling: "); a <- fsn(c(1,1,1,1)*qnorm(.95)*1.5, rep(1,4)); cat(a$fsnum, " hand exact:", (4*1.5)^2 - 4, "\n")
cat("huge z: "); a <- tc(fsn(c(50,60,70), c(1,1,1))); cat(a$fsnum, (180/qnorm(.95))^2-3, a$pval, "\n")
cat("type partial matching (same as metafor register row M29): type='R' ->", tc(fsn(yi, vi, type="R"))$type, "; type='o' ->", tc(fsn(yi, vi, type="o"))$type, "; type='e' ->", tc(fsn(yi, vi, type="e"))$type, "\n")
cat("General (REML) brute-force check of the returned N: smallest N with p(N) >= alpha using metafor's own .fsn.gen\n")
gen <- metafor:::.fsn.gen
chk <- function(yi, vi, method="REML", alpha=.05, exact=FALSE, target=NULL) {
  a <- tryCatch(if (is.null(target)) fsn(yi, vi, type="General", method=method, alpha=alpha, exact=exact) else fsn(yi, vi, type="General", method=method, target=target, exact=exact), error=function(e) NULL); if (is.null(a)) return(c(NA,NA,NA))
  tmp <- rma(yi, vi, method=method); vt <- 1/mean(1/vi); N <- a$fsnum; if (N==0 || N > 3000) return(c(N,N,0))
  f <- function(n) { set.seed(1); g <- gen(n, yi=yi, vi=vi, vt=vt, est=tmp$beta[1], tau2=tmp$tau2, tau2fix=NULL, test="z", weighted=TRUE, target=if (is.null(target)) NULL else sign(tmp$beta[1])*abs(target), alpha=alpha, exact=exact, method=method, mumiss=0, upperint=1e3, maxint=1e7, newest=TRUE); if (is.null(target)) g$pval.fsn >= alpha else abs(g$est.fsn) <= abs(target) }
  ok <- sapply(1:(N+3), f); first <- which(ok)[1]; nonmono <- any(diff(ok) < 0)
  c(N, first, nonmono) }
set.seed(21); res <- NULL
for (i in 1:120) { k <- sample(5:30,1); v <- runif(k,.01,.2); y <- rnorm(k,.25,sqrt(v+sample(c(0,.02,.08),1))); res <- rbind(res, chk(y, v)) }
res <- res[!is.na(res[,1]) & res[,1] > 0 & res[,1] <= 3000,,drop=FALSE]; cat("  p-value version: datasets with 0<N<=3000:", nrow(res), "; returned N == brute-force first N:", sum(res[,1]==res[,2], na.rm=TRUE), "; returned - first:"); print(table(res[,1]-res[,2], useNA="ifany")); cat("  non-monotone p(N) cases:", sum(res[,3]), "\n")
set.seed(22); res <- NULL
for (i in 1:120) { k <- sample(5:30,1); v <- runif(k,.01,.2); y <- rnorm(k,.25,sqrt(v+sample(c(0,.02,.08),1))); res <- rbind(res, chk(y, v, target=.05)) }
res <- res[!is.na(res[,1]) & res[,1] > 0 & res[,1] <= 3000,,drop=FALSE]; cat("  target version (target=.05): datasets:", nrow(res), "; equal:", sum(res[,1]==res[,2], na.rm=TRUE), "; returned - first:"); print(table(res[,1]-res[,2], useNA="ifany"))
set.seed(23); res <- NULL
for (i in 1:40) { k <- sample(5:20,1); v <- runif(k,.01,.2); y <- rnorm(k,.25,sqrt(v+sample(c(0,.02,.08),1))); res <- rbind(res, chk(y, v, exact=TRUE)) }
res <- res[!is.na(res[,1]) & res[,1] > 0 & res[,1] <= 3000,,drop=FALSE]; cat("  exact=TRUE p-value version: datasets:", nrow(res), "; equal:", sum(res[,1]==res[,2], na.rm=TRUE), "; returned - first:"); print(table(res[,1]-res[,2], useNA="ifany")); cat("  non-monotone:", sum(res[,3]), "\n")
cat("General EE vs Rosenberg / Orwin: "); cat(fsn(yi, vi, type="General", method="EE")$fsnum, fsn(yi, vi, type="Rosenberg")$fsnum, " | ", fsn(yi, vi, type="General", method="EE", target=-.1)$fsnum, fsn(yi, vi, type="Orwin", target=-.1)$fsnum, "\n")
cat("fsn changes the RNG state: "); set.seed(1); u1 <- runif(1); set.seed(1); invisible(fsn(yi, vi, type="General")); u2 <- runif(1); cat(u1, u2, "\n")
cat("unit invariance, General REML (c=1e-3, 1e3): "); for (cc in c(1e-3,1e3)) cat(tc(fsn(yi*cc, vi*cc^2, type="General"))$fsnum, ""); cat(" c=1:", fsn(yi, vi, type="General")$fsnum, "\n")

sec("B9 tes()")
dt <- dat.dorn2007; dt <- escalc(measure="RR", ai=x.a, n1i=n.a, ci=x.p, n2i=n.p, data=dt)
a <- tes(dt$yi, dt$vi, progbar=FALSE); w <- 1/dt$vi; th <- sum(w*dt$yi)/sum(w); se <- sqrt(dt$vi); pw <- pnorm(qnorm(.975), th/se, lower.tail=FALSE) + pnorm(-qnorm(.975), th/se)
cat("O", a$O, sum(abs(dt$yi/se) >= qnorm(.975)), " E", a$E, sum(pw), " theta", a$theta, th, " test", a$test, " p", a$pval, "\n")
pb <- function(p) { d0 <- 1; for (q in p) d0 <- c(d0*(1-q), 0) + c(0, d0*q); d0 }   # Poisson-binomial pmf by DP
pm <- pb(pw); cat("exact p (greater) by DP:", sum(pm[(a$O+1):length(pm)]), " tes:", a$pval, "\n")
a2 <- tes(dt$yi, dt$vi, tes.alternative="two.sided", test="exact", progbar=FALSE); cat("two-sided exact: tes", a2$pval, " DP:", sum(pm[pm <= pm[a$O+1]*(1+1e-7)]), "\n")
a3 <- tes(dt$yi, dt$vi, test="chi2"); cat("chi2: tes", a3$X2, a3$pval, " hand:", (a$O-a$E)^2/a$E + (a$O-a$E)^2/(a$k-a$E), pchisq((a$O-a$E)^2/a$E + (a$O-a$E)^2/(a$k-a$E), 1, lower.tail=FALSE)/2, "\n")
a4 <- tes(dt$yi, dt$vi, test="binom"); cat("binom: tes", a4$pval, " hand:", pbinom(a$O-1, a$k, a$E/a$k, lower.tail=FALSE), "\n")
cat("theta.lim root check: p at theta.lim =", tes(dt$yi, dt$vi, theta=a$theta.lim, progbar=FALSE)$pval, " (tes.alpha 0.10); theta.lim =", a$theta.lim, "\n")
cat("one-sided alternative greater/less mirror: "); b1 <- tes(dt$yi, dt$vi, alternative="greater", progbar=FALSE); b2 <- tes(-dt$yi, dt$vi, alternative="less", progbar=FALSE); cat(b1$O, b2$O, b1$E, b2$E, b1$pval, b2$pval, b1$theta.lim, b2$theta.lim, "\n")
cat("mirror two-sided: "); b2 <- tes(-dt$yi, dt$vi, progbar=FALSE); cat(a$O, b2$O, a$E - b2$E, a$pval - b2$pval, a$theta.lim + b2$theta.lim, "\n")
rr <- rma(yi, vi, data=dt); a5 <- tes(rr, progbar=FALSE); t2 <- rr$tau2; thr <- rr$beta[1]; pwr <- pnorm((thr - qnorm(.975)*se)/sqrt(se^2+t2)) + pnorm((-qnorm(.975)*se - thr)/sqrt(se^2+t2))
cat("model object with tau2 (integrated power) E:", a5$E, " closed form:", sum(pwr), " max abs diff in power:", max(abs(a5$power - pwr)), "\n")
cat("tiny tau2 (1e-10) integration: "); a6 <- tc(tes(dt$yi, dt$vi, theta=th, tau2=1e-10, progbar=FALSE)); cat(a6$E, " vs tau2=0:", a$E, "\n")
cat("unit invariance with tau2 (c=1e-3,1e3): "); for (cc in c(1e-3,1e3)) { rc <- rma(dt$yi*cc, dt$vi*cc^2); b <- tc(tes(rc, progbar=FALSE)); cat(cc, "E", b$E, "p", b$pval, "theta.lim/c", b$theta.lim/cc, "; ") }; cat(" c=1: E", a5$E, "p", a5$pval, "theta.lim", a5$theta.lim, "\n")
cat("all significant: "); b <- tc(tes(c(.5,.6,.7,.8), c(.01,.01,.02,.02), progbar=FALSE)); cat(b$O, b$E, b$pval, b$theta.lim, "\n")
cat("none significant: "); b <- tc(tes(c(.05,-.06,.07,.08), c(.01,.01,.02,.02), progbar=FALSE)); cat(b$O, b$E, b$pval, format(b$theta.lim), "\n")
cat("k=1: "); b <- tc(tes(.5, .01, progbar=FALSE)); if (!is.null(b)) cat(b$O, b$E, b$pval, "\n")
cat("p exactly at alpha (z = qnorm(.975)): sig =", tes(qnorm(.975)*.1, .01, theta=.2, progbar=FALSE)$O, "\n")
cat("H0 != 0: "); b <- tes(dt$yi, dt$vi, H0=.1, progbar=FALSE); pw2 <- pnorm(qnorm(.975), (th-.1)/se, lower.tail=FALSE) + pnorm(-qnorm(.975), (th-.1)/se); cat(b$E, sum(pw2), b$O, sum(abs((dt$yi-.1)/se) >= qnorm(.975)), "\n")
cat("model with moderators: "); b <- tc(tes(rma(yi, vi, mods=~ablat, data=d), progbar=FALSE)); cat(b$O, b$E, b$pval, "\n")

sec("B10 rank check with an absolute eigenvalue threshold (rma.uni control evtol=1e-07): regtest / trimfill on precise studies")
set.seed(101); k <- 10; sei <- seq(.010, .020, length.out=k); yi <- rnorm(k, .05, sei) + 1.5*sei; vi <- sei^2
cat("k=10, SE from 0.010 to 0.020 (vi 1e-4 to 4e-4): smallest eigenvalue of X'X for X=[1, vi]:", min(eigen(crossprod(cbind(1, vi)))$values), "\n")
cat(" regtest(predictor='vi', model='rma'): "); a <- tc(regtest(yi, vi, predictor="vi")); if (!is.null(a)) cat("z", a$zval, "\n")
cat(" regtest(predictor='vi', model='lm'):  "); a <- tc(regtest(yi, vi, predictor="vi", model="lm")); if (!is.null(a)) cat("t", a$zval, "limit est", a$est, "\n")
cat(" same data x100 (SE 1 to 2), predictor='vi', rma: "); a <- tc(regtest(yi*100, vi*1e4, predictor="vi", method="EE")); b <- tc(regtest(yi, vi, predictor="vi", model="lm")); if (!is.null(a)) cat("z", a$zval, " limit est/100", a$est/100, "\n")
cat(" by hand (EE meta-regression on vi): "); X <- cbind(1, vi); W <- diag(1/vi); bh <- solve(t(X)%*%W%*%X, t(X)%*%W%*%yi); cat("z", bh[2]/sqrt(solve(t(X)%*%W%*%X)[2,2]), " limit est", bh[1], "\n")
n <- c(5000, 8000, 12000, 20000, 30000, 50000, 80000, 100000); set.seed(102); vi2 <- 4/n; yi2 <- rnorm(8, .02, sqrt(vi2))
cat("k=8, n from 5,000 to 100,000: smallest eigenvalue for X=[1, 1/n]:", min(eigen(crossprod(cbind(1, 1/n)))$values), "\n")
cat(" regtest(predictor='ninv'): "); a <- tc(regtest(yi2, vi2, ni=n, predictor="ninv")); if (!is.null(a)) cat("z", a$zval, "\n")
cat(" regtest(predictor='sqrtninv'): "); a <- tc(regtest(yi2, vi2, ni=n, predictor="sqrtninv")); if (!is.null(a)) cat("z", a$zval, "\n")
cat(" regtest(predictor='ninv', model='lm'): "); a <- tc(regtest(yi2, vi2, ni=n, predictor="ninv", model="lm")); if (!is.null(a)) cat("t", a$zval, "\n")
set.seed(103); sei3 <- runif(12, 1e-4, 2e-4); yi3 <- rnorm(12, 1e-3, sei3)
cat("k=12, SE from 1e-4 to 2e-4: smallest eigenvalue for X=[1, sei]:", min(eigen(crossprod(cbind(1, sei3)))$values), "\n")
cat(" regtest(): "); a <- tc(regtest(yi3, sei=sei3)); if (!is.null(a)) cat("z", a$zval, "\n")
cat(" trimfill() without side: "); a <- tc(trimfill(rma(yi3, sei=sei3))); if (!is.null(a)) cat("k0", a$k0, "\n")
cat(" trimfill(side='left'): "); a <- tc(trimfill(rma(yi3, sei=sei3), side="left")); if (!is.null(a)) cat("k0", a$k0, "\n")
cat(" model object with control=list(evtol=0) as work-around: "); a <- tc(regtest(rma(yi, vi, control=list(evtol=0)), predictor="vi")); if (!is.null(a)) cat("z", a$zval, "\n")
cat("fsn(type='Binomial') without vi (not needed by the method): "); a <- tc(fsn(d$yi, type="Binomial")); if (!is.null(a)) cat(a$fsnum, "\n")
cat("\nDONE\n")

)---"
for (.e in parse(text=BODY, keep.source=FALSE)) tryCatch(eval(.e, globalenv()), error=function(err) cat("  STATEMENT ERROR:", conditionMessage(err), "\n"))
cat("\nEND OF SCRIPT\n")
