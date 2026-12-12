# Black-box public API oracle; no package implementation is copied.
stopifnot(as.character(packageVersion("EValue")) == "4.1.4")
library(EValue)
library(jsonlite)
cases <- list()
add <- function(id, group, spec) {
  result <- tryCatch({
    if(spec$kind == "selection") b <- do.call("selection", as.list(spec$options)) else
      b <- misclassification(spec$type, rare_outcome=spec$rare_outcome, rare_exposure=spec$rare_exposure)
    mb <- multi_bias(b, verbose=FALSE)
    list(n=attr(b,"n"), d=attr(b,"d"), parameters=attr(mb,"parameters"),
         message=attr(b,"message"), defaultJSON=tryCatch(toJSON(b, auto_unbox=TRUE),error=function(e) conditionMessage(e)))
  }, error=function(e) list(error=conditionMessage(e)))
  cases[[length(cases)+1L]] <<- list(id=id, group=group, spec=spec, expected=result)
}
opts <- c("general", "selected", "S = U", "increased risk", "decreased risk")
for(mask in 0:31) {
  o<-opts[as.logical(intToBits(mask)[1:5])]
  group<-if("decreased risk" %in% o) "selection-decreased" else if("increased risk" %in% o) "selection-increased" else "selection-su"
  add(paste0("selection-",mask),group,list(kind="selection",options=as.list(o)))
}
for(type in c("outcome","exposure")) for(ro in c(FALSE,TRUE)) for(re in c(FALSE,TRUE)) {
 add(paste(type,ro,re,sep="-"),paste0("misclassification-",type),list(kind="misclassification",type=type,rare_outcome=ro,rare_exposure=re))
}
out<-list(version=as.character(packageVersion("EValue")),cases=cases)
write_json(out,"evalue/tests/fixtures/b4-oracle.json",auto_unbox=TRUE,pretty=TRUE,null="null",digits=17)
cat("EValue",out$version,";",length(cases),"constructor cases\n")
cat("Default JSON serialization example:",cases[[1]]$expected$defaultJSON,"\n")
