# Extra register-row checks. Each prints: id | package value | reference value. Verdicts are assigned by hand afterwards.
options(warn=-1, digits=5)
.libPaths(c("F:/claude-temp/relbench/lib", .Library))
suppressPackageStartupMessages({library(metafor)})
Pk <- function(p) suppressWarnings(suppressPackageStartupMessages(library(p, character.only=TRUE)))
X <- function(id, got, right=NA, note="") {
  g <- tryCatch(paste(signif(as.numeric(unlist(got)),5), collapse=" "), error=function(e) paste("ERR", conditionMessage(e)))
  r <- tryCatch(paste(signif(as.numeric(unlist(right)),5), collapse=" "), error=function(e) "ERR")
  cat(sprintf("R%-4s | pkg: %-30s | ref: %-30s | %s\n", id, g, r, note))
}
T <- function(id, expr, right=NA, note="") {
  g <- tryCatch(expr, error=function(e) paste0("ERROR: ", conditionMessage(e)))
  if (is.character(g) && length(g)==1 && startsWith(g,"ERROR")) cat(sprintf("R%-4s | pkg: %-30s | ref: %-30s | %s\n", id, g, paste(right,collapse=" "), note)) else X(id, g, right, note)
}
q <- function(e) { capture.output(r <- suppressMessages(e)); r }

## ---------------- esc ----------------
Pk("esc")
T(84, q(convert_or2d(or=2,se=.3,totaln=100,es.type="eta"))[c("es","se","ci.lo","ci.hi")], NA, "SE/CI of eta-squared from OR; eta in [0,1]?")
e <- q(convert_d2etasq(d=.7,se=.5,grp1n=70,grp2n=80)); X(85, c(e$es, e$se, e$var), NA, "eta2 point/se/var; check formula by delta method below")
# delta method: eta2 = d^2/(d^2+a), a=(n1+n2)^2/(n1 n2); d eta2/dd = 2 d a/(d^2+a)^2
a <- 150^2/(70*80); X("85b", (2*.7*a/(.49+a)^2)*.5, NA, "delta-method SE of eta2 for se_d=.5")
r1 <- q(convert_d2r(d=2.5,se=.25,grp1n=60,grp2n=60)); X(86, c(r1$es, r1$se), c(r1$es, sqrt(16*.0625/(6.25+4)^3)), "r and SE; ref delta method")
tr <- q(esc_t(t=5, totaln=30, es.type="r")); X(87, c(tr$es, tr$se), NA, "esc_t es.type=r (r, se)")
tt <- q(esc_t(t=2.5,totaln=120,grp1n=20,grp2n=100)); X(88, tt$es, 2.5*sqrt(1/20+1/100), "d for 20 vs 100 (ref t*sqrt(1/n1+1/n2)); totaln+grp sizes")
tt0 <- q(esc_t(t=2.5,totaln=120)); X("88b", tt0$es, NA, "d assuming equal groups")
rp <- q(esc_rpb(r=.3,totaln=120,grp1n=20,grp2n=100)); rp0 <- q(esc_rpb(r=.3,totaln=120)); X(89, c(rp$es, rp0$es), NA, "esc_rpb d with sizes vs equal (should differ)")
X(90, q(esc_mean_se(5,1/sqrt(5),5,4,1/sqrt(5),5))$es, 1, "SD=SE*sqrt(n) -> d=1")
ms1 <- sapply(c(0,.9), function(r) q(esc_mean_sd(grp1m=5,grp1sd=2,grp1n=30,grp2m=4,grp2sd=2,grp2n=30,r=r))$es)
T(91, ms1, NA, "within-subject d at r=0 and .9 (esc_mean_sd r=)")
T("92", c(q(esc_mean_sd(grp1m=5,grp1sd=2,grp1n=30,grp2m=4,grp2sd=2,grp2n=30,r=0))$se, q(esc_mean_sd(grp1m=5,grp1sd=2,grp1n=30,grp2m=4,grp2sd=2,grp2n=30,r=.9))$se), NA, "SE of d at r=0 and r=.9; should differ if r used")
# 96 pooled SD from totalsd
T(96, q(esc_mean_sd(grp1m=5,grp1sd=NA,grp1n=20,grp2m=3,grp2sd=NA,grp2n=20,totalsd=2.5))$es, NA, "d from totalsd; see ref below")
# reference: total SS=(N-1)*totalsd^2 = SSw + n1n2/N*(m1-m2)^2 ; sdp=sqrt(SSw/(N-2))
N<-40; SSb <- 20*20/40*(2^2); SSw <- (N-1)*2.5^2 - SSb; X("96b", 2/sqrt(SSw/(N-2)), NA, "reference d with N-2")
T(99, q(esc_chisq(chisq=0,totaln=100))$se, NA, "chisq=0 SE")
T(100, q(esc_phi(phi=0,totaln=100))$se, NA, "phi=0 SE")
# g variance factor
g <- q(esc_mean_sd(grp1m=5,grp1sd=2,grp1n=9,grp2m=4,grp2sd=2,grp2n=8,es.type="g")); d <- q(esc_mean_sd(grp1m=5,grp1sd=2,grp1n=9,grp2m=4,grp2sd=2,grp2n=8,es.type="d"))
J <- 1-3/(4*15-1); X(101, c(g$se^2, d$se^2*J^2), NA, "var(g) vs J^2*var(d)  (n=17)")
# 104-106
ga <- q(esc_mean_gain(pre1mean=10,pre1sd=2,post1mean=12,post1sd=2,grp1n=40,pre2mean=10,pre2sd=2,post2mean=10.5,post2sd=2,grp2n=40))
gb <- tryCatch(q(esc_mean_gain(pre1sd=2,gain1mean=2,gain1sd=2,grp1n=40,grp1r=.5,pre2sd=2,gain2mean=.5,gain2sd=2,grp2n=40,grp2r=.5)), error=function(e) list(es=NA))
X(104, c(ga$es, gb$es), NA, "gain from pre/post means vs supplied change (treat improves 2 vs 0.5): same sign?")
T(105, q(esc_mean_gain(pre1mean=10,pre1sd=2,post1mean=12,post1sd=2,grp1n=40,pre2mean=10,pre2sd=2,post2mean=10,post2sd=2,grp2n=40))$se, NA, "no change in group 2: SE")
T(106, q(esc_2x2(grp1yes=0,grp1no=10,grp2yes=5,grp2no=5,es.type="or"))$se, NA, "zero cell SE")

## ---------------- metapower ----------------
Pk("metapower")
mp <- function(n, es) mpower(effect_size=es, study_size=n, k=10, i2=.5, es_type="or")$mean_power
T(116, c(mp(20000,.1), mp(80000,.1)), NA, "or power n=20000 and 80000 (does n=80000 give exactly 1?)")
# reference power for log OR variance: v = 4/n*... compute with exact: study_size n total, assume p=.5 -> var(logOR)=4*(1/(n/2*...)) use d-conversion
T(117, mpower(effect_size=.0451,study_size=500,k=10,i2=.5,es_type="r")$mean_power, NA, "r=0.0451")
T("117b", mpower(effect_size=.045,study_size=500,k=10,i2=.5,es_type="r")$mean_power, NA, "r=0.045 (rounding sensitivity)")
T(119, c(mpower(effect_size=.8,study_size=200,k=10,i2=.5,es_type="or",test_type="one-tailed")$mean_power, mpower(effect_size=1.25,study_size=200,k=10,i2=.5,es_type="or",test_type="one-tailed")$mean_power), NA, "one-tailed OR 0.8 vs 1.25")

## ---------------- effsize ----------------
Pk("effsize")
set.seed(5); x <- rnorm(15,.5); y <- rnorm(15,0)
cp <- cohen.d(x,y,paired=TRUE,noncentral=TRUE)
dd <- x-y; dz <- mean(dd)/sd(dd)
X(128, c(cp$estimate, cp$conf.int), c(dz, NA, NA), "paired noncentral: estimate; CI. d_z reference estimate")
cp2 <- cohen.d(x,y,paired=TRUE); X(129, qt(.975, 2*15-2) , qt(.975, 14), "paired df: package multiplier (2n-2) vs ref n-1; actual CI width below")
X("129b", diff(cp2$conf.int), 2*qt(.975,14)*sqrt(1/15+cp2$estimate^2/(2*15)), "paired CI width vs ref t(n-1)")
set.seed(6); a <- rnorm(20,3,1); b <- rnorm(20,0,5)
cg <- cohen.d(a,b,pooled=FALSE,noncentral=TRUE); X(130, c(cg$estimate,cg$conf.int), NA, "Glass delta noncentral estimate and CI (estimate inside CI?)")
cg2 <- cohen.d(a,b,pooled=FALSE); n1<-20;n2<-20; X(131, cg2$var, c(1/n1+1/n2+0), "Glass var from package; ref: Hedges: (n1+n2)/(n1 n2)+d^2/(2(n2-1)) with sd2 as standardiser")
dG <- (mean(a)-mean(b))/sd(b); X("131b", cg2$var, (n1+n2)/(n1*n2)+dG^2/(2*(n2-1)), "ref: Glass delta var using control SD")
X(135, cohen.d(x,NA,noncentral=TRUE)$conf.int, NA, "one-sample noncentral CI; ref via noncentral t below")
tstat <- mean(x)/(sd(x)/sqrt(15)); X("135b", c(uniroot(function(nc)pt(tstat,14,nc)-.975,c(-10,30))$root, uniroot(function(nc)pt(tstat,14,nc)-.025,c(-10,30))$root)/sqrt(15), NA, "ref limits (ncp/sqrt(n))")
c1 <- cohen.d(a,b,noncentral=TRUE,hedges.correction=TRUE); c0 <- cohen.d(a,b,noncentral=TRUE,hedges.correction=FALSE)
X(136, c(c1$estimate, c1$conf.int, c0$estimate, c0$conf.int), NA, "interval with/without Hedges correction (identical interval => claim holds)")

## ---------------- metaLik ----------------
Pk("metaLik")
y9<-c(5.1,5.2,4.9,5,5.3,4.8);v9<-rep(.01,6); m9<-metaLik(y9~1,sigma2=v9)
a1<-rma(y9,v9,method="ML")
X(143, attr(logLik(m9),"df"), 2, "df of logLik (mu, tau2) = 2; claim 'tau^2 counted twice' => 3")
X(146, c(as.numeric(logLik(m9)), as.numeric(logLik(a1))), NA, "logLik metaLik vs metafor ML")
d0 <- data.frame(y=c(.5,.52,.48,.5,.51,.49), v=rep(.05,6))
m0 <- metaLik(y~1,data=d0,sigma2=v); X(148, m0$tau2.mle, rma(d0$y,d0$v,method="ML")$tau2, "tau2 when truth is 0 (metafor ML)")

## ---------------- metatest ----------------
Pk("metatest")
set.seed(11); neg <- 0; diffc <- 0
for (i in 1:200) { k<-12; x1<-rnorm(k); v<-runif(k,.02,.1); y<-.2+.3*x1+rnorm(k,0,sqrt(v+.03))
  mt <- try(metatest(y~x1,v,npermut=5), silent=TRUE); if (inherits(mt,"try-error")) next
  mf <- try(rma(y,v,mods=~x1,method="ML"), silent=TRUE); if (inherits(mf,"try-error")) next
  if (abs(mt$variance[1]-mf$tau2) > 1e-3) diffc <- diffc+1 }
X(152, diffc, NA, "n of 200 datasets where metatest tau2 differs from metafor ML by >1e-3 (claim: ~10)")
set.seed(1);k<-20;x<-rnorm(k)/1e4;v<-runif(k,.02,.1);y<-.2+rnorm(k,0,sqrt(v+.05))
T(155, { m <- metatest(y~x,v,npermut=5); "no error" }, "no error", "moderator in tiny units; claim: stops with Multicolinearity")

## ---------------- metavcov / mvmeta ----------------
Pk("metavcov")
T(167, "see note", NA, "metafixed missing-df: needs API; tested below")
T(168, "see note", NA, "I2 floor 1%: tested below")

## ---------------- mada ----------------
Pk("mada")
T(180, AUC(function(x)1)$AUC, 1, "perfect test AUC (dup of C41)")
data(AuditC); ph <- phm(AuditC)
T(181, AUC(ph)$CI, NA, "AUC.phm CI (lower should be < upper)")
T("181b", unlist(AUC(ph)), NA, "AUC.phm object")
z <- data.frame(TP=c(10,0,7,12), FP=c(3,2,0,4), FN=c(2,1,3,0), TN=c(30,25,22,40))
T(182, madauni(z,type="DOR",method="MH")$descr, NA, "MH DOR with zero cells: see below")
T("182b", { m <- madauni(z,type="DOR",method="MH"); c(exp(m$coefficients[1])) }, NA, "pooled DOR (MH, package)")
# hand MH with 0.5 correction on cells with zero in a study vs without
mh <- function(d,cc){ if (cc) { zr <- apply(d==0,1,any); d[zr,] <- d[zr,]+.5 }; w <- d$FP*d$FN/rowSums(d); wn <- d$TP*d$TN/rowSums(d); sum(wn)/sum(w) }
X("182c", c(mh(z,TRUE), mh(z,FALSE)), NA, "hand MH: with 0.5 correction on zero-cell studies / uncorrected")
T(183, { m <- madauni(AuditC, type="DOR", method="MH"); m$QE }, NA, "MH Q (claim: 4177 on 13 df) - package Q")
T(184, { r <- madad(AuditC[1:3,], correction.control="sinlge"); r$DOR$DOR }, NA, "misspelt correction.control: DOR values")
T(185, binomCI(0,10,method="arcsine")$CI, NA, "arcsine 0/10 CI")
T(186, binomCI(0,10,method="logit")$CI, NA, "logit 0/10 CI")

## ---------------- weightr ----------------
Pk("weightr")
set.seed(1);y<-rnorm(30,.3,.3);v<-runif(30,.01,.08)
w <- weightfunct(y,v,steps=c(.05,1)); print_try <- capture.output(print(w))
T(192, { s <- grep("Likelihood Ratio Test", print_try, value=TRUE); paste(s, collapse=" / ") }, NA, "printed LR test line")
T("192b", { w$p_value }, NA, "p-value fields")
T(194, { weightfunct(y,v,steps=1); "no error" }, "no error", "steps=1 (claim: crashes)")

## ---------------- selectMeta ----------------
Pk("selectMeta")
T(201, {
  set.seed(3); yv <- rnorm(20,.3,.3); s2 <- runif(20,.01,.05)
  c(IyenGreenMLE(yv,s2,alpha=.05)$mle[1], IyenGreenMLE(yv,s2,alpha=.20)$mle[1])
}, NA, "Iyengar-Greenhouse MLE with alpha .05 vs .20")

## ---------------- EValue ----------------
Pk("EValue")
T(205, { r <- q(confounded_meta(method="parametric",q=log(1.1),tail="below",muB=.1,sigB=.05,yr=.3,vyr=.01,t2=.05,vt2=.001,muB.toward.null=FALSE)); r$SE }, NA, "tail='below' with yr>0: SE of proportion")
T(208, { q(confounded_meta(method="parametric",q=log(1.1),tail="above",muB=.1,sigB=.05,yr=0,vyr=.01,t2=.05,vt2=.001)); "no error" }, "no error", "yr=0 (claim: crashes)")

## ---------------- altmeta ----------------
Pk("altmeta")
set.seed(2); yy <- rnorm(9,.3,.05); vv <- runif(9,.05,.2)
T(213, { m <- metahet(yy,sqrt(vv)); c(m$I2, m$Ir2, m$Im2) }, NA, "I2/Ir2/Im2 on near-homogeneous data (negative => untruncated)")
set.seed(4); ev <- c(0,1,3,2,5,0,4); nn <- c(50,60,80,70,90,40,85)
T(214, { a<-maprop.twostep(ev,nn,link="double.arcsine"); b<-maprop.twostep(ev,nn,link="double.arcsine"); a$mu.est }, NA, "double arcsine with zero-event study")
T(215, maprop.twostep(ev,nn,link="arcsine")$mu.est, NA, "arcsine")
T(217, { m <- metahet(rep(.3,6), rep(.1,6)); c(m$I2, m$Ir2, m$Im2) }, NA, "identical effects: -Inf?")

## ---------------- compute.es ----------------
Pk("compute.es")
T(225, { r <- q(mes(m.1=1,m.2=0,sd.1=1,sd.2=1,n.1=2000,n.2=2000,verbose=FALSE)); c(r$var.d, r$var.g, r$var.r) }, NA, "variances at n=2000 per arm with default dig (claim: 0)")
T(227, c(q(des(d=1,n.1=4,n.2=4,verbose=FALSE,dig=5))$r, q(mes(m.1=1,m.2=0,sd.1=1,sd.2=1,n.1=4,n.2=4,verbose=FALSE,dig=5))$r), NA, "r from des vs mes for same study (claim 0.471 vs 0.447)")
rr <- q(mes(m.1=1,m.2=0,sd.1=1,sd.2=1,n.1=30,n.2=30,verbose=FALSE,dig=6)); T(229, c(rr$l.d, rr$u.d, rr$p.d), NA, "CI limits and p of d")
T("229b", { d<-rr$d; v<-rr$var.d; c(d-qnorm(.975)*sqrt(v), d+qnorm(.975)*sqrt(v), 2*pnorm(-abs(d)/sqrt(v)), 2*pt(-abs(d)/sqrt(v),58)) }, NA, "normal CI and normal / t p for same d")
T(230, q(propes(p1=1,p2=.3,n.ab=30,n.cd=30,verbose=FALSE,dig=4))$d, NA, "propes p1=1 (claim -Inf)")
T(231, { r <- q(mes(m.1=1,m.2=0,sd.1=1,sd.2=1,n.1=30,n.2=30,level=0.95,verbose=FALSE,dig=5)); c(r$l.d,r$u.d) }, NA, "level=0.95 CI (claim 0.496-0.504)")
T("231b", { r <- q(mes(m.1=1,m.2=0,sd.1=1,sd.2=1,n.1=30,n.2=30,level=95,verbose=FALSE,dig=5)); c(r$l.d,r$u.d) }, NA, "level=95 CI (documented usage)")
T(232, q(des(d=0,n.1=30,n.2=30,verbose=FALSE,dig=5))$NNT, NA, "NNT at d=0 (claim -1.8e16)")
T(233, { z <- atanh(.45); r <- q(res(r=.45,n=20,verbose=FALSE,dig=6)); c(r$p.r, 2*pnorm(-abs(z)*sqrt(17)), 2*pt(-abs(.45*sqrt(18)/sqrt(1-.45^2)),18)) }, NA, "res() p vs normal-z(n-3) and standard t test")

## ---------------- mvmeta / metavcov I2 floor ----------------
Pk("mvmeta")
set.seed(9); k<-8; yv <- matrix(rnorm(k*2,0,.01),k,2); S <- lapply(1:k,function(i) diag(2)*.5)
T(172, { m <- mvmeta(yv, S, method="reml"); s <- capture.output(print(summary(m))); grep("I\\^2|I2", s, value=TRUE) }, NA, "I^2 printed for homogeneous data (claim 1.0%)")

