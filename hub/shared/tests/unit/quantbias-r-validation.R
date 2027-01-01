# Generates quantbias-r-validation.json from episensr (probsens, probsens_sel, probsens_conf).
# episensr / R versions are recorded in the JSON. Run: Rscript quantbias-r-validation.R
suppressPackageStartupMessages({library(episensr); library(jsonlite)})
tabm <- function(a,b,c,d) matrix(c(a,b,c,d),2,2,byrow=TRUE,dimnames=list(c("Cases","Controls"),c("Exposed","Unexposed")))
# a = exposed cases, b = unexposed cases, c = exposed non-cases, d = unexposed non-cases  (episensr: tab[1,1], tab[1,2], tab[2,1], tab[2,2])
quiet <- function(expr) suppressMessages(suppressWarnings(expr))
q3 <- function(x) c(median(x), quantile(x,.025,names=FALSE), quantile(x,.975,names=FALSE))
out <- list(meta=list(R=R.version.string, episensr=as.character(packageVersion("episensr"))), cases=list())

# distribution quantile checks against the R packages used by episensr
us <- c(0.001,0.025,0.1,0.3,0.5,0.7,0.9,0.975,0.999)
out$qdist <- list(
  triangular=list(parms=c(.7,.9,.8), q=triangle::qtriangle(us, .7,.9,.8)),
  triangular2=list(parms=c(.1,.5,.15), q=triangle::qtriangle(us, .1,.5,.15)),
  trapezoidal=list(parms=c(.75,.85,.95,1), q=trapezoid::qtrapezoid(us, .75,.85,.95,1)),
  trapezoidal2=list(parms=c(.03,.04,.05,.06), q=trapezoid::qtrapezoid(us, .03,.04,.05,.06)),
  normal=list(parms=c(.5,1,.8,.1), q=truncnorm::qtruncnorm(us, .5,1,.8,.1)),
  beta=list(parms=c(40,5), q=qbeta(us,40,5)),
  uniform=list(parms=c(.8,.95), q=qunif(us,.8,.95)),
  lognormal=list(parms=c(log(.65),.1), q=qlnorm(us, log(.65), .1)), us=us)
out$qdist$trapezoidal$us <- NULL

run_ex <- function(name, kind, tab, fn, ..., reps_big=20000, nrep=15, keep=80) {
  set.seed(match(name, c("E1","E2","E3","S1","S2","S3","C1","C2","C3"))*1000+7)
  r <- quiet(fn(tab, reps=3000, ...))
  sd1 <- r$sim_df
  # repeated independent runs for Monte-Carlo error of the summary statistics
  stats <- t(sapply(seq_len(nrep), function(i) { rr <- quiet(fn(tab, reps=reps_big, ...)); as.vector(t(rr$adj_measures)) }))
  list(name=name, kind=kind, tab=list(a=tab[1,1], b=tab[1,2], c=tab[2,1], d=tab[2,2]),
       draws=head(sd1, keep), nvalid=nrow(sd1), summary_rows=rownames(r$adj_measures),
       mc_mean=colMeans(stats), mc_sd=apply(stats,2,sd), reps_big=reps_big, nrep=nrep, obs=r$obs_measures)
}
# exposure misclassification (non-differential and differential), trapezoid/uniform/beta
E1 <- run_ex("E1","exposure", tabm(118,639,28,943), probsens, type="exposure",
  seca=list("trapezoidal", c(.75,.85,.95,1)), spca=list("trapezoidal", c(.97,.98,.995,1)))
E2 <- run_ex("E2","exposure", tabm(215,1449,668,4296), probsens, type="exposure",
  seca=list("uniform", c(.8,.95)), spca=list("uniform", c(.97,1)))
E3 <- run_ex("E3","exposure", tabm(90,160,210,740), probsens, type="exposure",
  seca=list("beta", c(60,8)), spca=list("beta", c(190,3)))
# selection bias
S1 <- run_ex("S1","selection", tabm(136,107,297,165), probsens_sel,
  case_exp=list("triangular", c(.8,1,.9)), case_nexp=list("triangular", c(.8,1,.9)), ncase_exp=list("triangular", c(.7,.9,.8)), ncase_nexp=list("triangular", c(.7,.9,.8)))
S2 <- run_ex("S2","selection", tabm(45,30,155,170), probsens_sel,
  case_exp=list("uniform", c(.75,.95)), case_nexp=list("uniform", c(.75,.95)), ncase_exp=list("trapezoidal", c(.5,.6,.8,.9)), ncase_nexp=list("trapezoidal", c(.5,.6,.8,.9)))
S3 <- run_ex("S3","selection", tabm(300,200,400,500), probsens_sel,
  case_exp=list("beta", c(40,10)), case_nexp=list("beta", c(30,10)), ncase_exp=list("beta", c(20,10)), ncase_nexp=list("beta", c(25,10)))
# unmeasured confounding
C1 <- run_ex("C1","confounding", tabm(105,85,527,93), probsens_conf, prev_exp=list("triangular", c(.7,.9,.8)), prev_nexp=list("trapezoidal", c(.03,.04,.05,.06)), risk=list("triangular", c(.6,.7,.63)))
C2 <- run_ex("C2","confounding", tabm(250,150,750,850), probsens_conf, prev_exp=list("uniform", c(.3,.5)), prev_nexp=list("uniform", c(.1,.3)), risk=list("triangular", c(1.5,3,2)))
C3 <- run_ex("C3","confounding", tabm(60,40,340,360), probsens_conf, prev_exp=list("beta", c(30,70)), prev_nexp=list("beta", c(10,90)), risk=list("log-normal", c(log(2),.2)))
out$cases <- list(E1,E2,E3,S1,S2,S3,C1,C2,C3)
# mantelhaen.test reference on episensr's reallocated confounder strata
mh <- lapply(1:8, function(i) { d <- C1$draws[i,]
  s1 <- c(d$A1,d$B1,d$C1,d$D1)  # A1 exposed cases, B1 unexposed cases, C1 exposed noncases, D1 unexposed noncases (confounder present)
  t <- C1$tab; s0 <- c(t$a-d$A1, t$b-d$B1, t$c-d$C1, t$d-d$D1)
  arr <- array(c(s1[1],s1[3],s1[2],s1[4], s0[1],s0[3],s0[2],s0[4]), dim=c(2,2,2))  # rows exposed(1)/unexposed(2) x cases/noncases
  list(i=i, strata1=s1, strata0=s0, orMH=unname(mantelhaen.test(arr, correct=FALSE)$estimate)) })
out$mh <- mh
write(toJSON(out, digits=NA, auto_unbox=TRUE, na="string"), "quantbias-r-validation.json")
cat("ok; valid draws:", sapply(out$cases, function(x) x$nvalid), "\n")
