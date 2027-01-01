library(jsonlite)
y <- c(0,10,-3); v <- c(1e-20,1,2); w <- 1/v
mu <- sum(w*y)/sum(w); Q <- sum(w*(y-mu)^2)
C <- 2*sum(combn(w,2,FUN=function(z)z[1]*(z[2]/sum(w))))
tau2 <- (Q-2)/C; wr <- 1/(v+tau2)
write_json(list(R=R.version.string,y=y,se=sqrt(v),Q=Q,C=C,tau2=tau2,mu=sum(wr*y)/sum(wr),se_mu=sqrt(1/sum(wr))),
 'hub/shared/tests/unit/nma-dominant-dl.json',digits=16,pretty=TRUE,auto_unbox=TRUE)
