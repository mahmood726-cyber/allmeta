# Synthetic verification inputs; EValue is used only as a black-box oracle.
stopifnot(as.character(packageVersion("EValue")) == "4.1.4")
library(EValue)
library(jsonlite)
cases <- list()
add <- function(group, measure, a) {
  messages <- character()
  result <- tryCatch(withCallingHandlers(do.call(get(paste0("svalues.",measure)),a),
    message=function(m) { messages <<- c(messages,conditionMessage(m)); invokeRestart("muffleMessage") },
    warning=function(w) invokeRestart("muffleWarning")),error=function(e) list(error=conditionMessage(e)))
  if (is.matrix(result)) result <- list(point=unname(result[2,1]),lower=unname(result[2,2]),upper=unname(result[2,3]))
  cases[[length(cases)+1]] <<- list(group=group,measure=measure,args=a,expected=result,messages=messages)
}
for (m in c("RR","OR","HR")) for (rare in if(m=="RR") FALSE else c(FALSE,TRUE)) {
 extra <- if(m=="RR") list() else list(rare=rare)
 for(a in list(list(est=2,lo=1.5,hi=3),list(est=.5,lo=.2,hi=.8),list(est=1,lo=.8,hi=1.2),list(est=2,hi=3),list(est=.5,lo=.2),list(est=2,lo=.8),list(est=0),list(est=2,lo=0),list(est=-1),list(est=2,lo=3),list(est=.5,hi=.4),list(est=2,lo=-1))) add(tolower(m),m,c(a,extra))
 if(m!="RR") add(tolower(m),m,list(est=2))
}
for (g in c("sel-pop","s-eq-u","risk-inc","risk-dec","true")) {
 for (m in c("RR","OR","HR")) for (est in c(.5,1,2,73.1)) {
  a <- list(est=est,lo=est*.7,hi=est*1.3)
  if(m!="RR") a$rare <- FALSE
  if(g=="true") a$true <- 1.5 else a[[switch(g,"sel-pop"="sel_pop","s-eq-u"="S_eq_U","risk-inc"="risk_inc","risk-dec"="risk_dec")]] <- TRUE
  add(g,m,a)
 }
}
for (s in c(FALSE,TRUE)) for(u in c(FALSE,TRUE)) for(i in c(FALSE,TRUE)) for(d in c(FALSE,TRUE)) add("risk-dec","RR",list(est=2,lo=1.5,sel_pop=s,S_eq_U=u,risk_inc=i,risk_dec=d))
for(t in c(0,-1,.5,2,4)) add("true","RR",list(est=2,lo=1.5,hi=3,true=t))
write_json(list(version=as.character(packageVersion("EValue")),cases=cases),"evalue/tests/fixtures/selection-oracle.json",auto_unbox=TRUE,digits=17,na="string",pretty=TRUE)
cat("EValue",as.character(packageVersion("EValue")),"cases",length(cases),"\n")
