## metaSEM REM TSSEM with the same masked Digman97 as metasem_missing_ref.R. Writes metasem_rem_missing_ref.json
suppressMessages({library(metaSEM);library(jsonlite)}); data(Digman97)
d <- Digman97$data; mask <- list(`3`=c(4,5), `7`=c(4,5), `5`=3)
for (k in names(mask)) { i<-as.integer(k); d[[i]][mask[[k]],] <- NA; d[[i]][,mask[[k]]] <- NA }
st1 <- tssem1(d, Digman97$n, method="REM", RE.type="Diag", acov="weighted"); cf <- coef(st1, select="all")
model <- "Alpha =~ A+C+ES
          Beta =~ E+I
          Alpha ~~ Beta"
RAM <- lavaan2RAM(model, obs.variables=c("A","C","ES","E","I"))
st2 <- tssem2(st1, Amatrix=RAM$A, Smatrix=RAM$S, Fmatrix=RAM$F, diag.constraints=TRUE, intervals.type="z"); sm <- summary(st2)
out <- list(est=as.numeric(cf), stage2=list(chisq=unname(sm$stat["Chi-square of target model","Value"]), df=unname(sm$stat["DF of target model","Value"]), coef=data.frame(name=rownames(sm$coefficients),Estimate=sm$coefficients[,"Estimate"])))
write_json(out,"metasem_rem_missing_ref.json",digits=12,auto_unbox=TRUE,dataframe="rows"); cat("chisq",out$stage2$chisq,"\n"); print(round(out$est,4))
