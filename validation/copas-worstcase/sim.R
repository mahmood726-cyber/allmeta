# Data sets and metasens::orbbound() results for validation/copas-worstcase. Usage: Rscript sim.R outdir [reps]
suppressPackageStartupMessages({library(meta); library(metasens)})
arg <- commandArgs(TRUE); out <- arg[1]; reps <- if (length(arg) > 1) as.integer(arg[2]) else 500L
sc <- list(H1=c(1.5,2.5,.8,.2), H2=c(1,1,.2,2), H3=c(1,.5,.2,2), H4=c(1,.3,.2,1),
           P1=c(1.5,2.5,4), P2=c(1,1,2), P3=c(1,.5,2), P4=c(1,.3,1))
S <- 25L
for (j in seq_along(sc)) for (p in c(.9,.7,.5,.3)) {
  f <- file.path(out, sprintf("%s-%02.0f.csv", names(sc)[j], 100*p)); if (file.exists(f)) next
  set.seed(20261223 + 1000*j + round(100*p)); a <- sc[[j]]; rows <- list()
  for (r in seq_len(reps)) {
    s <- exp(rnorm(S, 0, .5)); y <- rnorm(S, a[1], sqrt(a[2]^2 + s^2))
    pr <- if (length(a) == 4) function(g) pnorm((g + a[4]/s + a[3]*s*(y - a[1])/(a[2]^2 + s^2)) / sqrt(1 - a[3]^2*s^2/(a[2]^2 + s^2)))
          else function(g) pnorm(g + a[3]*y/s)
    g <- uniroot(function(g) mean(pr(g)) - p, c(-400, 400), tol = 1e-10)$root
    d <- runif(S) < pr(g); N <- sum(d)
    if (N < 3) { rows[[r]] <- data.frame(rep=r, N=N, est=NA, se=NA, tau2=NA, full=NA, cj=NA, y="", s=""); next }
    m <- metagen(y[d], s[d], method.tau = "REML", control = list(maxiter = 1000, stepadj = .5))
    fu <- metagen(y, s, method.tau = "REML", control = list(maxiter = 1000, stepadj = .5))
    cj <- if (N == S) 0 else { o <- orbbound(m, k.suspect = S - N); max(abs(o$maxbias)) }
    rows[[r]] <- data.frame(rep=r, N=N, est=m$TE.random, se=m$seTE.random, tau2=m$tau2, full=fu$TE.random, cj=cj,
                            y=paste(sprintf("%.17g", y[d]), collapse=" "), s=paste(sprintf("%.17g", s[d]), collapse=" "))
  }
  write.csv(do.call(rbind, rows), f, row.names = FALSE)
}
