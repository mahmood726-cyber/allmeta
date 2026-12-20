# deterministic data sets for the metaplus reference
mk <- function(name) {
  set.seed(match(name, c("out1","homog","het","out2","big","mod1","small6","bcg","normand","molloy","mod2")) * 101)
  switch(name,
    out1 = list(yi=c(0.1,0.3,0.5,-0.2,0.45,1.9,0.25,0.35), sei=c(.2,.15,.25,.3,.2,.2,.18,.22)),
    homog = { s <- round(runif(9,.1,.3),3); list(yi=round(0.4+rnorm(9,0,1)*s,3), sei=s) },
    het = { s <- round(runif(10,.05,.35),3); list(yi=round(0.2+rnorm(10,0,.4)+rnorm(10)*s,3), sei=s) },
    out2 = { s <- round(runif(11,.08,.3),3); y <- 0.3+rnorm(11,0,.1)+rnorm(11)*s; y[c(3,9)] <- y[c(3,9)] + c(1.6,-1.4); list(yi=round(y,3), sei=s) },
    big = { s <- round(runif(14,.05,.4),3); y <- 0.1+rnorm(14,0,.15)+rnorm(14)*s; y[5] <- y[5]+3; list(yi=round(y,3), sei=s) },
    mod1 = { s <- round(runif(10,.1,.3),3); x <- round(seq(-1,1,length.out=10),3); y <- 0.3+0.5*x+rnorm(10,0,.1)+rnorm(10)*s; y[7] <- y[7]+1.2; list(yi=round(y,3), sei=s, mods=cbind(x=x)) },
    small6 = list(yi=c(0.8,0.2,0.35,0.1,0.55,-0.1), sei=c(.3,.2,.25,.15,.35,.2)),
    bcg = { d <- metafor::escalc("RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=metadat::dat.bcg); list(yi=round(d$yi,5), sei=round(sqrt(d$vi),5)) },
    normand = { d <- metadat::dat.normand1999; e <- metafor::escalc("MD",m1i=m1i,sd1i=sd1i,n1i=n1i,m2i=m2i,sd2i=sd2i,n2i=n2i,data=d); list(yi=round(e$yi,5), sei=round(sqrt(e$vi),5)) },
    molloy = { d <- metadat::dat.molloy2014; e <- metafor::escalc("ZCOR",ri=ri,ni=ni,data=d); list(yi=round(e$yi,5), sei=round(sqrt(e$vi),5)) },
    mod2 = { d <- metafor::escalc("RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=metadat::dat.bcg); list(yi=round(d$yi,5), sei=round(sqrt(d$vi),5), mods=cbind(ablat=metadat::dat.bcg$ablat)) }
  )
}
jnum <- function(x) ifelse(is.na(x), "null", ifelse(is.finite(x), formatC(x, digits=17, format="g"), "null"))
jarr <- function(x) paste0("[", paste(jnum(as.numeric(x)), collapse=","), "]")
