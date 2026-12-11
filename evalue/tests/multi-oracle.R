# Synthetic test inputs; installed EValue is a black-box numerical oracle.
library(EValue)
library(jsonlite)
stopifnot(as.character(packageVersion("EValue")) == "4.1.4")
group <- commandArgs(TRUE)[1]
sets <- list(combined=multi_bias(confounding(),selection("general"),verbose=FALSE),confounding=confounding(),general=selection("general"),selected=selection("selected"),joint=multi_bias(confounding(),selection("selected"),verbose=FALSE))
cases <- list()
add <- function(measure,a,set="combined") {
 result <- tryCatch(suppressMessages(suppressWarnings(do.call(get(paste0("multi_evalues.",measure)),c(list(biases=sets[[set]],verbose=FALSE),a)))),error=function(e) list(error=conditionMessage(e)))
 if(is.matrix(result)) result <- list(point=unname(result[2,1]),lower=unname(result[2,2]),upper=unname(result[2,3]))
 cases[[length(cases)+1]] <<- list(measure=measure,args=a,set=set,expected=result)
}
if(group %in% c("rr","or","hr")) {
 m <- toupper(group)
 for(rare in if(m=="RR") FALSE else c(FALSE,TRUE)) for(est in c(.01,.5,1,1.0001,2,50,1000,0,-1)) add(m,c(list(est=est),if(m!="RR") list(rare=rare)))
 if(m!="RR") add(m,list(est=2))
}
if(group %in% c("ci","true","confounding","general","selected")) {
 ss <- switch(group,confounding=c("confounding","combined"),general=c("general","combined"),selected=c("selected","joint"),"combined")
 for(s in ss) for(m in c("RR","OR","HR")) for(rare in if(m=="RR") FALSE else c(FALSE,TRUE)) {
 aa <- if(group=="true") list(list(est=2,true=1.5,lo=1.7,hi=3),list(est=.5,true=.75,lo=.2,hi=.7),list(est=2,true=3,lo=1.5,hi=2.5),list(est=2,true=2,lo=1,hi=3),list(est=2,true=0),list(est=2,true=-1)) else list(list(est=2,lo=1.5,hi=3),list(est=.5,lo=.2,hi=.8),list(est=1,lo=.8,hi=1.2),list(est=2,hi=3),list(est=.5,lo=.2),list(est=2,lo=.8),list(est=2,lo=0),list(est=2,lo=-1),list(est=2,lo=3),list(est=.5,hi=.4),list(est=50),list(est=0))
 for(a in aa) add(m,c(a,if(m!="RR") list(rare=rare)),s)
 }
}
write_json(list(version=as.character(packageVersion("EValue")),group=group,cases=cases),paste0("evalue/tests/fixtures/multi-",group,".json"),auto_unbox=TRUE,pretty=TRUE,digits=16,na="string")
cat("EValue",as.character(packageVersion("EValue")),group,length(cases),"cases\n")
