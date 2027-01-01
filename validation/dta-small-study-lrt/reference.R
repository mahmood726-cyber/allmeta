# Independent base-R computation of the model in Sections 2 and B.
# Synthetic counts only. Run from repository root with Rscript reference.R.
# jsonlite is used only to serialize results; no authors' code or data used.
stopifnot(getRversion() >= '4.6.0', requireNamespace('jsonlite', quietly=TRUE))
options(digits=17)
args <- commandArgs(trailingOnly=TRUE)
out <- if (length(args)) args[1] else 'validation/dta-small-study-lrt/reference.json'

gh <- function(n) {
  J <- matrix(0,n,n)
  for(i in 1:(n-1)) J[i,i+1] <- J[i+1,i] <- sqrt(i)
  e <- eigen(J,symmetric=TRUE)
  expand.grid(i=seq_len(n),j=seq_len(n)) |>
    transform(u=e$values[i],v=e$values[j],w=e$vectors[1,i]^2*e$vectors[1,j]^2)
}
softplus <- function(x) pmax(0,x)+log1p(exp(-abs(x)))
make_data <- function(k, phase) {
  i <- seq_len(k)
  n1 <- 20 + (i*37 %% 181); n0 <- 35 + (i*53 %% 239)
  s <- 1/sqrt(4/(1/n1+1/n0)); z <- (s-mean(s))/sqrt(mean((s-mean(s))^2))
  a <- 1.2 + 0.30*z + 0.8*sin(i*2.31+phase)
  b <- -1.5 + 0.15*z + 0.35*sin(i*2.31+phase) + 0.65*cos(i*1.17+phase)
  tp <- round(n1*plogis(a)); fp <- round(n0*plogis(b))
  data.frame(tp=tp,fn=n1-tp,fp=fp,tn=n0-fp)
}
problem <- function(d,order=15) {
  n1 <- d$tp+d$fn; n0 <- d$fp+d$tn
  s <- 1/sqrt(4/(1/n1+1/n0)); sc <- sqrt(mean((s-mean(s))^2)); z <- (s-mean(s))/sc
  nodes <- gh(order)
  loglik <- function(p) {
    S <- diag(exp(p[c(5,6)])) %*% matrix(c(1,tanh(p[7]),tanh(p[7]),1),2) %*% diag(exp(p[c(5,6)]))
    P <- solve(S); logdet <- as.numeric(determinant(S,logarithm=TRUE)$modulus)
    contributions <- vapply(seq_len(nrow(d)), function(i) {
      mu <- c(p[1]+p[2]*z[i],p[3]+p[4]*z[i]); y <- c(d$tp[i],d$fp[i]); n <- c(n1[i],n0[i])
      kernel <- function(eta) sum(-y*softplus(-eta)-(n-y)*softplus(eta))-drop(crossprod(eta-mu,P%*%(eta-mu)))/2
      mode <- mu
      for(iter in 1:100) {
        prob <- plogis(mode); H <- P+diag(n*prob*(1-prob))
        step <- solve(H,y-n*prob-P%*%(mode-mu))
        if(max(abs(step))<1e-11) break
        f <- 1
        while(kernel(mode+f*step)<kernel(mode)-1e-12 && f>1e-10) f <- f/2
        mode <- drop(mode+f*step)
      }
      if(iter==100) stop('mode failed')
      L <- t(chol(solve(H)))
      eta <- sweep(as.matrix(nodes[c('u','v')])%*%t(L),2,mode,'+')
      delta <- sweep(eta,2,mu,'-')
      q <- -y[1]*softplus(-eta[,1])-(n[1]-y[1])*softplus(eta[,1])-
        y[2]*softplus(-eta[,2])-(n[2]-y[2])*softplus(eta[,2])-
        rowSums((delta%*%P)*delta)/2+(nodes$u^2+nodes$v^2)/2+log(nodes$w)
      max(q)+log(sum(exp(q-max(q))))+sum(log(diag(L)))-logdet/2+sum(lchoose(n,y))
    },numeric(1))
    sum(contributions)
  }
  list(loglik=loglik,sc=sc,s=s,z=z)
}
fit_case <- function(d,id) {
  pb <- problem(d); k <- nrow(d)
  a <- lm(log((tp+.5)/(fn+.5))~pb$z,data=d)
  b <- lm(log((fp+.5)/(tn+.5))~pb$z,data=d)
  start <- c(coef(a),coef(b),log(sd(resid(a))),log(sd(resid(b))),0)
  lower <- c(rep(-Inf,4),-4,-4,-4); upper <- c(rep(Inf,4),3,3,4)
  f <- function(p) -pb$loglik(p)
  candidates <- lapply(c(0,.7,-.7), function(r) {
    start[7] <- r
    nlminb(start,f,lower=lower,upper=upper,control=list(iter.max=500,eval.max=4000,rel.tol=1e-13,x.tol=1e-12))
  })
  full <- candidates[[which.min(vapply(candidates,function(x)x$objective,numeric(1)))]]
  # High-accuracy Richardson gradient and Newton polishing, independent of JS BFGS.
  grad <- function(fun,p) vapply(seq_along(p),function(i) {
    h <- 1e-4*max(1,abs(p[i])); at <- function(v) {q<-p;q[i]<-q[i]+v;fun(q)}
    (8*(at(h/2)-at(-h/2))-(at(h)-at(-h)))/(6*h)
  },numeric(1))
  polish <- function(fun,p) {
    for(j in 1:5) {
      g <- grad(fun,p); H <- optimHess(p,fun,gr=function(x)grad(fun,x))
      step <- solve(H,g)
      if(max(abs(step))<1e-10) break
      if(fun(p-step)>fun(p)+1e-10) break
      p <- p-step
    }
    p
  }
  full$par <- polish(f,full$par); full$objective <- f(full$par)
  constrain <- function(kind) {
    p <- full$par; r <- exp((p[5]-p[6])/2)
    trend <- if(kind=='accuracy') (p[2]/r+p[4]*r)/2 else p[2]/r-p[4]*r
    expand <- function(q) {
      r <- exp((q[4]-q[5])/2)
      slopes <- if(kind=='accuracy') c(r*q[3],q[3]/r) else c(r*q[3]/2,-q[3]/(2*r))
      c(q[1],slopes[1],q[2],slopes[2],q[4:6])
    }
    ff <- function(q) f(expand(q))
    fits <- lapply(c(trend,0),function(t) nlminb(c(p[1],p[3],t,p[5:7]),ff,
      lower=c(rep(-Inf,3),-4,-4,-4),upper=c(rep(Inf,3),3,3,4),
      control=list(iter.max=500,eval.max=4000,rel.tol=1e-13,x.tol=1e-12)))
    best <- fits[[which.min(vapply(fits,function(x)x$objective,numeric(1)))]]
    best$par <- polish(ff,best$par)
    D <- 2*(ff(best$par)-full$objective)
    list(logLik=-ff(best$par),statistic=D,p=2*pt(-sqrt(D),k-2))
  }
  acc <- constrain('accuracy'); thr <- constrain('threshold')
  raw <- full$par; raw[c(2,4)] <- raw[c(2,4)]/pb$sc
  X <- model.matrix(~pb$s); w <- 4/(1/(d$tp+d$fn)+1/(d$fp+d$tn))
  dk <- lm(log((d$tp+.5)/(d$fn+.5))-log((d$fp+.5)/(d$tn+.5))~pb$s,weights=w)
  fixed <- c(1,.2,-1.5,.1,log(.7),log(.6),atanh(.3))
  # fixed uses raw (unstandardized) slopes.
  fixedStd <- fixed; fixedStd[c(2,4)] <- fixed[c(2,4)]*pb$sc
  list(id=id,data=d,parameters=unname(raw),logLik=-full$objective,accuracy=acc,threshold=thr,
    deeks=unname(coef(summary(dk))[2,c(1,2,4)]),fixedParameters=fixed,
    fixedLogLik9=problem(d,9)$loglik(fixedStd),fixedLogLik15=pb$loglik(fixedStd),
    optimizer=full$convergence,gradient=max(abs(grad(f,full$par))))
}
cases <- list()
for(i in 1:2) {
  cat('Computing synthetic case',i,'\n'); flush.console()
  cases[[i]] <- fit_case(make_data(c(20,32)[i],c(.2,.8)[i]),paste0('synthetic-',i))
}
tails <- expand.grid(k=c(3,10,23,42),D=c(0,.1,1,4,10,100))
tails$p <- 2*pt(-sqrt(tails$D),tails$k-2)
result <- list(R=R.version.string,source='Independent base R; synthetic counts only',cases=cases,tails=tails)
writeLines(jsonlite::toJSON(result,auto_unbox=TRUE,digits=16,pretty=TRUE),out,useBytes=TRUE)
cat('Wrote',out,'\n')
