# Optional local diagnostic; no downloads or package installation.
# Input: the synthetic second-check arms plus the existing fixture's base, as JSON on stdin.
suppressPackageStartupMessages({library(meta); library(netmeta); library(metafor); library(jsonlite)})
d <- fromJSON(paste(readLines(file('stdin'), warn=FALSE), collapse='\n'))
p <- pairwise(treat=treatment, event=events, n=n, studlab=study, data=d,
              sm='RR', incr=.5, allstudies=TRUE)
fit <- tryCatch(netmeta(p, reference.group='A', method.tau='REML'), error=function(e)e)
q <- p[p$studlab == d$study[1], ]
q <- q[match(c('A:B','A:C','B:C'), paste(q$treat1,q$treat2,sep=':')), ]
v <- q$seTE^2
armV <- c(A=(v[1]+v[2]-v[3])/2, B=(v[1]+v[3]-v[2])/2, C=(v[2]+v[3]-v[1])/2)
V <- matrix(c(v[1],armV[1],armV[1],v[2]),2,2)
# rma.mv judges the supplied contrast covariance, not netmeta's independent-arm constraint.
mv <- rma.mv(q$TE[1:2], V=V, mods=diag(2), intercept=FALSE, method='FE')
esc <- function(drop) escalc(measure='RR', ai=q$event1, bi=q$n1-q$event1,
                            ci=q$event2, di=q$n2-q$event2, add=.5, to='only0', drop00=drop)
e <- esc(FALSE); dropped <- esc(TRUE)
cat(toJSON(list(versions=list(R=R.version.string, meta=as.character(packageVersion('meta')),
    netmeta=as.character(packageVersion('netmeta')), metafor=as.character(packageVersion('metafor'))),
  netmeta_error=if(inherits(fit,'error')) conditionMessage(fit) else NULL,
  arm_variance=armV, pair_yi=q$TE, pair_vi=v,
  metafor_keeps_all_event=is.finite(e$yi[1]), metafor_drop00_removes_all_event=is.na(dropped$yi[1]),
  metafor_mv_beta=unname(coef(mv)), covariance_eigenvalues=eigen(V,symmetric=TRUE)$values),
  digits=NA, auto_unbox=TRUE))
