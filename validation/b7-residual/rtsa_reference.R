# Runs RTSA 0.2.2 (inverse-variance weights, DerSimonian-Laird, D2 adjustment) on the 14 magnesium trials and writes what the page needs to be fed:
# RTSA's look timings (information fractions), bounds, z, AIS/HARIS. Also reconstructs RTSA's required information size independently (patients).
suppressPackageStartupMessages({library(RTSA);library(metafor);library(jsonlite)})
cat(R.version.string,"| RTSA",as.character(packageVersion("RTSA")),"| metafor",as.character(packageVersion("metafor")),"\n")
args <- commandArgs(FALSE); f <- sub("--file=","",args[grep("--file=",args)]); dir <- if(length(f)) dirname(f) else "."
d <- dat.egger2001[1:14,]
dd <- data.frame(study=make.unique(as.character(d$study)), eI=d$ai, nI=d$n1i, eC=d$ci, nC=d$n2i)
r <- suppressWarnings(RTSA::RTSA(type="analysis", data=dd, outcome="OR", mc=0.75, side=2, alpha=0.05, beta=0.2, es_alpha="esOF", futility="none",
      random_adj="D2", weights="IV", re_method="DL", zero_adj=0.5))
res <- r$results; df <- res$results_df
cat("RTSA sample-size definitions: AIS =",res$AIS,"RIS =",res$RIS,"HARIS =",res$HARIS,"SMA_HARIS =",res$SMA_HARIS,"\n")
cat("RTSA timing (= cumulative patients / HARIS):",paste(sprintf("%.6f",df$sma_timing),collapse=" "),"\n")
cat("RTSA upper bounds:",paste(sprintf("%.6f",df$upper),collapse=" "),"\n")
# ---- independent reconstruction of RTSA's information definitions (patients, not inverse variances)
cumN <- cumsum(d$n1i+d$n2i); cat("cumulative patients:",paste(cumN,collapse=" "),"; total",sum(cumN[14]-0),"\n")
rd <- escalc(measure="OR",ai=d$ai,n1i=d$n1i,ci=d$ci,n2i=d$n2i,add=0.5,to="only0")
fit <- rma(yi,vi,data=rd,method="DL"); D2 <- (fit$QE-(fit$k-1))/fit$QE; # diversity from DL (D2 = 1 - v_FE/v_RE)
vfe <- 1/sum(1/rd$vi); vre <- 1/sum(1/(rd$vi+fit$tau2)); D2b <- (vre-vfe)/vre
cat(sprintf("diversity D2 (1 - vFE/vRE) = %.6f ; Q-based I2 = %.6f ; RTSA HARIS/RIS = %.6f -> implied 1-1/ratio = %.6f\n",D2b,D2,res$HARIS/res$RIS,1-res$RIS/res$HARIS))
pC <- sum(d$ci)/sum(d$n2i); pC2 <- mean(d$ci/d$n2i)
za <- qnorm(.975); zb <- qnorm(.8); OR <- .75
mk <- function(pC) { p1 <- OR*pC/(1-pC+OR*pC); 2*(za+zb)^2*(p1*(1-p1)+pC*(1-pC))/(p1-pC)^2 }  # total patients (both arms)
cat(sprintf("closed-form total patients, pC pooled control proportion %.5f: %.1f ; unweighted mean %.5f: %.1f ; RTSA RIS %g\n",pC,mk(pC),pC2,mk(pC2),res$RIS))
cat(sprintf("RIS/(1-D2): with D2 %.6f -> %.1f (RTSA HARIS %g)\n",D2b,res$RIS/(1-D2b),res$HARIS))
out <- list(timing=df$sma_timing, upper=df$upper, lower=df$lower, z_random=df$z_random, z_fixed=df$z_fixed, or_random=df$outcome_random,
  adj_ci_random=c(df$TSAadjCIrandom_lower[14],df$TSAadjCIrandom_upper[14]), or_random_final=df$outcome_random[14], AIS=res$AIS,RIS=res$RIS,HARIS=res$HARIS,SMA_HARIS=res$SMA_HARIS, cumN=cumN)
cat(sprintf("RTSA TSA-adjusted random-effects CI at look 14: %.6f, %.6f\n",out$adj_ci_random[1],out$adj_ci_random[2]))
write(toJSON(out,auto_unbox=TRUE,digits=NA,na="null"),file.path(dir,"rtsa_reference.json"))
