## metaSEM random-effects TSSEM (RE.type Diag, acov weighted) on Digman97. Writes metasem_rem_ref.json
suppressMessages({library(metaSEM);library(jsonlite)}); data(Digman97)
st1 <- tssem1(Digman97$data, Digman97$n, method="REM", RE.type="Diag", acov="weighted")
cf <- coef(st1, select="all"); cat(names(cf),sep=" | "); cat("\n")
model <- "Alpha =~ A+C+ES
          Beta =~ E+I
          Alpha ~~ Beta"
RAM <- lavaan2RAM(model, obs.variables=c("A","C","ES","E","I"))
st2 <- tssem2(st1, Amatrix=RAM$A, Smatrix=RAM$S, Fmatrix=RAM$F, diag.constraints=TRUE, intervals.type="z")
sm <- summary(st2)
V1 <- asyCov(Digman97$data[[1]], Digman97$n[1], cor.analysis=TRUE, acov="weighted")
out <- list(meta=list(metaSEM=as.character(packageVersion("metaSEM")),call='tssem1(method="REM", RE.type="Diag", acov="weighted")'),
  names=names(cf), est=as.numeric(cf), pooled=as.numeric(coef(st1,select="fixed")), tau2=as.numeric(cf[11:20]),
  V1=unname(V1), m2ll=st1$mx.fit$output$Minus2LogLikelihood,
  stage2=list(coef=data.frame(name=rownames(sm$coefficients),Estimate=sm$coefficients[,"Estimate"],Std.Error=sm$coefficients[,"Std.Error"]),chisq=unname(sm$stat["Chi-square of target model","Value"]),df=unname(sm$stat["DF of target model","Value"])))
write_json(out,"metasem_rem_ref.json",digits=12,auto_unbox=TRUE,dataframe="rows")
cat("tau2:",out$tau2,"\n stage2 chisq",out$stage2$chisq,"\n"); print(round(out$pooled,4))
