# Independent base-R oracle at supplied FINAL parameters (never reoptimises).
# Conditional on N=a+b, A|z ~ Binomial(N, plogis(theta+log(t1/t2)+tau*z)).
# Thus L_i = choose(N,a) integral p(z)^a (1-p(z))^b phi(z) dz.
# Input/output arguments keep this reproducible without local absolute paths.
stopifnot(getRversion() == '4.6.0')
args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args)==2)
inputs <- jsonlite::read_json(args[1], simplifyVector=FALSE)
results <- lapply(inputs, function(item) {
  theta <- item$theta; tau <- sqrt(item$tau2)
  value <- sum(vapply(item$d, function(row) {
    v <- unlist(row); a <- v[1]; b <- v[3]; n <- a+b
    if(n==0) return(0)
    offset <- theta+log(v[2])-log(v[4])
    if(tau==0) return(dbinom(a,n,plogis(offset),log=TRUE))
    f <- function(z) {
      eta <- offset+tau*z
      exp(lchoose(n,a)+a*plogis(eta,log.p=TRUE)+
          b*plogis(eta,lower.tail=FALSE,log.p=TRUE)+dnorm(z,log=TRUE))
    }
    # Split the normal domain and logistic transition explicitly, so integrate
    # cannot overlook a sharp turn when tau is large. Include infinite tails.
    centre <- -offset/tau
    turns <- centre+c(-60,-10,0,10,60)/tau
    cuts <- sort(unique(c(-Inf,-12,0,12,Inf,turns[abs(turns)<12])))
    pieces <- vapply(seq_len(length(cuts)-1),function(j)
      integrate(f,cuts[j],cuts[j+1],rel.tol=1e-11,abs.tol=1e-14,
                subdivisions=2000L,stop.on.error=TRUE)$value, numeric(1))
    log(sum(pieces))
  },numeric(1)))
  list(name=item$name,theta=theta,tau2=item$tau2,logLik=value)
})
jsonlite::write_json(list(R=as.character(getRversion()),results=results),args[2],
                     auto_unbox=TRUE,digits=16,pretty=TRUE)
