# Independent base-R GLS oracle. Reads only invented input CSVs prepared by
# oracle.py. No NumPy/JS answers are read. netmeta is a separate cross-check.
args <- commandArgs(trailingOnly=TRUE)
if (length(args) != 1L) stop('Supply scratch directory containing rows.csv and cov.csv')
outdir <- args[1]
rows <- read.csv(file.path(outdir, 'rows.csv'), stringsAsFactors=FALSE)
covs <- read.csv(file.path(outdir, 'cov.csv'), stringsAsFactors=FALSE)

pinv <- function(V) {
  e <- eigen(V, symmetric=TRUE)
  keep <- e$values > max(abs(e$values)) * 1e-12
  U <- e$vectors[,keep,drop=FALSE]
  sweep(U, 2, e$values[keep], '/') %*% t(U)
}
design <- function(d, labels) {
  X <- matrix(0, nrow(d), length(labels)-1)
  for (i in seq_len(nrow(d))) {
    a <- match(d$t1[i],labels)-1; b <- match(d$t2[i],labels)-1
    if (a > 0) X[i,a] <- -1
    if (b > 0) X[i,b] <- 1
  }
  X
}
targets <- function(labels) combn(labels, 2, simplify=FALSE)
oracle <- function(d, cv) {
  labels <- sort(unique(c(d$t1,d$t2))); X <- design(d,labels); y <- d$est
  V <- matrix(0,nrow(d),nrow(d)); ids <- unique(d$study)
  # Construct the design-specific Z independently, using baseline coordinates.
  keys <- vapply(ids,function(id) paste(sort(unique(c(d$t1[d$study==id],d$t2[d$study==id]))),collapse='|'), '')
  dims <- vapply(strsplit(unique(keys),'|',fixed=TRUE),length,0L)-1L
  offsets <- c(0,cumsum(dims)); Z <- matrix(0,nrow(d),sum(dims))
  for (s in seq_along(ids)) {
    id <- ids[s]; ix <- which(d$study==id); cc <- cv[cv$study==id,]
    b <- matrix(0,length(ix),length(ix)); b[cbind(cc$i,cc$j)] <- cc$v
    V[ix,ix] <- b
    k <- match(keys[s],unique(keys)); arms <- sort(unique(c(d$t1[ix],d$t2[ix])))
    Z[ix,seq.int(offsets[k]+1,offsets[k+1])] <- design(d[ix,],arms)
  }
  W <- pinv(V); C <- solve(t(X)%*%W%*%X); P <- C%*%t(X)%*%W
  yc <- X%*%P%*%y; yd <- Z%*%solve(t(Z)%*%W%*%Z,t(Z)%*%W%*%y)
  q <- vapply(list(y-yc,y-yd,yd-yc),function(r) as.numeric(t(r)%*%W%*%r),0)
  ev <- eigen(V,symmetric=TRUE,only.values=TRUE)$values; rankV <- sum(ev > max(abs(ev))*1e-12)
  dfs <- c(rankV-ncol(X),rankV-ncol(Z),ncol(Z)-ncol(X))
  cs <- lapply(targets(labels),function(ab) {
    dd <- design(data.frame(t1=ab[1],t2=ab[2]),labels); p <- as.numeric(dd%*%P)
    list(a=ab[1],b=ab[2],est=sum(p*y),variance=as.numeric(dd%*%C%*%t(dd)),coefficients=unname(p),studyContributions=unname(vapply(ids,function(id) sum(p[d$study==id]*y[d$study==id]),0)))
  })
  list(treatments=unname(labels),contrasts=cs,Q=unname(q),df=unname(dfs),p=lapply(seq_along(q),function(i) if(dfs[i]) pchisq(q[i],dfs[i],lower.tail=FALSE) else NULL))
}

# Minimal JSON writer: base R only. Numbers are emitted at 17 significant digits.
json <- function(x) {
  quote <- function(s) encodeString(s,quote='"')
  if (is.null(x)) return('null')
  if (is.matrix(x)) return(paste0('[',paste(vapply(seq_len(nrow(x)),function(i) json(unname(as.list(x[i,]))),''),collapse=','),']'))
  if (is.list(x)) {
    vals <- vapply(x,json,'')
    if (!is.null(names(x))) return(paste0('{',paste(paste0(vapply(names(x),quote,''),':',vals),collapse=','),'}'))
    return(paste0('[',paste(vals,collapse=','),']'))
  }
  if(length(x)!=1) return(json(unname(as.list(x))))
  if(is.na(x)|| (is.numeric(x)&&!is.finite(x))) return('null')
  if(is.character(x)) return(quote(x))
  if(is.logical(x)) return(if(x) 'true' else 'false')
  sprintf('%.17g',x)
}

base <- list()
for (name in unique(rows$fixture)) base[[name]] <- oracle(rows[rows$fixture==name,],covs[covs$fixture==name,])

suppressPackageStartupMessages(library(netmeta))
cross <- list()
mat <- function(M) list(rows=unname(as.list(rownames(M))),cols=unname(as.list(colnames(M))),values=unname(M))
for (name in unique(rows$fixture)) {
  cat('netmeta fixture:',name,'\n'); flush.console()
  d <- rows[rows$fixture==name,]; labels <- sort(unique(c(d$t1,d$t2)))
  # netmeta TE is treat1 minus treat2: reverse the supplied est exactly once.
  netError <- NULL
  net <- tryCatch(netmeta(-d$est,d$se,d$t1,d$t2,d$study,common=TRUE,random=FALSE,sm='MD',reference.group=labels[1]),error=function(e) { netError <<- conditionMessage(e); NULL })
  if (is.null(net)) { cross[[name]] <- list(error=netError); next }
  h <- hatmatrix(net,method='Ruecker')$common
  # netmeta preserves study row order but may reverse individual comparisons.
  stopifnot(identical(as.character(net$studlab),d$study))
  signs <- ifelse(net$treat1==d$t1 & net$treat2==d$t2,1,ifelse(net$treat1==d$t2 & net$treat2==d$t1,-1,NA))
  stopifnot(!anyNA(signs),max(abs(net$TE+signs*d$est))<1e-12)
  X <- design(data.frame(t1=net$treat1,t2=net$treat2),labels); hx <- solve(t(X)%*%X,t(X)%*%h)
  ns <- netsplit(net,method='Back-calculation')
  cs <- lapply(targets(labels),function(ab) {
    dd <- design(data.frame(t1=ab[1],t2=ab[2]),labels); p <- as.numeric(dd%*%hx)*signs
    nsix <- which(vapply(strsplit(ns$comparison,':',fixed=TRUE),function(x) setequal(x,ab),FALSE))
    prop <- if(length(nsix)) ns$prop.common[nsix] else 0
    list(a=ab[1],b=ab[2],est=-net$TE.common[ab[1],ab[2]],variance=net$seTE.common[ab[1],ab[2]]^2,propDirect=unname(prop),hatCoefficients=unname(p),studyContributions=unname(vapply(unique(d$study),function(id) sum(p[d$study==id]*d$est[d$study==id]),0)))
  })
  contrib <- list()
  for (method in c('shortestpath','randomwalk')) {
    cat('  netcontrib:',method,'\n'); flush.console()
    studyError <- NULL
    setTimeLimit(elapsed=30,transient=TRUE)
    nc <- tryCatch(netcontrib(net,method=method,study=TRUE),error=function(e) { studyError <<- conditionMessage(e); NULL })
    setTimeLimit(cpu=Inf,elapsed=Inf,transient=FALSE)
    if (is.null(nc) && !grepl('time limit',studyError,fixed=TRUE)) {
      setTimeLimit(elapsed=30,transient=TRUE)
      nc <- tryCatch(netcontrib(net,method=method,study=FALSE),error=function(e) NULL)
      setTimeLimit(cpu=Inf,elapsed=Inf,transient=FALSE)
    }
    if (is.null(nc)) { contrib[[method]] <- list(error=studyError); next }
    sc <- nc$study.common
    contrib[[method]] <- list(comparison=mat(nc$common),studyError=studyError,study=if(is.null(sc)) NULL else lapply(seq_len(nrow(sc)),function(i) as.list(sc[i,])))
  }
  cross[[name]] <- list(contrasts=cs,contributions=contrib)
}
grid <- expand.grid(df=c(1,2,3,5,10,30,100,1000),q=c(0,1e-8,.1,1,2,10,50,100,500,1000,2000))
gamma <- lapply(seq_len(nrow(grid)),function(i) list(df=grid$df[i],q=grid$q[i],p=pchisq(grid$q[i],grid$df[i],lower.tail=FALSE)))
result <- list(r=base,netmeta=cross,gamma=gamma,rVersion=R.version.string,netmetaVersion=as.character(packageVersion('netmeta')))
writeLines(json(result),file.path(outdir,'r-results.json'),useBytes=TRUE)
cat('Independent R oracle and netmeta cross-check:',length(base),'fixtures\n')
