library(puniform)
options(width=200, digits=7)
zc <- qnorm(.975)
cat("Paste row 8 in natural data: puni_star(method='P'/'LNP') runs to maxit, enters the 'oscillation rescue' branch, whose pdist_nsig() call lacks ycv and cv_P -> error -> NA.\n")
cat("For each such case the rescue is redone here with the missing arguments supplied (as the surrounding code clearly intends).\n")
set.seed(52); R <- 300; res <- NULL
for (r in 1:R) { vi <- runif(10,.02,.1); y <- rnorm(10, .3, sqrt(vi+.09)); ycv <- zc*sqrt(vi)
  for (m in c("P","LNP")) { out <- capture.output(o <- tryCatch(suppressWarnings(puni_star(yi=y, vi=vi, side="right", method=m, control=list(verbose=TRUE))), error=function(e) NULL)); ln <- out[grepl("^est =", out)]; nit <- length(ln)
    na <- is.null(o) || is.na(o$est); resc <- NA; osc <- NA
    if (na && nit >= 300) { num <- t(sapply(tail(ln, 10), function(s) as.numeric(regmatches(s, gregexpr("-?[0-9.]+(e-?[0-9]+)?", s))[[1]][1:2]))); osc <- mean(abs(diff(num[,1]))) < 0.1
      if (osc) { tm <- mean(num[,2]); int <- puniform:::bounds_nsig(yi=y, vi=vi, ycv=ycv, method=m, tau.est=tm, bounds.int=c(min(y)-1, sort(y), max(y)+1))
        resc <- tryCatch(uniroot(puniform:::pdist_nsig, interval=c(int[1], int[2]), tau=tm, yi=y, vi=vi, param="est", ycv=ycv, method=m, val="es", cv_P=0)$root, error=function(e) NA) } }
    ml <- tryCatch(suppressWarnings(puni_star(yi=y, vi=vi, side="right"))$est, error=function(e) NA)
    res <- rbind(res, data.frame(r=r, m=m, na=na, nit=nit, oscillating=osc, rescued_est=resc, ml_est=ml)) } }
cat("\nk=10, mu=.3, tau=.3, vi~U(.02,.1), no selection, 300 datasets\n")
for (m in c("P","LNP")) { x <- res[res$m==m,]; cat(sprintf("%s: est NA in %d of %d; of these reached maxit=300: %d; oscillating by the package's own criterion (rescue branch entered): %d; rescue with the missing arguments supplied gives a finite estimate in: %d\n", m, sum(x$na), nrow(x), sum(x$na & x$nit>=300), sum(x$oscillating, na.rm=TRUE), sum(!is.na(x$rescued_est)))) }
cat("\nfirst cases (rescued estimate vs ML estimate of the same data):\n"); print(head(res[!is.na(res$rescued_est),], 10), row.names=FALSE)
cat("\nNA cases that did not reach maxit, by number of completed iterations:\n"); print(with(res[res$na & res$nit < 300,], table(m, cut(nit, c(-1,0,1,5,50,299)))))
cat("\nDONE\n")
