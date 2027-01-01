# Independent invented arm-level ingredients. No external datasets or downloads.
# Primary oracle uses base R only. --netmeta enables a separate installed-package
# CE cross-check; it is never used in the primary computations.
args <- commandArgs(trailingOnly = TRUE)
script <- sub('^--file=', '', grep('^--file=', commandArgs(), value = TRUE)[1])
destination <- file.path(dirname(normalizePath(script)), 'reference.json')
study <- function(id, arms, means, variances) {
  stopifnot(length(arms) == length(means), length(means) == length(variances), all(variances > 0))
  list(id = id, arms = arms, means = means, variances = variances)
}
two <- function(id, a, b, effect, se) study(id, c(a,b), c(0,effect), rep(se^2/2,2))
fixtures <- list(
  triangle = list(two('t1','A','B',.4,.20), two('t2','A','C',1.1,.25), two('t3','B','C',.2,.15)),
  larger_loop = list(two('l1','A','B',.3,.20), two('l2','A','B',.8,.30),
    two('l3','B','C',-.1,.25), two('l4','C','D',.7,.35), two('l5','A','D',.2,.18),
    two('l6','A','C',.9,.22), two('l7','B','D',1.0,.40), two('l8','C','D',.1,.23)),
  star = list(two('s1','A','B',.2,.20),two('s2','A','B',.9,.30),
    two('s3','A','C',-.5,.15),two('s4','A','C',-.1,.25),
    two('s5','A','D',.7,.20),two('s6','A','D',1.4,.35)),
  three_arm = list(study('m3',c('A','B','C'),c(0,.5,1.2),c(.04,.02,.06)),
    two('a1','A','B',-.2,.20),two('a2','B','C',1.1,.25),two('a3','A','C',.3,.30)),
  four_arm = list(study('m4',c('A','B','C','D'),c(0,.4,-.3,1),c(.03,.05,.02,.08)),
    two('b1','A','B',.8,.20),two('b2','B','C',-.2,.25),two('b3','C','D',.6,.30),
    two('b4','A','D',.3,.22),two('b5','B','D',1.2,.28)),
  floor_binds = list(two('f1','A','B',.20,.4),two('f2','A','C',.51,.5),
    two('f3','B','C',.30,.4),two('f4','A','B',.22,.3)),
  strong = list(two('h1','A','B',-2,.10),two('h2','A','B',3,.25),
    two('h3','A','C',1,.12),two('h4','B','C',-3,.35),
    two('h5','A','C',-1,.20),two('h6','B','C',4,.15))
)
make_rows <- function(studies) do.call(rbind,lapply(studies,function(s) {
  ij <- combn(seq_along(s$arms),2)
  data.frame(study=s$id,t1=s$arms[ij[1,]],t2=s$arms[ij[2,]],
    est=s$means[ij[2,]]-s$means[ij[1,]],se=sqrt(s$variances[ij[1,]]+s$variances[ij[2,]]))
}))
assemble <- function(studies, tr, ref) {
  other <- setdiff(tr,ref); m <- sum(vapply(studies,function(s) length(s$arms)-1L,integer(1)))
  X <- matrix(0,m,length(other)); V <- R <- matrix(0,m,m); y <- numeric(m); pos <- 0L
  for (s in studies) {
    a <- length(s$arms); ix <- pos+seq_len(a-1L)
    y[ix] <- s$means[-1]-s$means[1]
    for (j in seq_len(a-1L)) {
      if (s$arms[j+1] != ref) X[ix[j],match(s$arms[j+1],other)] <- 1
      if (s$arms[1] != ref) X[ix[j],match(s$arms[1],other)] <- -1
    }
    block <- matrix(s$variances[1],a-1L,a-1L)
    diag(block) <- s$variances[1]+s$variances[-1]
    V[ix,ix] <- block
    block <- matrix(.5,a-1L,a-1L); diag(block) <- 1; R[ix,ix] <- block
    pos <- pos+a-1L
  }
  list(X=X,y=y,V=V,R=R,other=other,m=m,p=length(other))
}
gls <- function(X,y,V) {
  W <- solve(V); C <- solve(t(X)%*%W%*%X); d <- drop(C%*%t(X)%*%W%*%y)
  residual <- y-drop(X%*%d)
  list(d=d,cov=C,Q=drop(t(residual)%*%W%*%residual),W=W,
       P=W-W%*%X%*%C%*%t(X)%*%W)
}
loglik <- function(y,X,d,V) {
  r <- y-drop(X%*%d)
  -.5*(length(y)*log(2*pi)+as.numeric(determinant(V,logarithm=TRUE)$modulus)+drop(t(r)%*%solve(V,r)))
}
summary_fit <- function(f,tr,ref,scale=1,level=.95) {
  other <- setdiff(tr,ref); d <- setNames(rep(0,length(tr)),tr); d[other] <- f$d
  C <- matrix(0,length(tr),length(tr),dimnames=list(tr,tr)); C[other,other] <- scale*f$cov
  se <- sqrt(diag(C)); z <- qnorm((1+level)/2)
  pairs <- combn(seq_along(tr),2)
  contrasts <- lapply(seq_len(ncol(pairs)),function(k) {
    i <- pairs[1,k]; j <- pairs[2,k]; effect <- d[j]-d[i]; s <- sqrt(C[i,i]+C[j,j]-2*C[i,j])
    list(t1=tr[i],t2=tr[j],est=unname(effect),se=unname(s),ci=unname(c(effect-z*s,effect+z*s)))
  })
  list(d=unname(d),se=unname(se),ci=unname(cbind(d-z*se,d+z*se)),cov=unname(C),contrasts=contrasts)
}
run <- function(studies,name) {
  rows <- make_rows(studies); tr <- sort(unique(c(rows$t1,rows$t2))); ref <- tr[1]
  a <- assemble(studies,tr,ref); X <- a$X; y <- a$y; V <- a$V; R <- a$R
  ce <- gls(X,y,V); df <- a$m-a$p; raw <- ce$Q/df; phi <- max(1,raw)
  lm_check <- NULL
  if (all(vapply(studies,function(s) length(s$arms)==2L,logical(1)))) {
    model <- lm(y ~ X - 1,weights=1/diag(V)); sm <- summary(model)
    stopifnot(max(abs(coef(model)-ce$d))<1e-12,abs(sm$sigma^2-raw)<1e-10,
              max(abs(sm$cov.unscaled-ce$cov))<1e-12)
    lm_check <- list(d=unname(coef(model)),phiRaw=sm$sigma^2,cov=unname(sm$cov.unscaled))
  }
  tau2 <- max(0,(ce$Q-df)/sum(diag(ce$P%*%R)))
  Vr <- V+tau2*R; re <- gls(X,y,Vr)
  ce_aic <- 2*a$p-2*loglik(y,X,ce$d,V)
  me_aic <- 2*(a$p+1)-2*loglik(y,X,ce$d,phi*V)
  re_aic <- 2*(a$p+1)-2*loglik(y,X,re$d,Vr)
  raw_aic <- 2*(a$p+1)-2*loglik(y,X,ce$d,raw*V)
  # Independent REML profile optimization, then solve its score near the optimum.
  objective <- function(tau) {
    C <- V+tau*R; f <- gls(X,y,C)
    as.numeric(determinant(C,logarithm=TRUE)$modulus)+f$Q+
      as.numeric(determinant(t(X)%*%f$W%*%X,logarithm=TRUE)$modulus)
  }
  upper <- max(100*tau2,100*diag(V))
  opt <- optimize(objective,c(0,upper),tol=1e-12)$minimum
  if (objective(0)<=objective(opt)) opt <- 0 else {
    score <- function(tau) {
      f <- gls(X,y,V+tau*R); py <- f$P%*%y
      sum(diag(f$P%*%R))-drop(t(py)%*%R%*%py)
    }
    lo <- opt*.9; hi <- opt*1.1
    if (score(lo)*score(hi)<0) opt <- uniroot(score,c(lo,hi),tol=1e-13)$root
  }
  reml <- gls(X,y,V+opt*R)
  out <- list(name=name,rows=lapply(seq_len(nrow(rows)),function(i) as.list(rows[i,])),
    treatments=tr,ref=ref,nContrasts=a$m,nStudies=length(studies),Q=ce$Q,df=df,
    phiRaw=raw,phi=phi,I2=max(0,(ce$Q-df)/ce$Q),tau2=tau2,
    me=summary_fit(ce,tr,ref,phi),ce=summary_fit(ce,tr,ref),re=summary_fit(re,tr,ref),
    untruncated=summary_fit(ce,tr,ref,raw),
    aic=list(me=me_aic,re=re_aic,ce=ce_aic,delta=me_aic-re_aic,untruncated=raw_aic),
    lm=lm_check,reml=list(tau2=opt,fit=summary_fit(reml,tr,ref),
      aic=2*(a$p+1)-2*loglik(y,X,reml$d,V+opt*R)))
  if ('--netmeta' %in% args && any(vapply(studies,function(s) length(s$arms)>2L,logical(1)))) {
    if (!requireNamespace('netmeta',quietly=TRUE)) stop('Requested second oracle netmeta is not installed')
    # netmeta TE is treat1 minus treat2, so explicitly reverse treatment columns.
    nm <- netmeta::netmeta(TE=rows$est,seTE=rows$se,treat1=rows$t2,treat2=rows$t1,
      studlab=rows$study,sm='MD',reference.group=ref,common=TRUE,random=FALSE)
    nm_d <- unname(nm$TE.common[tr,ref]); nm_se <- unname(nm$seTE.common[tr,ref])
    out$netmeta <- list(version=as.character(utils::packageVersion('netmeta')),d=nm_d,se=nm_se,
      seME=nm_se*sqrt(phi),maxDifferenceD=max(abs(nm_d-out$ce$d)),maxDifferenceSE=max(abs(nm_se-out$ce$se)))
  }
  out
}
# Small deterministic JSON writer: base R only, 17 significant digits, no NA/Inf.
json <- function(x) {
  if (is.null(x)) return('null')
  if (is.matrix(x)) return(paste0('[',paste(vapply(seq_len(nrow(x)),function(i) json(unname(x[i,])),character(1)),collapse=','),']'))
  if (is.list(x)) {
    vals <- vapply(x,json,character(1)); keys <- names(x)
    if (!is.null(keys)) return(paste0('{',paste(paste0(vapply(keys,json,character(1)),':',vals),collapse=','),'}'))
    return(paste0('[',paste(vals,collapse=','),']'))
  }
  if (length(x)>1L) return(paste0('[',paste(vapply(seq_along(x),function(i) json(x[i]),character(1)),collapse=','),']'))
  if (!length(x)) return('[]')
  if (is.character(x)) return(encodeString(x,quote='"'))
  if (is.logical(x)) return(if (x) 'true' else 'false')
  stopifnot(is.finite(x)); sprintf('%.17g',x)
}
results <- Map(run,fixtures,names(fixtures))
payload <- list(provenance='Invented fixtures defined in oracle.R; primary oracle is base R matrix GLS and weighted lm.',
  rVersion=as.character(getRversion()),fixtures=unname(results))
writeLines(json(payload),destination,useBytes=TRUE)
cat('Wrote',length(results),'invented fixtures to',destination,'\n')
for (f in results) {
  cat(f$name,': Q=',f$Q,'df=',f$df,'phi=',f$phi,'delta=',f$aic$delta,'\n')
  if (!is.null(f$netmeta)) cat('  netmeta',f$netmeta$version,'max CE errors:',f$netmeta$maxDifferenceD,f$netmeta$maxDifferenceSE,'\n')
}
source(file.path(dirname(destination),'round2.R'))
