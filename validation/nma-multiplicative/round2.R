# Sourced by oracle.R: independent round-2 oracle, invented inputs only.
# Whitened, column-scaled QR (not the JS normal-equation inverse).
qr_gls <- function(a, S) {
  L <- t(chol(S)); B <- forwardsolve(L,a$X); z <- forwardsolve(L,a$y)
  scales <- sqrt(colSums(B^2)); B <- sweep(B,2,scales,'/')
  q <- qr(B, tol=1e-14); stopifnot(q$rank == ncol(B))
  d <- qr.coef(q,z)/scales
  C <- chol2inv(qr.R(q)); C <- C[order(q$pivot),order(q$pivot),drop=FALSE]
  C <- C / outer(scales,scales)
  e <- qr.resid(q,z)
  U <- qr.Q(q,complete=TRUE)[,seq.int(ncol(B)+1,nrow(B)),drop=FALSE]
  H <- backsolve(t(L),U)
  list(d=drop(d),cov=C,Q=sum(e^2),den=sum(H*(a$R%*%H)))
}
round2_run <- function(studies,name, reml=FALSE) {
  rows <- make_rows(studies); tr <- sort(unique(c(rows$t1,rows$t2)))
  a <- assemble(studies,tr,tr[1]); ce <- qr_gls(a,a$V)
  df <- a$m-a$p; phi <- max(1,ce$Q/df); tau <- max(0,(ce$Q-df)/ce$den)
  # Direct Gaussian density: determinant and solve, separately from QR fitting.
  density <- function(d,S) {
    e <- a$y-drop(a$X%*%d)
    -.5*(a$m*log(2*pi)+as.numeric(determinant(S,logarithm=TRUE)$modulus)+
      sum(e*solve(S,e,tol=0)))
  }
  re <- qr_gls(a,a$V+tau*a$R)
  ll <- c(ce=density(ce$d,a$V),me=density(ce$d,phi*a$V),re=density(re$d,a$V+tau*a$R))
  ac <- -2*ll+2*c(a$p,a$p+1,a$p+1)
  out <- list(name=name,rows=lapply(seq_len(nrow(rows)),function(i) as.list(rows[i,])),
    treatments=tr,nStudies=length(studies),nContrasts=a$m,df=df,Q=ce$Q,phi=phi,
    tau2=tau,ce=summary_fit(ce,tr,tr[1]),me=summary_fit(ce,tr,tr[1],phi),
    re=summary_fit(re,tr,tr[1]),logL=as.list(ll),aic=c(as.list(ac),list(delta=unname(ac['me']-ac['re']))))
  if (reml) {
    objective <- function(tau) {
      S <- a$V+tau*a$R; f <- qr_gls(a,S)
      -2*density(f$d,S)+as.numeric(determinant(t(a$X)%*%solve(S,a$X),logarithm=TRUE)$modulus)
    }
    opt <- optimize(objective,c(0,max(100*tau,100*diag(a$V))),tol=1e-12)$minimum
    if (objective(0)<=objective(opt)) opt <- 0
    out$reml <- list(tau2=opt,aic=2*(a$p+1)-2*density(qr_gls(a,a$V+opt*a$R)$d,a$V+opt*a$R))
  }
  out
}
set.seed(20270101)
random_studies <- function(n,k,multi=0,noise=1,proportional=FALSE) {
  labels <- sprintf('T%02d',seq_len(n)); truth <- rnorm(n)
  pairs <- c(lapply(2:n,function(i)c(1,i)),replicate(k-(n-1)-multi,sample(n,2),simplify=FALSE),
    replicate(multi,sample(n,3),simplify=FALSE))
  lapply(seq_along(pairs),function(i) {
    ix <- pairs[[i]]; v <- exp(runif(length(ix),-4,0))
    study(sprintf('s%03d',i),labels[ix],truth[ix]+rnorm(length(ix),sd=noise*if(proportional)sqrt(v) else 1),v)
  })
}
repeat_pair <- lapply(seq_len(12),function(i)two(paste0('p',i),'A','B',sin(i)*2,.1+i/20))
multi <- list(study('m3',c('C','A','B'),c(.2,-.5,.8),c(.02,.03,.04)),
  study('m4',c('D','B','A','E'),c(.9,.2,-.1,.5),c(.04,.08,.02,.05)),
  study('m5',c('E','C','A','D','B'),c(.3,.8,-.2,.7,.1),c(.07,.02,.04,.03,.09)),
  two('p1','A','B',1,.2),two('p2','C','D',-.5,.4))
round2_fixtures <- list(
  repeated_pair=repeat_pair,
  repeats_connector=c(repeat_pair,list(two('link','B','C',.7,.3))),
  multi_345=multi,
  multi_bridge=list(two('a','A','B',1,.3),two('b','C','D',.4,.2),
    study('bridge',c('B','C','E'),c(0,.6,.8),c(.04,.03,.02)),two('repeat','A','B',.5,.4)),
  # All zero effects force exactly zero residuals in floating point too.
  zero_network=list(two('a','A','B',0,1),two('b','B','C',0,1),two('c','A','C',0,1)),
  floor_exact=list(two('a','A','B',-1,1),two('b','A','B',0,1),two('c','A','B',1,1)),
  floor_below=list(two('a','A','B',-.5,1),two('b','A','B',0,1),two('c','A','B',.5,1)),
  # Precise equal studies pin the mean, a noisy outlier raises Q above df
  # but the REML score at zero is positive (likelihood maximized at tau=0).
  reml_zero=list(two('a','A','B',0,.1),two('b','A','B',0,.1),two('c','A','B',20,10)),
  extreme_two=list(two('a','A','B',1,1e-6),two('b','A','B',2,1),two('c','A','B',3,1e6)),
  extreme_multi=list(study('tiny',c('A','B','C'),c(0,1,2),rep(5e-13,3)),
    two('normal','A','B',1.3,1),two('huge','B','C',3,1e6)),
  extreme_two_heterogeneous=list(two('tiny','A','B',1,1e-6),
    two('ordinary','A','B',5,1),two('huge','A','B',3,1e6)),
  extreme_multi_heterogeneous=list(study('tiny',c('A','B','C'),c(0,1,2),rep(5e-13,3)),
    two('ordinary','A','B',5,1),two('huge','B','C',3,1e6)),
  large=random_studies(50,220,20))
round2_fixtures$duplicated_multi <- c(multi,lapply(multi,function(s){s$id<-paste0('copy_',s$id);s}))
round2_fixtures$scaled_multi <- lapply(multi,function(s){s$variances<-s$variances*9;s})
round2_fixtures$shifted_two <- lapply(fixtures$larger_loop,function(s){s$means[2]<-s$means[2]+.75;s})
round2_results <- Map(function(s,n)round2_run(s,n,n=='reml_zero'),round2_fixtures,names(round2_fixtures))
random_results <- lapply(seq_len(200),function(i) {
  n <- sample(2:7,1); k <- sample((n+2):(n+10),1); ma <- if(n>2 && i%%2==0) 2 else 0
  round2_run(random_studies(n,k,ma,if(i%%3==0).05 else .7),paste0('random_',i))
})
# Second large fixture: errors proportional to sampling SE (ME mechanism),
# whereas the first has constant arm error variance (RE mechanism).
round2_results$large_me <- round2_run(random_studies(50,220,20,3,TRUE),'large_me')
# Closed form for one comparison, no matrix fitting or contributed packages.
f <- round2_results$repeated_pair; rr <- make_rows(repeat_pair)
w <- 1/rr$se^2; mu <- sum(w*rr$est)/sum(w); Q <- sum(w*(rr$est-mu)^2)
tau <- max(0,(Q-(nrow(rr)-1))/(sum(w)-sum(w^2)/sum(w)))
wr <- 1/(rr$se^2+tau); mur <- sum(wr*rr$est)/sum(wr); phi <- max(1,Q/(nrow(rr)-1))
delta <- sum(log(phi*rr$se^2))+Q/phi-sum(log(rr$se^2+tau))-sum(wr*(rr$est-mur)^2)
stopifnot(abs(f$Q-Q)<1e-10,abs(f$tau2-tau)<1e-10,abs(f$aic$delta-delta)<1e-10)
f$closedForm <- list(d=mu,seCE=sqrt(1/sum(w)),Q=Q,phi=phi,tau2=tau,dRE=mur,seRE=sqrt(1/sum(wr)),delta=delta)
round2_results$repeated_pair <- f
payload2 <- list(provenance='Invented recipes and seed 20270101 in round2.R; base R whitened QR and direct Gaussian densities; no module outputs.',
  fixtures=unname(round2_results),random=random_results)
writeLines(json(payload2),file.path(dirname(destination),'reference-round2.json'),useBytes=TRUE)
cat('Round 2:',length(round2_results),'named fixtures +',length(random_results),'seeded networks; closed forms PASS\n')
for(n in c('reml_zero','extreme_two','extreme_multi','large')) {
  f<-round2_results[[n]];cat(n,': Q=',f$Q,'phi=',f$phi,'tau2=',f$tau2,'delta=',f$aic$delta,'\n')
}
