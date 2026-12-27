# Compare gsdesign/index.html output (gs_page_output.json) with gsDesign and rpact. Tolerance 1e-6 (bounds), 1e-6 (inflation, EN, prob).
suppressPackageStartupMessages({library(gsDesign);library(rpact);library(jsonlite)})
cat(R.version.string,"| gsDesign",as.character(packageVersion("gsDesign")),"| rpact",as.character(packageVersion("rpact")),"| jsonlite",as.character(packageVersion("jsonlite")),"\n")
args <- commandArgs(FALSE); f <- sub("--file=","",args[grep("--file=",args)]); dir <- if(length(f)) dirname(f) else "."
P <- fromJSON(file.path(dir,"gs_page_output.json"),simplifyVector=FALSE)
num <- function(l,k) vapply(l,function(r){v<-r[[k]]; if(is.null(v)) NA_real_ else as.numeric(v)},0)
res <- list()
for (id in names(P)) {
  p <- P[[id]]; i <- p$inputs; K <- as.integer(i$K); pw <- as.numeric(i$power); beta <- 1-pw
  tm <- if (nzchar(i$timing)) as.numeric(strsplit(i$timing,",")[[1]]) else (1:K)/K
  two <- i$sided=="2"; a1 <- if(two) as.numeric(i$alpha)/2 else as.numeric(i$alpha)
  mk <- function(fam,par) switch(fam, obf=list(sfLDOF,1), pocock=list(sfLDPocock,1), landemets=list(sfPower,par), hsd=list(sfHSD,par))
  su <- mk(i$spend, if(nzchar(i$param)) as.numeric(i$param) else 1)
  fut <- i$fut!="none"
  tt <- if(two) 2 else if(!fut) 1 else if(i$bind=="1") 3 else 4
  a <- list(k=K,test.type=tt,alpha=a1,beta=beta,timing=tm,sfu=su[[1]],sfupar=su[[2]])
  if (fut) { sl <- mk(i$fut, if(nzchar(i$fparam)) as.numeric(i$fparam) else 1); a$sfl<-sl[[1]]; a$sflpar<-sl[[2]] }
  x <- do.call(gsDesign,a)
  zp <- num(p$rows,"z_eff"); d_z <- max(abs(zp-x$upper$bound))
  d_inf <- abs(p$inflation-max(x$n.I))
  d_en <- max(abs(unlist(p$en)/p$nFix - x$en))
  pH1 <- num(p$rows,"pH1"); d_pH1 <- max(abs(pH1-x$upper$prob[,2]))
  d_fut <- if(fut) max(abs(num(p$rows,"z_fut")-x$lower$bound)) else NA
  # rpact
  tod <- c(obf="asOF",pocock="asP",landemets="asKD",hsd="asHSD")[[i$spend]]
  ra <- list(kMax=K,alpha=a1*(if(two)2 else 1),beta=beta,sided=if(two)2 else 1,informationRates=tm,typeOfDesign=tod)
  if (tod %in% c("asKD","asHSD")) ra$gammaA <- as.numeric(if(nzchar(i$param)) i$param else 1)
  if (fut) { ra$typeBetaSpending <- c(obf="bsOF",pocock="bsP",landemets="bsKD",hsd="bsHSD")[[i$fut]]
    if (ra$typeBetaSpending %in% c("bsKD","bsHSD")) ra$gammaB <- as.numeric(if(nzchar(i$fparam)) i$fparam else 1)
    ra$bindingFutility <- (i$bind=="1") }
  r <- do.call(getDesignGroupSequential,ra)
  rz <- r$criticalValues; d_rz <- max(abs(zp-rz))
  rinf <- tryCatch(getDesignCharacteristics(r)$inflationFactor,error=function(e)NA)
  d_rinf <- abs(p$inflation-rinf)
  d_rfut <- if(fut) max(abs(num(p$rows,"z_fut")[-K]-r$futilityBounds)) else NA
  cat(sprintf("%-22s tt=%d | gsDesign: dZ=%.2e dInfl=%.2e dEN=%.2e dPeffH1=%.2e dZfut=%s | rpact: dZ=%.2e dInfl=%.2e dZfut=%s\n",id,tt,d_z,d_inf,d_en,d_pH1,
      if(fut) sprintf("%.2e",d_fut) else "-", d_rz,d_rinf, if(fut) sprintf("%.2e",d_rfut) else "-"))
  cat(sprintf("   page Z: %s | R Z: %s | page infl %.8f R infl %.8f\n",paste(sprintf("%.6f",zp),collapse=" "),paste(sprintf("%.6f",x$upper$bound),collapse=" "),p$inflation,max(x$n.I)))
}
