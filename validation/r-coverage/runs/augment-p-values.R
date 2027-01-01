library(jsonlite)
dir<-Sys.getenv('R_COVERAGE_RAW_DIR', 'validation/r-coverage/runs');x<-fromJSON(file.path(dir,'r-output.json'),simplifyVector=FALSE)
addp<-function(r){if(is.numeric(r$Q)&&is.numeric(r$k)&&r$k>1)r$p_Q<-pchisq(r$Q,r$k-1,lower.tail=FALSE);r}
x<-lapply(x,function(z){z$raw$result<-addp(z$raw$result);z$scaled$result<-addp(z$scaled$result);if(!is.null(z$formula))z$formula<-addp(z$formula);if(!is.null(z$formula_floor))z$formula_floor<-addp(z$formula_floor);z})
write_json(x,file.path(dir,'r-output.json'),auto_unbox=TRUE,pretty=TRUE,digits=17,na='string',null='null')