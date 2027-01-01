# Independent arm-level closed forms; no GLS inversion or JavaScript output.
# Run from repository root with R 4.6.0. Test fixtures, not clinical studies.
library(jsonlite)
stopifnot(getRversion() == '4.6.0')
cases <- list()
for (k in 1:3) for (a in c(1, 1e6, 1e12)) {
  means <- t(vapply(seq_len(k), function(i) if (i %% 2) c(2,4) else c(-2,1), numeric(2)))
  mu <- colMeans(means)
  residual <- sweep(means, 2, mu)
  # adjugate/determinant is exact algebra for V = [[a+1,a],[a,a+2]].
  det <- 3*a + 2
  Q <- sum((residual[,1] - residual[,2])^2 * a / det +
           (2*residual[,1]^2 + residual[,2]^2) / det)
  C <- (k-1)*(a+3)/det
  tau2 <- if (k == 1) 0 else max(0, (Q-2*(k-1))/C)
  rows <- list()
  for (i in seq_len(k)) {
    m <- c(0,means[i,]); v <- c(a,1,2)
    for (ab in list(c(1,2),c(1,3),c(2,3))) {
      p <- ab[1]; q <- ab[2]
      rows[[length(rows)+1]] <- list(study=paste0('s',i),t1=LETTERS[p],t2=LETTERS[q],est=m[q]-m[p],se=sqrt(v[p]+v[q]))
    }
  }
  cases[[length(cases)+1]] <- list(k=k, a=a, rows=rows, mean=mu, Q=Q, tau2=tau2,
    commonVariance=c(a+1,a+2)/k, commonSE=sqrt(c(a+1,a+2)/k),
    randomSE=sqrt((c(a+1,a+2)+tau2)/k), BCse=sqrt(3/k))
}
write_json(list(provenance=list(R=R.version.string,method='independent-arm closed forms; identical covariance across studies'),cases=cases),
  'hub/shared/tests/unit/h019-nma-conditioning.json',digits=17,auto_unbox=TRUE,pretty=TRUE)
