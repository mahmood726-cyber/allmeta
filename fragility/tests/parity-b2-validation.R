# Black-box option/refusal checks, no implementation inspection.
.libPaths(c(strsplit(Sys.getenv('R_LIBS'), ';', fixed=TRUE)[[1]], .libPaths()))
source('fragility/tests/parity-b2-oracle.R',local=TRUE) # run with argument F49 to bound regeneration
variants <- list(badTest=list(test='bad'),negativeAdd=list(add=-.1),zeroAdd=list(add=0),negativeTau=list(tau2=-.1),badTo=list(to='bad'))
cases <- list()
for(id in names(variants)) {
 v <- variants[[id]]
 f <- tryCatch(do.call(fragility::frag.ma,c(as.list(base),v)),error=function(e)list(error=conditionMessage(e)))
 cases[[length(cases)+1]] <- list(id=id,studies=base,options=v,error=f$error,FI=f$FI,pval=f$pval.ori)
}
f <- fragility::frag.ma(e1=base$e1,n1=base$n1,e0=base$e0,n0=base$n0)
jsonlite::write_json(list(cases=cases,defaultRFields=names(f)), 'fragility/tests/fixtures/b2-validation.json',digits=17,auto_unbox=TRUE,null='null',pretty=TRUE)
print(cases)
