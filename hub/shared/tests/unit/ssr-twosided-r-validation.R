# Generates ssr-twosided-r-validation.json: two-sided group-sequential references from rpact and gsDesign.
# Run: Rscript ssr-twosided-r-validation.R   (versions are written into the JSON)
suppressPackageStartupMessages({library(rpact); library(gsDesign); library(jsonlite)})
specs <- list()
add <- function(id, type, K, alpha, power, t=NULL) specs[[length(specs)+1]] <<- list(id=id, type=type, K=K, alpha=alpha, power=power, t=if(is.null(t)) (1:K)/K else t)
i <- 0
for (type in c("obf","pocock")) for (K in 2:5) for (power in c(0.8,0.9)) { i <- i+1; add(sprintf("T%02d",i), type, K, 0.05, power) }
add("U1","obf",3,0.05,0.9,c(0.3,0.7,1)); add("U2","pocock",3,0.05,0.8,c(0.3,0.7,1)); add("U3","obf",4,0.01,0.9,c(0.2,0.5,0.8,1))
res <- lapply(specs, function(s) {
  asx <- if (s$type=="obf") "asOF" else "asP"; sf <- if (s$type=="obf") sfLDOF else sfLDPocock
  rd <- getDesignGroupSequential(kMax=s$K, informationRates=s$t, alpha=s$alpha, sided=2, typeOfDesign=asx, beta=1-s$power)
  ch <- getDesignCharacteristics(rd)
  g <- gsDesign(k=s$K, test.type=2, alpha=s$alpha/2, beta=1-s$power, timing=s$t, sfu=sf)
  gp <- gsProbability(d=g, theta=c(0, g$delta), n.I=g$n.I)
  list(spec=s, rpact=list(crit=as.numeric(rd$criticalValues), cumAlpha=as.numeric(rd$alphaSpent), inflation=ch$inflationFactor,
         asn0=ch$averageSampleNumber0, asn1=ch$averageSampleNumber1),
       gsDesign=list(crit=g$upper$bound, inflation=g$n.I[s$K], en0=gp$en[1], en1=gp$en[2],
         upperProb0=as.numeric(gp$upper$prob[,1]), upperProb1=as.numeric(gp$upper$prob[,2]), delta=g$delta))
})
# one-sided type-4 designs (all lower bounds positive for k < K) for the large-drift reduction check
one <- list()
cand <- list(list(K=2,sfu="obf",sfl=list("Pocock")), list(K=3,sfu="obf",sfl=list("Linear")), list(K=3,sfu="pocock",sfl=list("Linear")), list(K=4,sfu="obf",sfl=list("Linear")))
for (cd in cand) {
  sfu <- if (cd$sfu=="obf") sfLDOF else sfLDPocock
  g <- gsDesign(k=cd$K, test.type=4, alpha=0.025, beta=0.1, sfu=sfu, sfl=sfPower, sflpar=1)
  theta_hi <- 0.5 * g$delta * 3   # a drift well above the design alternative so lower-tail mirror mass is negligible
  gp <- gsProbability(d=g, theta=c(theta_hi, g$delta), n.I=g$n.I)
  one[[length(one)+1]] <- list(K=cd$K, sfu=cd$sfu, upper=g$upper$bound, lower=g$lower$bound, n.I=g$n.I,
    theta=c(theta_hi, g$delta), upperProb=lapply(1:2, function(j) as.numeric(gp$upper$prob[,j])), lowerProb=lapply(1:2, function(j) as.numeric(gp$lower$prob[,j])), en=gp$en,
    minLower=min(g$lower$bound[-cd$K]))
}
write(toJSON(list(meta=list(R=R.version.string, rpact=as.character(packageVersion("rpact")), gsDesign=as.character(packageVersion("gsDesign"))), designs=res, oneSided=one), digits=NA, auto_unbox=TRUE), "ssr-twosided-r-validation.json")
cat("designs:", length(res), " one-sided min lower:", sapply(one, function(o) o$minLower), "\n")
