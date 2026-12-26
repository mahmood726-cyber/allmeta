args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args)==1)
root <- args[[1]]
source(file.path(root,"R","common.R"))
source(file.path(root,"R","frequentist_engine.R"))
cat(readLines(file.path(root,"DESCRIPTION"))[1:4],sep="\n")
cat("Source MD5:\n"); print(tools::md5sum(file.path(root,"R",c("common.R","frequentist_engine.R"))))
dat <- data.frame(study=paste0("trial-",1:8),yi=c(.1,.3,.2,.5,.4,.7,.6,.8),vi=rep(.04,8),x=1:8)
dat$x[2] <- NA_real_
messages <- character()
result <- tryCatch(withCallingHandlers(fit_transport_engine(dat,data.frame(label="target",x=4),"x"), warning=function(w){messages <<- c(messages,conditionMessage(w));invokeRestart("muffleWarning")}),error=function(e)conditionMessage(e))
cat("Default missing-modifier diagnostic:\n",paste(messages,collapse="\n"),"\n",if(is.character(result)) result else "returned result", "\n")
stopifnot(!grepl("trial-2|study 2|row 2",paste(c(messages,if(is.character(result)) result),collapse=" ")))
cat("CHECK: default diagnostic does not identify row 2\n")
