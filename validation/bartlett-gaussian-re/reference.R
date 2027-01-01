# Independent base-R recomputation; synthetic inputs only, no packages/network.
# Usage: Rscript validation/bartlett-gaussian-re/reference.R [output.csv]
# Resolves fixtures relative to this script, not the invoking working directory.
args <- commandArgs(trailingOnly=FALSE)
script <- sub('^--file=', '', args[grepl('^--file=', args)][1])
folder <- dirname(normalizePath(script))
out <- commandArgs(trailingOnly=TRUE)
if (!length(out)) out <- file.path(folder, 'r-reference.csv')
cases <- read.csv(file.path(folder, 'synthetic-cases.csv'), stringsAsFactors=FALSE)
options(digits=17)

# Independently locate every sampled maximum of log-likelihood on a dense
# log1p(tau2/min(v)) grid, optimize each cell, compare to zero, then polish
# with the analytic score. Unlike JS this does not use interval score bounds.
fit <- function(y,v,mu=NULL) {
  at <- function(t) {
    w <- 1/(v+t)
    m <- if (is.null(mu)) sum(w*y)/sum(w) else mu
    c(mu=m, tau2=t, ll=sum(dnorm(y,m,sqrt(v+t),log=TRUE)),
      score=sum(w^2*(y-m)^2-w)/2)
  }
  upper <- if (is.null(mu)) diff(range(y))^2 else max((y-mu)^2)
  if (upper == 0) return(at(0))
  scale <- min(v)
  grid <- seq(0,log1p(upper/scale),length.out=2049)
  ts <- scale*expm1(grid)
  values <- vapply(ts,function(t) at(t)['ll'],numeric(1))
  candidates <- c(0,upper)
  for (i in which(values[2:2048] >= values[1:2047] & values[2:2048] >= values[3:2049])+1) {
    opt <- optimize(function(z) -at(scale*expm1(z))['ll'],grid[c(i-1,i+1)],tol=1e-12)
    candidates <- c(candidates,scale*expm1(opt$minimum))
  }
  result <- at(candidates[which.max(vapply(candidates,function(t) at(t)['ll'],numeric(1)))])
  t <- unname(result['tau2'])
  if (t>0) {
    step <- max(t*1e-5,scale*1e-9)
    ab <- c(max(0,t-step),min(upper,t+step))
    if (at(ab[1])['score']>0 && at(ab[2])['score']<0) {
      root <- uniroot(function(t) at(t)['score'],ab,tol=1e-13)$root
      if (at(root)['ll']>=result['ll']-1e-10) result <- at(root)
    }
  }
  result
}
calculate <- function(y,v,mu,full) {
  restricted <- fit(y,v,mu)
  w <- 1/(v+unname(restricted['tau2']))
  cN <- 1+2*sum(w^3)/(sum(w)*sum(w^2))
  cc <- cN-sum(w^2)/(2*sum(w)^2)
  W <- max(0,2*unname(full['ll']-restricted['ll']))
  c(tau2R=unname(restricted['tau2']),W=W,c=cc,nomaC=cN,
    plainP=pchisq(W,1,lower.tail=FALSE),
    bartlettP=pchisq(W/cc,1,lower.tail=FALSE),nomaP=pchisq(W/cN,1,lower.tail=FALSE))
}
rows <- lapply(seq_len(nrow(cases)),function(i) {
  y <- as.numeric(strsplit(cases$y[i],';',fixed=TRUE)[[1]])
  v <- as.numeric(strsplit(cases$v[i],';',fixed=TRUE)[[1]])
  f <- fit(y,v)
  r <- calculate(y,v,cases$mu0[i],f)
  # CI inversion is checked on three regular cases; the multimodal example
  # independently checks global likelihood selection, not connectedness.
  ci <- c(plainLo=NA,plainHi=NA,bartlettLo=NA,bartlettHi=NA,nomaLo=NA,nomaHi=NA)
  if (i %in% c(1,2,6)) {
    for (method in c('plain','bartlett','noma')) {
      fun <- function(mu) calculate(y,v,mu,f)[paste0(method,'P')]-0.05
      for (dir in c(-1,1)) {
        step <- sqrt(max(v)+f['tau2']); m <- unname(f['mu'])
        while (fun(m+dir*step)>0) step <- step*2
        root <- uniroot(fun,sort(c(m,m+dir*step)),tol=1e-10)$root
        ci[paste0(method,if (dir<0) 'Lo' else 'Hi')] <- root
      }
    }
  }
  data.frame(id=cases$id[i],R=as.character(getRversion()),
    mu=unname(f['mu']),tau2=unname(f['tau2']),as.list(r),as.list(ci),check.names=FALSE)
})
write.csv(do.call(rbind,rows),out[1],row.names=FALSE,na='')
cat('Independent base-R reference:',nrow(cases),'synthetic cases; R',as.character(getRversion()),'\n')
