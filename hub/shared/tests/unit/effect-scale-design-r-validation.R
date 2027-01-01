# Generates effect-scale-design-r-validation.json: sample sizes and power on the effect scale from rpact and gsDesign.
suppressPackageStartupMessages({library(rpact); library(gsDesign); library(jsonlite)})
specs <- list(
 list(id="S1", ep="tte", hr=.7, r=1, alpha=.025, sided=1, power=.8, gs=list(type="obf",K=3)),
 list(id="S2", ep="tte", hr=.6, r=1, alpha=.025, sided=1, power=.9, gs=list(type="pocock",K=4)),
 list(id="S3", ep="tte", hr=.8, r=2, alpha=.025, sided=1, power=.8, gs=list(type="obf",K=5)),
 list(id="S4", ep="tte", hr=.75, r=.5, alpha=.05, sided=2, power=.9, gs=list(type="obf",K=2)),
 list(id="S5", ep="tte", hr=.5, r=1, alpha=.025, sided=1, power=.8, gs=NULL),
 list(id="B1", ep="binary", p0=.3, or=.6, r=1, alpha=.025, sided=1, power=.9, gs=list(type="obf",K=3)),
 list(id="B2", ep="binary", p0=.1, or=.5, r=2, alpha=.025, sided=1, power=.8, gs=list(type="pocock",K=3)),
 list(id="B3", ep="binary", p0=.5, or=.7, r=1, alpha=.05, sided=2, power=.8, gs=list(type="obf",K=4)),
 list(id="B4", ep="binary", p0=.05, or=.4, r=1, alpha=.025, sided=1, power=.9, gs=NULL),
 list(id="B5", ep="binary", p0=.2, or=.65, r=.5, alpha=.025, sided=1, power=.85, gs=list(type="obf",K=2)),
 list(id="M1", ep="mean", delta=.3, sd=1, r=1, alpha=.025, sided=1, power=.9, gs=list(type="obf",K=3)),
 list(id="M2", ep="mean", delta=5, sd=12, r=2, alpha=.025, sided=1, power=.8, gs=list(type="pocock",K=3)),
 list(id="M3", ep="mean", delta=.5, sd=1.5, r=1, alpha=.05, sided=2, power=.9, gs=list(type="obf",K=4)),
 list(id="M4", ep="mean", delta=.2, sd=1, r=.5, alpha=.025, sided=1, power=.8, gs=NULL))
res <- lapply(specs, function(s) {
  beta <- 1 - s$power
  gsd <- if (is.null(s$gs)) getDesignGroupSequential(kMax=1, alpha=s$alpha, sided=s$sided, beta=beta) else
     getDesignGroupSequential(kMax=s$gs$K, alpha=s$alpha, sided=s$sided, beta=beta, typeOfDesign=if (s$gs$type=="obf") "asOF" else "asP")
  infl <- if (is.null(s$gs)) 1 else getDesignCharacteristics(gsd)$inflationFactor
  fixd <- getDesignGroupSequential(kMax=1, alpha=s$alpha, sided=s$sided, beta=beta)
  out <- list(spec=s, inflation=infl)
  if (s$ep=="tte") {
    f <- getSampleSizeSurvival(design=fixd, hazardRatio=s$hr, lambda2=.05, accrualTime=c(0,12), accrualIntensity=200, allocationRatioPlanned=s$r)
    g <- getSampleSizeSurvival(design=gsd, hazardRatio=s$hr, lambda2=.05, accrualTime=c(0,12), accrualIntensity=200, allocationRatioPlanned=s$r)
    out$rpact <- list(nFixed=f$eventsFixed, nMax=g$maxNumberOfEvents)
    za <- qnorm(1 - s$alpha/s$sided); zb <- qnorm(s$power)
    # Freedman (1982) for allocation ratio r = n_exp/n_ctrl: d = (za+zb)^2 (r*HR + 1)^2 / (r (1-HR)^2)
    out$freedman <- (za+zb)^2 * (s$r*s$hr + 1)^2 / (s$r * (1 - s$hr)^2)
    out$gsDesign <- list(nEvents=nEvents(hr=s$hr, alpha=s$alpha/s$sided, beta=beta, ratio=s$r, sided=1))
    # power of the fixed design at 0.8 * nFixed events (rpact getPowerSurvival)
    E <- round(0.8 * f$eventsFixed)
    pw <- getPowerSurvival(alpha=s$alpha, sided=s$sided, hazardRatio=s$hr, lambda2=.05, directionUpper=FALSE, maxNumberOfEvents=E, maxNumberOfSubjects=2400, accrualTime=c(0,12), allocationRatioPlanned=s$r)
    out$power <- list(N=E, overallReject=pw$overallReject)
  } else if (s$ep=="binary") {
    p1 <- s$p0 * s$or / (1 - s$p0 + s$p0 * s$or)
    f <- getSampleSizeRates(design=fixd, pi1=p1, pi2=s$p0, allocationRatioPlanned=s$r)
    g <- getSampleSizeRates(design=gsd, pi1=p1, pi2=s$p0, allocationRatioPlanned=s$r)
    out$p1 <- p1; out$rpact <- list(nFixed=f$nFixed, nMax=g$maxNumberOfSubjects)
    nb <- nBinomial(p1=s$p0, p2=p1, alpha=s$alpha/s$sided, beta=beta, ratio=s$r, sided=1)
    out$gsDesign <- list(nBinomial=nb)
    N <- round(0.8 * f$nFixed)
    pw <- getPowerRates(alpha=s$alpha, sided=s$sided, maxNumberOfSubjects=N, pi1=p1, pi2=s$p0, allocationRatioPlanned=s$r, directionUpper=FALSE)
    out$power <- list(N=N, overallReject=pw$overallReject)
  } else {
    f <- getSampleSizeMeans(design=fixd, alternative=s$delta, stDev=s$sd, allocationRatioPlanned=s$r, normalApproximation=TRUE)
    g <- getSampleSizeMeans(design=gsd, alternative=s$delta, stDev=s$sd, allocationRatioPlanned=s$r, normalApproximation=TRUE)
    out$rpact <- list(nFixed=f$nFixed, nMax=g$maxNumberOfSubjects)
    out$gsDesign <- list(nNormal=nNormal(delta1=s$delta, sd=s$sd, alpha=s$alpha/s$sided, beta=beta, sided=1, ratio=s$r))
    N <- round(0.8 * f$nFixed)
    pw <- getPowerMeans(alpha=s$alpha, sided=s$sided, maxNumberOfSubjects=N, alternative=s$delta, stDev=s$sd, allocationRatioPlanned=s$r, normalApproximation=TRUE)
    out$power <- list(N=N, overallReject=pw$overallReject)
  }
  if (!is.null(s$gs)) {
    nmx <- out$rpact$nMax
    pg <- if (s$ep=="tte") getPowerSurvival(design=gsd, hazardRatio=s$hr, lambda2=.05, directionUpper=FALSE, maxNumberOfEvents=nmx, maxNumberOfSubjects=2400, accrualTime=c(0,12), allocationRatioPlanned=s$r)
          else if (s$ep=="binary") getPowerRates(design=gsd, maxNumberOfSubjects=nmx, pi1=out$p1, pi2=s$p0, allocationRatioPlanned=s$r, directionUpper=FALSE)
          else getPowerMeans(design=gsd, maxNumberOfSubjects=nmx, alternative=s$delta, stDev=s$sd, allocationRatioPlanned=s$r, normalApproximation=TRUE)
    out$gsPowerAtNMax <- list(N=nmx, overallReject=pg$overallReject)
  }
  if (!is.null(s$gs)) { out$gsCrit <- as.numeric(gsd$criticalValues) ; out$infoFracs <- as.numeric(gsd$informationRates) }
  out })
write(toJSON(list(meta=list(R=R.version.string, rpact=as.character(packageVersion("rpact")), gsDesign=as.character(packageVersion("gsDesign"))), designs=res), digits=NA, auto_unbox=TRUE, null="null"), "effect-scale-design-r-validation.json")
cat("done", length(res), "\n")
