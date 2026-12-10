# Synthetic input contract probe, not a numerical-agreement claim.
suppressPackageStartupMessages(library(survival))
d <- do.call(rbind,lapply(0:2,function(s) {
 i <- 0:23
 data.frame(study=LETTERS[s+1],treatment=i%%2,event=as.integer((i%/%2)%%3==0),time=1+i+s)
}))
d$event[c(5,8)] <- NA
messages <- character()
fit <- withCallingHandlers(coxph(Surv(time,event) ~ treatment + strata(study),data=d),
 warning=function(w) { messages <<- c(messages,conditionMessage(w)); invokeRestart("muffleWarning") })
stopifnot(nrow(d)==72,fit$n==70,length(fit$na.action)==2,length(messages)==0)
cat("survival",as.character(packageVersion("survival")),"default coxph returned a fit; input rows",nrow(d),"fitted rows",fit$n,"warnings",length(messages),"\n")
cat("Omitted indices are recoverable from fit$na.action:",as.integer(fit$na.action),"\n")
cat("This is not a claim that R cannot audit missingness; explicit na.action=na.fail can refuse it.\n")
