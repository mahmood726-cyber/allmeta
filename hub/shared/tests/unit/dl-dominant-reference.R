# Reproduce offline with R 4.6.0 / metafor 5.2-1.
options(digits=17)
library(metafor)
y <- c(0,10); se <- c(1e-10,1); v <- c(1e-20,1)
exact <- max(0, (diff(y)^2-sum(se^2))/2)
fitV <- sapply(c("DL","PM","REML"), function(m) rma(yi=y,vi=v,method=m)$tau2)
fitSE <- sapply(c("DL","PM","REML"), function(m) rma(yi=y,sei=se,method=m)$tau2)
# Raw R DL is unstable too: literal vi gives 74; sei gives about 25.003.
# Both PM and REML corroborate the exact two-study identity for both spellings.
stopifnot(all(abs(fitV[c("PM","REML")]-exact)<1e-6),all(abs(fitSE[c("PM","REML")]-exact)<1e-6))
w <- 1/v; W <- sum(w); mu <- sum(w*y)/W
C <- 2*w[1]*(w[2]/W); Q <- sum(w*(y-mu)^2); df <- length(y)-1
cat(sprintf('{"R":"%s","metafor":"%s","tau2":%.17g,"scale":%.17g,"Q":%.17g,"df":%d,"rawRDL_literalV":%.17g,"rawRDL_fromSE":%.17g,"PM_literalV":%.17g,"REML_literalV":%.17g,"PM_fromSE":%.17g,"REML_fromSE":%.17g}\n',
 R.version.string,as.character(packageVersion("metafor")),exact,C,Q,df,fitV["DL"],fitSE["DL"],fitV["PM"],fitV["REML"],fitSE["PM"],fitSE["REML"]))
