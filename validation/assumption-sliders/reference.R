# Run from repository root: Rscript validation/assumption-sliders/reference.R
# Fully offline. Independent metafor fits; brute-force grids, never production JS.
suppressPackageStartupMessages(library(metafor))
suppressPackageStartupMessages(library(jsonlite))
dir <- 'validation/assumption-sliders'
input <- fromJSON(file.path(dir,'fixtures.json'))
dat <- read.csv(text=input$effects)
bin <- read.csv(text=input$binary)
q <- input$threshold
methods <- c('REML','DL','PM','ML','HE','HS','SJ')
pack <- function(f) c(mu=as.numeric(f$b),lo=f$ci.lb,hi=f$ci.ub)
pool <- function(y=dat$yi,v=dat$sei^2,method='REML',test='z',...) {
 pack(rma(yi=y,vi=v,method=method,test=test,control=list(threshold=1e-12,tol=1e-12,maxiter=10000),...))
}
omissions <- lapply(seq_len(nrow(dat)),function(i)pool(dat$yi[-i],dat$sei[-i]^2))
influential <- which.max(vapply(omissions,function(f)abs(f['mu']-pool()['mu']),0.0))
binary_fit <- function(cc){
 es <- escalc(measure='OR',ai=bin$events1,bi=bin$n1-bin$events1,ci=bin$events0,di=bin$n0-bin$events0,add=cc,to='only0',drop00=FALSE)
 pool(es$yi,es$vi)
}
discount <- c(.5,.25,0,0)
affirm <- dat$yi>0 & 2*pnorm(-abs(dat$yi/dat$sei))<.05
pm <- rma(yi=dat$yi,vi=dat$sei^2,method='PM',control=list(tol=1e-12))$tau2
fits <- list(
 method=function(x)pool(method=methods[x+1]),
 hk=function(x)pool(y=dat$yi+input$hkEffectOffset,test=c('z','knha','adhoc')[x+1]),
 leave=function(x)if(x==0)pool() else omissions[[x]],
 influence=function(x)if(x==0)pool() else omissions[[influential]],
 correction=binary_fit,
 rob=function(x)pool(method='PM',tau2=pm,weights=(1-x*discount)/(dat$sei^2+pm)),
 selection=function(x)pool(method='FE',weights=ifelse(affirm,1,x)/dat$sei^2)
)
ranges <- list(method=0:6,hk=0:2,leave=0:4,influence=0:1,correction=seq(.001,1,length.out=1025),rob=seq(0,1.9,length.out=1025),selection=seq(1,50,length.out=1025))
get_targets <- function(f)c(estimate=f[1],lower=f[2],upper=f[3],clinical=f[1]-q)
get_states <- function(f)c(sign(f[1]),f[2]<=0&&f[3]>=0,sign(f[1]-q))
result <- list()
for(id in names(fits)){
 q <- if(is.null(input$thresholds[[id]]))input$threshold else input$thresholds[[id]]
 fun <- fits[[id]]; xs <- ranges[[id]]
 vals <- t(vapply(xs,fun,c(mu=0,lo=0,hi=0)))
 points <- list(); discrete <- length(xs)<10
 add <- function(kind,value,bracket=NULL){
  if(length(points)&&any(vapply(points,function(p)p$kind==kind&&abs(p$value-value)<1e-9,FALSE)))return()
  points[[length(points)+1]] <<- list(kind=kind,value=value,bracket=bracket)
 }
 for(i in 2:length(xs)){
  prev <- if(discrete)1 else i-1   # every choice is compared with the reference choice, which comes first
  a <- vals[prev,]; b <- vals[i,]
  if(discrete){
   sa <- get_states(a); sb <- get_states(b)
   for(j in 1:3)if(sa[j]!=sb[j])add(c('estimate','interval','clinical')[j],xs[i])
  } else {
   aa <- get_targets(a); bb <- get_targets(b)
   for(j in 1:4){
    if((aa[j]==0&&bb[j]==0)||aa[j]*bb[j]>0)next
    kind <- c('estimate','interval','interval','clinical')[j]
    if(aa[j]==0||bb[j]==0){add(kind,if(aa[j]==0)xs[i-1] else xs[i]);next}
    lo <- xs[i-1]; hi <- xs[i]
    for(pass in 1:5){
     local_x <- seq(lo,hi,length.out=101)
     # Enumeration of the entire refinement grid, no root solver.
     local_y <- vapply(local_x,function(x)get_targets(fun(x))[j],0.0)
     idx <- which(head(local_y,-1)*tail(local_y,-1)<=0)[1]
     stopifnot(!is.na(idx));lo <- local_x[idx];hi <- local_x[idx+1]
    }
    add(kind,(lo+hi)/2,c(lo,hi))
   }
  }
 }
 result[[id]] <- list(threshold=q,points=points,samples=data.frame(x=xs,mu=vals[,1],lo=vals[,2],hi=vals[,3]))
 cat(id,':',length(xs),'grid fits;',length(points),'transitions\n')
}
write_json(list(source=paste(R.version.string,'metafor',packageVersion('metafor')),fixture='fixtures.json',grid='1025 global points plus five 101-point brute-force refinement grids per bracket',results=result),file.path(dir,'r-grid.json'),pretty=TRUE,auto_unbox=TRUE,digits=16)
