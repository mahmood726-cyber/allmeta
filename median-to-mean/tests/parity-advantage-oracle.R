stopifnot(as.character(packageVersion("metaBLUE"))=="1.0.0")
probe <- function(X) tryCatch({x<-metaBLUE::BLUE_s(X,50,"S2");list(error=FALSE,finite=all(is.finite(unlist(x))))},error=function(e)list(error=TRUE,message=conditionMessage(e)))
cat(jsonlite::toJSON(list(version=as.character(packageVersion("metaBLUE")),exports=getNamespaceExports("metaBLUE"),nonfinite=probe(c(3,NaN,6))),auto_unbox=TRUE,pretty=TRUE))
