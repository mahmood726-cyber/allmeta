# Local comparator probe: synthetic diagnostic fixture, not a clinical result.
library(meta)
library(netmeta)
library(survival)
rows <- data.frame(study=c("lonely", "trial1", "trial1", "trial2", "trial2"),
                   treatment=c("A", "B", "C", "B", "C"),
                   events=c(20,20,10,22,12), ptime=rep(100,5))
warnings <- character()
pw <- withCallingHandlers(pairwise(treat=treatment,event=events,time=ptime,studlab=study,
                                  data=rows,sm="IRR"),
                          warning=function(w) {warnings <<- c(warnings,conditionMessage(w));invokeRestart("muffleWarning")})
print(pw[,c("studlab","treat1","treat2","TE","seTE")])
fit <- withCallingHandlers(netmeta(TE,seTE,treat1,treat2,studlab,data=pw,reference.group="B"),
                           warning=function(w) {warnings <<- c(warnings,conditionMessage(w));invokeRestart("muffleWarning")})
cat("Warnings from default pairwise + netmeta:\n",paste(warnings,collapse="\n"),"\n")
cat("Fitted study labels:",paste(fit$studlab,collapse=", "),"\n")
stopifnot(!"lonely" %in% fit$studlab)
stopifnot(!any(grepl("lonely",warnings,fixed=TRUE)))
cat("DIAGNOSTIC GAP CONFIRMED: omitted study lonely is not named in default warnings.\n")
cat(R.version.string,"\n")
for (p in c("meta","netmeta","survival")) cat(p,as.character(packageVersion(p)),"\n")
