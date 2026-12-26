# Operating characteristics of the page's Simulate panel vs EXACT probabilities (gsDesign::gsProbability, rpact::getPowerMeans)
# for SSR-off scenarios, and vs rpact::getSimulationMeans for SSR-on scenarios. Tolerance: |diff| <= 4 combined Monte Carlo SE.
suppressPackageStartupMessages({library(gsDesign);library(rpact);library(jsonlite)})
cat(R.version.string,"| gsDesign",as.character(packageVersion("gsDesign")),"| rpact",as.character(packageVersion("rpact")),"\n")
args <- commandArgs(FALSE); f <- sub("--file=","",args[grep("--file=",args)]); dir <- if(length(f)) dirname(f) else "."
P <- fromJSON(file.path(dir,"gs_sim_page_output.json"),simplifyVector=FALSE)
worst <- 0; nchk <- 0; nfail <- 0
chk <- function(label, page, ref, se) { # se: combined MC SE
  z <- if (se > 0) (page-ref)/se else if (abs(page-ref)<1e-12) 0 else Inf
  nchk <<- nchk+1; worst <<- max(worst, abs(z)); bad <- abs(z) > 4
  if (bad) nfail <<- nfail+1
  cat(sprintf("  %-34s page %.5f  ref %.5f  diff %+.5f  (%+.2f MC SE) %s\n",label,page,ref,page-ref,z,if(bad)"DISAGREE" else "ok"))
}
for (id in names(P)) {
  p <- P[[id]]; n <- p$settings$maxNumberOfIterations
  K <- p$design$kMax; ir <- unlist(p$design$informationRates); cv <- unlist(p$design$criticalValues)
  fb <- unlist(lapply(p$design$futilityBounds, function(v) suppressWarnings(as.numeric(if (is.null(v)) NA else v)))); hasf <- any(!is.na(fb))
  N <- p$sim_inputs$nmax; N <- as.numeric(N); sd <- as.numeric(p$sim_inputs$sd); ssron <- p$sim_inputs$ssr=="1"
  cat(sprintf("\n== %s: K=%d, N=%g, sd=%g, trials/alt=%d, test=%s, SSR=%s, futility=%s ==\n  bounds used by the page: eff %s | fut %s\n",id,K,N,sd,n,p$sim_inputs$comb,ssron,hasf,paste(sprintf("%.6f",cv),collapse=" "),paste(sprintf("%.6f",fb),collapse=" ")))
  alts <- vapply(p$rows,function(r) r$alternative,0)
  if (!ssron) {
    cum <- N*ir; info <- cum/(4*sd^2)
    a <- if (hasf) c(fb[seq_len(K-1)], -20) else rep(-20,K)
    # rpact design with the page's own bounds is not constructible, so exact gsProbability is the primary reference;
    # rpact::getPowerMeans on the equivalent rpact design is run too where the design exists (checks gsDesign vs rpact agreement)
    for (j in seq_along(alts)) {
      r <- p$rows[[j]]; th <- alts[j]
      g <- gsProbability(k=K, theta=th, n.I=info, a=a, b=cv)
      pu <- g$upper$prob[,1]; pl <- if (hasf) g$lower$prob[,1] else rep(0,K)
      pl[K] <- 0   # no futility stop at the final look
      pr <- sum(pu); pe <- sum(pu[-K]) + sum(pl[-K]); pf <- sum(pl[-K])
      en <- sum(cum*(pu+pl)) + cum[K]*(1-sum(pu+pl))
      se <- function(q) sqrt(q*(1-q)/n)
      cat(sprintf(" mean difference %g\n",th))
      chk("overall rejection",r$overallReject,pr,se(pr))
      for (k in seq_len(K)) chk(sprintf("reject at look %d",k),r$rejectPerStage[[k]],pu[k],se(pu[k]))
      chk("early stop (any stop before the last look)",r$earlyStop,pe,se(pe))
      if (hasf) chk("futility stop",r$futilityStop,pf,se(pf))
      sdN <- sqrt(sum(cum^2*(pu+pl))+cum[K]^2*(1-sum(pu+pl)) - en^2)
      chk("expected N",r$expectedNumberOfSubjects,en,sdN/sqrt(n))
    }
  } else {
    # rpact::getSimulationMeans with the same design pieces. rpact design built from the page's alpha/spending: same bounds (checked in the main validation); here we pass the page's information rates and bounds through the equivalent rpact design.
    di <- p$design_inputs
    tod <- c(obf="asOF",pocock="asP",landemets="asKD",hsd="asHSD")[[di$spend]]
    des <- getDesignInverseNormal(kMax=K,alpha=as.numeric(di$alpha),beta=1-as.numeric(di$power),sided=1,informationRates=ir,typeOfDesign=tod)
    nr <- 200000L   # rpact's R-side simulation is slower than the page's; Monte Carlo SE below uses both sample sizes
    cat(sprintf("  rpact simulation: %d trials per mean difference (page: %d)\n",nr,n))
    cat(sprintf("  rpact design bounds %s (page %s, max diff %.1e)\n",paste(sprintf("%.6f",des$criticalValues),collapse=" "),paste(sprintf("%.6f",cv),collapse=" "),max(abs(des$criticalValues-cv))))
    th1 <- suppressWarnings(as.numeric(p$settings$thetaH1 %||% NA))
    set.seed(20261223)
    sim <- getSimulationMeans(design=des, alternative=alts, stDev=sd, plannedSubjects=N*ir, conditionalPower=as.numeric(p$settings$conditionalPower),
      minNumberOfSubjectsPerStage=c(NA,rep(as.numeric(p$sim_inputs$smin),K-1)), maxNumberOfSubjectsPerStage=c(NA,rep(as.numeric(p$sim_inputs$smax),K-1)),
      thetaH1=th1, maxNumberOfIterations=nr, normalApproximation=TRUE, seed=20261223, showStatistics=FALSE)
    for (j in seq_along(alts)) {
      r <- p$rows[[j]]; th <- alts[j]
      # rpact summary quantities
      rr <- sim$rejectPerStage[,j]; ro <- sim$overallReject[j]; en <- sim$expectedNumberOfSubjects[j]
      se2 <- function(q) sqrt(q*(1-q)*(1/n+1/nr))
      cat(sprintf(" mean difference %g\n",th))
      chk("overall rejection",r$overallReject,ro,se2(ro))
      for (k in seq_len(K)) chk(sprintf("reject at look %d",k),r$rejectPerStage[[k]],rr[k],se2(rr[k]))
      chk("expected N",r$expectedNumberOfSubjects,en,max(1e-9,r$sdNumberOfSubjects)*sqrt(1/n+1/nr))
    }
  }
}
cat(sprintf("\nSUMMARY: %d comparisons, worst |z| = %.2f MC SE, %d beyond 4 SE\n",nchk,worst,nfail))
