suppressPackageStartupMessages({library(gsDesign);library(rpact)})
cat(R.version.string,"| gsDesign",as.character(packageVersion("gsDesign")),"| rpact",as.character(packageVersion("rpact")),"\n")
options(digits=12)
page_obf <- c(4.332633646051611,2.9631308419797007,2.359044391859282,2.014090357289571)
page_inf_obf <- 1.018279584520243
page_poc <- c(2.3683,2.3675,2.3582,2.3500); page_inf_poc <- 1.1776
for (nm in c("obf","poc")) {
  sfu <- if(nm=="obf") sfLDOF else sfLDPocock
  x <- gsDesign(k=4,test.type=1,alpha=0.025,beta=0.1,timing=c(.25,.5,.75,1),sfu=sfu)
  cat("\n== gsDesign",nm,"==\nupper bounds:",x$upper$bound,"\nmax info (n.I[4], n.fix=1):",max(x$n.I),
      "\nEN H0, H1 (rel to fixed):",x$en,"\nP(eff|H1):",x$upper$prob[,2],"\npower:",sum(x$upper$prob[,2]),"\n")
  pg <- if(nm=="obf") page_obf else page_poc; pi <- if(nm=="obf") page_inf_obf else page_inf_poc
  cat("max|bound diff| vs page:",max(abs(x$upper$bound-pg)),"; inflation diff:",abs(max(x$n.I)-pi),"\n")
  r <- getDesignGroupSequential(kMax=4,alpha=0.025,beta=0.1,sided=1,informationRates=c(.25,.5,.75,1),
        typeOfDesign=if(nm=="obf") "asOF" else "asP")
  cat("rpact crit:",r$criticalValues,"\nrpact inflation factor:",getDesignCharacteristics(r)$inflationFactor,"\nrpact max|bound diff| vs gsDesign:",max(abs(r$criticalValues-x$upper$bound)),"\n")
}
# two-sided symmetric convention: gsDesign alpha is one-sided (alpha=.025 -> total .05)
x2 <- gsDesign(k=4,test.type=2,alpha=0.025,beta=0.1,timing=c(.25,.5,.75,1),sfu=sfLDOF)
r2 <- getDesignGroupSequential(kMax=4,alpha=0.05,beta=0.1,sided=2,informationRates=c(.25,.5,.75,1),typeOfDesign="asOF")
cat("\ntwo-sided symmetric, total alpha .05: gsDesign(alpha=.025,test.type=2)",x2$upper$bound,"inflation",max(x2$n.I),"\nrpact sided=2 alpha=.05:",r2$criticalValues,"inflation",r2$inflationFactor,"\n")
