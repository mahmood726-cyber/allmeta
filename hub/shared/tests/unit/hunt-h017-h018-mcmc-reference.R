# Independent reference: base R sample variances and stats::acf, not the page verifier.
# Run from any directory: Rscript hunt-h017-h018-mcmc-reference.R
library(jsonlite)
stopifnot(getRversion() == '4.6.0')
script <- sub('^--file=', '', grep('^--file=', commandArgs(), value=TRUE)[1])
rh <- lapply(c(5L, 1001L, 1000L), function(n) {
  h <- n %/% 2L
  halves <- cbind(seq_len(h), seq.int(n-h+1L, n),
                  seq_len(h)+100, seq.int(n-h+1L, n)+100)
  W <- mean(apply(halves, 2, var))
  B <- h * var(colMeans(halves))
  list(n=n, offset=100, rhat=sqrt(((h-1)/h*W+B/h)/W))
})
inputs <- list(trend10000=seq_len(10000), trend1000=seq_len(1000),
               sine=sin(seq_len(1000)/10), blocks=rep(c(-1,1,-1,1),each=250),
               mixed=sin(seq_len(1000)/3)+2*sin(seq_len(1000)/100),
               odd=seq_len(1001), short=c(0,1,2,3,4,5),
               alternating=rep(c(-1,1),500))
es <- lapply(names(inputs), function(id) {
  x <- inputs[[id]]; n <- length(x)
  rho <- as.numeric(stats::acf(x, lag.max=n-1, plot=FALSE)$acf)
  start <- seq.int(1L,n-1L,by=2L)
  pairs <- rho[start] + rho[start+1L] # (rho0+rho1), (rho2+rho3), ...
  end <- which(pairs<=0)[1]
  pos <- if (is.na(end)) pairs else head(pairs,end-1L)
  mono <- cummin(pos)
  tau <- -1+2*sum(mono)
  list(id=id, n=n, ess=if(tau>1e-12) n/tau else NA_real_, tau=tau,
       positivePairs=length(pos), monotoneClamps=sum(mono<pos-1e-12))
})
write_json(list(reference=paste('R',getRversion(),'base variance / stats::acf; biased ACF, full Geyer positive monotone pairs'),
                rhat=rh, ess=es), sub('[.]R$','.json',script),
           auto_unbox=TRUE, pretty=TRUE, digits=16, na='null')
