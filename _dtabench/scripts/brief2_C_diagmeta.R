source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
suppressPackageStartupMessages(library(diagmeta))
data(Schneider2017, package="diagmeta"); S <- Schneider2017
cat("== C1\n"); s13 <- S[grepl("Schneider", S$author) & S$year==2013,]; print(unique(S[grepl("Schneider",S$author),c("author","year")]))
s13$N1 <- s13$tpos+s13$fneg; s13$N0 <- s13$fpos+s13$tneg; print(s13[,c("author","year","cutpoint","tpos","fneg","N1","fpos","tneg","N0")]); print(table(s13$N1)); 
cat("== C2\n")
fd <- function(dd) diagmeta(tpos,fpos,tneg,fneg,cutpoint,studlab=paste(author,year),data=dd,model="CICS",silent=TRUE)
set.seed(1); ids <- unique(S$study_id); sub <- S[S$study_id %in% ids[1:10],]
f0 <- fd(sub); sub2 <- sub; sub2$cutpoint <- sub2$cutpoint+100000; f1 <- try_(fd(sub2))
rc <- function(f) { l <- f$result.lmer; c(REMLcrit=lme4::getME(l,"devcomp")$cmp[["REML"]], dev=deviance(l), logLik=as.numeric(logLik(l)), AIC=f$AIC) }
print(rbind(unshifted=rc(f0), shifted=if(is_err(f1)) NA else rc(f1))); if(is_err(f1)) print(unclass(f1))
cat("optcut", f0$optcut, if(!is_err(f1)) f1$optcut-100000, "\n")
f0n <- diagmeta(tpos,fpos,tneg,fneg,cutpoint,studlab=paste(author,year),data=sub,model="CICS",distr="normal",silent=TRUE); s3<-sub2; f1n <- try_(diagmeta(tpos,fpos,tneg,fneg,cutpoint,studlab=paste(author,year),data=s3,model="CICS",distr="normal",silent=TRUE))
print(rbind(normal_unshifted=rc(f0n), normal_shifted=if(is_err(f1n)) NA else rc(f1n)))
cat("== C3\n"); cat(readLines("F:/claude-temp/dtabench/src/diagmeta/R/diagmeta.R")[362:371], sep="\n")
