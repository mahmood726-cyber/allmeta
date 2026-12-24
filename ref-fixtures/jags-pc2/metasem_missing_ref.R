## metaSEM FEM TSSEM with missing variables: Digman97 with variables masked in three studies. Writes metasem_missing_ref.json
suppressMessages({library(metaSEM);library(jsonlite)}); data(Digman97)
d <- Digman97$data; mask <- list(`3`=c(4,5), `7`=c(4,5), `5`=3)
for (k in names(mask)) { i<-as.integer(k); d[[i]][mask[[k]],] <- NA; d[[i]][,mask[[k]]] <- NA }
st1 <- tssem1(d, Digman97$n, method="FEM")
model <- "Alpha =~ A+C+ES
          Beta =~ E+I
          Alpha ~~ Beta"
RAM <- lavaan2RAM(model, obs.variables=c("A","C","ES","E","I"))
st2 <- tssem2(st1, Amatrix=RAM$A, Smatrix=RAM$S, Fmatrix=RAM$F, diag.constraints=TRUE, intervals.type="z")
sm <- summary(st2)
out <- list(meta=list(metaSEM=as.character(packageVersion("metaSEM")),mask=mask), pooled=as.numeric(coef(st1,select="fixed")), stage1_chisq=unname(summary(st1)$stat["Chi-square of target model","Value"]), stage1_df=unname(summary(st1)$stat["DF of target model","Value"]),
 stage2=list(coef=data.frame(name=rownames(sm$coefficients),Estimate=sm$coefficients[,"Estimate"],Std.Error=sm$coefficients[,"Std.Error"]),chisq=unname(sm$stat["Chi-square of target model","Value"]),df=unname(sm$stat["DF of target model","Value"])))
write_json(out,"metasem_missing_ref.json",digits=12,auto_unbox=TRUE,dataframe="rows")
cat("stage1 chisq/df",out$stage1_chisq,out$stage1_df,"stage2",out$stage2$chisq,out$stage2$df,"\n")
