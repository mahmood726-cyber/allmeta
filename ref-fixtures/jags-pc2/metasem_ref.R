## metaSEM (OpenMx) fixed-effects TSSEM on Digman97 (Big Five; pc2, 22 Dec 2026). Reference fixture for a future MASEM page.
suppressMessages({library(metaSEM);library(jsonlite)})
data(Digman97)
set.seed(36)
st1 <- tssem1(Digman97$data, Digman97$n, method="FEM")
pooled <- coef(st1, select="fixed")
cat("Stage 1 OpenMx status:", st1$mx.fit$output$status$code, "\n")
## One-factor-per-trait CFA-style model: Alpha (A, ES, C -> alpha; use first-order two-factor model from the metaSEM manual)
model <- "Alpha =~ A+C+ES
          Beta =~ E+I
          Alpha ~~ Beta"
RAM <- lavaan2RAM(model, obs.variables=c("A","C","ES","E","I"))
st2 <- tssem2(st1, Amatrix=RAM$A, Smatrix=RAM$S, Fmatrix=RAM$F, diag.constraints=TRUE, intervals.type="z")
sm <- summary(st2)
cat("Stage 2 chi2:", sm$stat["Chi-square of target model","Value"], " df:", sm$stat["DF of target model","Value"], "\n")
out <- list(meta=list(metaSEM=as.character(packageVersion("metaSEM")),OpenMx=as.character(packageVersion("OpenMx")),R=R.version.string,seed=36,model=model),
  k=length(Digman97$n), N_total=sum(Digman97$n), stage1_pooled=as.numeric(pooled), stage1_names=names(pooled),
  stage1_status=st1$mx.fit$output$status$code,
  stage2=list(coef=sm$coefficients[,c("Estimate","Std.Error")] |> as.data.frame() |> (\(d) { d$name<-rownames(d); d })(),
              chisq=unname(sm$stat["Chi-square of target model","Value"]), df=unname(sm$stat["DF of target model","Value"])))
write_json(out,"metasem_ref.json",digits=12,auto_unbox=TRUE,dataframe="rows"); cat("done\n")
