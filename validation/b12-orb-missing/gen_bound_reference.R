# H020 constructed fixture, independent base-R score equation (not the JS optimiser).
# Run from the repo root; optional argument is the reference JSON destination.
stopifnot(getRversion() == '4.6.0')
k <- 2; y <- 2; s <- 1; m <- 1000; a <- qnorm(.95); h <- y-a
ll <- function(mu,v) -k/2*log(2*pi*v)-k*(y-mu)^2/(2*v) +
  m*pnorm((a-mu)/sqrt(v),log.p=TRUE)
# At an interior stationary point, v = (y-mu)*(y-a).
score <- function(d) {
  v <- d*h; z <- (d-h)/sqrt(v)
  k*d/sqrt(v)-m*exp(dnorm(z,log=TRUE)-pnorm(z,log.p=TRUE))
}
d <- uniroot(score,c(1/h,100),tol=1e-12)$root
mu <- y-d; v <- d*h
boundary <- optimize(function(mu) ll(mu,1),c(-30,3),maximum=TRUE,tol=1e-12)
prof <- function(mu) {
  upper <- 2
  repeat {
    opt <- optimize(function(lv) ll(mu,exp(lv)),c(0,upper),maximum=TRUE,tol=1e-12)
    if (opt$maximum < upper-1e-5) break
    upper <- upper*2
    stopifnot(upper < 512)
  }
  max(ll(mu,1),opt$objective)
}
mx <- ll(mu,v); drop <- qchisq(.95,1)/2
stopifnot(mx > boundary$objective, abs(prof(mu)-mx) < 1e-10)
lo <- uniroot(function(x) prof(x)-mx+drop,c(-50,mu),tol=1e-10)$root
hi <- uniroot(function(x) prof(x)-mx+drop,c(mu,10),tol=1e-10)$root
values <- c(mu=mu,tau=sqrt(v-1),lo=lo,hi=hi,logLik=mx)
args <- commandArgs(TRUE)
dest <- if(length(args)) args[1] else 'validation/b12-orb-missing/bound-reference.json'
text <- paste0('{\n  "source": "R 4.6.0; independent normal score and adaptive variance profile",\n',
  '  "input": {"y": [2,2], "s": [1,1], "missingCount": 1000, "missingSE": 1, "selection": "strict"},\n',
  '  "expected": {',paste(sprintf('"%s": %.17g',names(values),values),collapse=', '),'}\n}\n')
writeLines(text,dest,useBytes=TRUE)
print(values,digits=17)
