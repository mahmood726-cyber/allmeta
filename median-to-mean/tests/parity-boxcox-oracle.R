# Local oracle only; no installation or network. Fixed seed records stochastic fallbacks.
stopifnot(as.character(packageVersion("estmeansd")) == "1.0.1")
stopifnot(as.character(packageVersion("metaBLUE")) == "1.0.0")
cases <- list(
 list(id="s1", min.val=2, med.val=4, max.val=9, n=100),
 list(id="s2", q1.val=3, med.val=4, q3.val=6, n=50),
 list(id="s3", min.val=2.1,q1.val=3.5,med.val=4.8,q3.val=6.1,max.val=9.9,n=50),
 list(id="log", q1.val=2, med.val=4,q3.val=8,n=100),
 list(id="symmetric", q1.val=3,med.val=4,q3.val=5,n=100),
 list(id="low", q1.val=0.1,med.val=0.2,q3.val=0.3,n=50),
 list(id="negative",q1.val=-2,med.val=1,q3.val=3,n=50),
 list(id="alltie",q1.val=4,med.val=4,q3.val=4,n=50),
 list(id="tiny-n",q1.val=3,med.val=4,q3.val=5,n=2),
 list(id="fraction-n",q1.val=3,med.val=4,q3.val=5,n=10.5),
 list(id="zero-n",q1.val=3,med.val=4,q3.val=5,n=0),
 list(id="zero", q1.val=0,med.val=4,q3.val=5,n=100),
 list(id="tie", q1.val=4,med.val=4,q3.val=5,n=100),
 list(id="reverse",q1.val=5,med.val=4,q3.val=3,n=100)
)
# Numerical test vectors, not clinical observations. Deterministic grids exercise units and sample sizes.
for (n in c(3,7,30,101,1000,1e6)) for (k in seq_len(3)) {
 x <- c(1,2,3,5,12) * c(0.02,1,100)[k]
 for (scenario in c("S1","S2","S3")) {
 z <- list(id=paste(scenario,n,k,sep="-"), med.val=x[3],n=n)
 if (scenario!="S2") { z$min.val<-x[1]; z$max.val<-x[5] }
 if (scenario!="S1") { z$q1.val<-x[2]; z$q3.val<-x[4] }
 cases[[length(cases)+1]] <- z
 }
}
for (lambda in c(0.001,0.005,0.01,0.02,0.5,2,2.9)) {
 x <- (1+lambda*c(1,2,3))^(1/lambda)
 cases[[length(cases)+1]] <- list(id=paste0("lambda-",lambda),q1.val=x[1],med.val=x[2],q3.val=x[3],n=80)
}
out <- lapply(cases, function(x) {
 id <- x$id; x$id <- NULL; set.seed(156)
 result <- tryCatch(do.call(estmeansd::bc.mean.sd,c(x,list(avoid.mc=TRUE))),error=function(e) list(error=conditionMessage(e)))
 if (!is.null(result$bc.norm.rvs)) { result$used.mc <- length(result$bc.norm.rvs)>1; result$bc.norm.rvs <- NULL }
 list(id=id,input=x,result=unclass(result))
})
cat(jsonlite::toJSON(out,auto_unbox=TRUE,digits=17,pretty=TRUE,na="null"))
