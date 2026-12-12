# Synthetic numerical verification inputs, never research observations.
stopifnot(as.character(packageVersion("EValue")) == "4.1.4")
library(EValue)
library(jsonlite)
cases <- list()
add <- function(group, fun, args) {
  result <- tryCatch(suppressMessages(suppressWarnings(do.call(get(fun), args))), error=function(e) list(error=conditionMessage(e)))
  if (is.matrix(result)) result <- list(point=unname(result[2,1]), lower=unname(result[2,2]), upper=unname(result[2,3]))
  cases[[length(cases)+1]] <<- list(group=group, fun=fun, args=args, expected=result)
}
for (m in c("RR", "OR", "HR")) {
 for (rare in if (m == "RR") FALSE else c(FALSE, TRUE)) {
  extra <- if (m == "RR") list() else list(rare=rare)
  for (a in list(list(est=2,lo=1.5),list(est=2,hi=3),list(est=.5,hi=.8),list(est=.5,lo=.2),list(est=1,lo=.8),list(est=2,lo=1.6,true=1.5),list(est=2,lo=3),list(est=.5,hi=.4)))
   add("one-sided",paste0("evalues.",m),c(a,extra))
  for (a in list(list(est=.5,lo=0,hi=.8),list(est=2,lo=0,hi=3),list(est=.5,lo=0),list(est=.5,lo=-.1,hi=.8)))
   add("zero-limit",paste0("evalues.",m),c(a,extra))
 }
}
for (alpha in c(.01,.1,.2,.5)) for (a in list(list(n11=40,n10=60,n01=20,n00=80),list(n11=80,n10=20,n01=20,n00=80,true=.1),list(n11=21,n10=79,n01=20,n00=80)))
 add("rd-alpha","evalues.RD",c(a,list(alpha=alpha)))
for (grid in c(.001,.01,.2)) add("rd-grid","evalues.RD",list(n11=80,n10=20,n01=20,n00=80,grid=grid))
for (alpha in c(.01,.05,.1,.5,0,1)) for (a in list(list(n11=40,n10=60,n01=20,n00=80),list(n11=10.5,n10=90,n01=20,n00=80),list(n11=0,n10=100,n01=20,n00=80),list(n11=40,n10=60,n01=0,n00=100)))
 add("counts-rr","twoXtwoRR",c(a,list(alpha=alpha)))
for (alpha in c(-.1,1.5,2,2.1)) add("counts-rr","twoXtwoRR",list(n11=40,n10=60,n01=20,n00=80,alpha=alpha))
for (n11 in c(-1,0)) add("counts-rr","twoXtwoRR",list(n11=n11,n10=0,n01=20,n00=80))
for (alpha in c(-.1,2.1)) add("rd-alpha","evalues.RD",list(n11=40,n10=60,n01=20,n00=80,alpha=alpha))
write_json(list(version=as.character(packageVersion("EValue")),cases=cases),"evalue/tests/fixtures/parity-oracle.json",auto_unbox=TRUE,digits=17,na="string",pretty=TRUE)
cat("EValue",as.character(packageVersion("EValue")),"cases",length(cases),"\n")
print(twoXtwoRR(40,60,20,80))
print(evalues.RD(40,60,20,80,alpha=.1))
