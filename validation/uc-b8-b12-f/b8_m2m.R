# B8 step 1: median-to-mean page (scenario C3, IQR only) vs R packages.
# Page values: b8_m2m_page.json (JSON export of the page's own engine, headless Chromium).
suppressMessages({library(jsonlite); library(metafor); library(metaBLUE)})
cat("R", as.character(getRversion()), "| metafor", as.character(packageVersion("metafor")), "| metaBLUE", as.character(packageVersion("metaBLUE")), "| jsonlite\n")
pg <- fromJSON("b8_m2m_page.json", simplifyVector=FALSE)
rows <- list()
add <- function(arm, what, pkg, pagev, rv) rows[[length(rows)+1]] <<- data.frame(arm=arm, quantity=what, R_source=pkg, page=pagev, R=rv, absdiff=abs(pagev-rv))
for (arm in c("arm1","arm2")) {
  P <- pg[[arm]]$payload; n <- P$inputs$n; q <- c(P$inputs$q1, P$inputs$m, P$inputs$q3)
  est <- P$results$estimates
  # metaBLUE (type S2 = Q1, median, Q3)
  add(arm,"Wan mean (Wan 2014)","independent R closed form (q1+m+q3)/3, no package", est[[1]]$mean, sum(q)/3)
  add(arm,"Wan SD (Wan 2014)","metaBLUE::Wan.std", est[[1]]$sd, metaBLUE::Wan.std(q, n, "S2")$sigmahat)
  add(arm,"Luo mean (Luo 2018)","metaBLUE::Luo.mean", est[[2]]$mean, metaBLUE::Luo.mean(q, n, "S2")$muhat)
  # metafor conv.fivenum
  cn <- suppressWarnings(conv.fivenum(q1=q[1], median=q[2], q3=q[3], n=n, dist="norm", test=FALSE))
  add(arm,"skewness T (Shi 2023)","metafor::conv.fivenum", P$fivenum$skew$tval, attr(cn$mean,"tval")[1])
  add(arm,"skewness critical value","metafor::conv.fivenum", P$fivenum$skew$crit, attr(cn$mean,"crit")[1])
  ln <- suppressWarnings(conv.fivenum(q1=q[1], median=q[2], q3=q[3], n=n, dist="lnorm", test=FALSE))
  add(arm,"log-normal mean (Shi 2020b)","metafor::conv.fivenum", P$fivenum$lnorm$mean, ln$mean[1])
  add(arm,"log-normal SD","metafor::conv.fivenum", P$fivenum$lnorm$sd, ln$sd[1])
  add(arm,"log-normal-scale skewness T","metafor::conv.fivenum", P$fivenum$lnorm$skew$tval, attr(ln$mean,"tval")[1])
  # default-dist conv.fivenum mean/sd too (what Luo/Shi row means: not the same estimator; informational)
  cat(arm, "conv.fivenum dist=norm mean/sd (informational, Wan-type):", cn$mean[1], cn$sd[1], "\n")
}
R <- do.call(rbind, rows); print(R, digits=12, row.names=FALSE)
cat("\nmax |diff| over all rows:", format(max(R$absdiff), digits=3), "\n")
cat("max |diff| metaBLUE rows:", format(max(R$absdiff[grepl("metaBLUE",R$R_source)]), digits=3), "\n")
cat("max |diff| conv.fivenum rows:", format(max(R$absdiff[grepl("fivenum",R$R_source)]), digits=3), "\n")
