# Multi-dose zero-case categories with Hamling covariance (bundle B2, B15). The p02-zero-cases fixture
# has one non-reference dose per study, so its 1x1 covariance never exercises the reconstruction; here
# real dosresmeta datasets get zero-case non-reference categories in studies with 3-5 doses.
# Run from the worktree root: Rscript hub/shared/tests/unit/dose-response-b2-zero-cases-multidose-reference.R
suppressPackageStartupMessages(library(dosresmeta)); library(jsonlite)
data(alcohol_cvd, package = "dosresmeta"); data(alcohol_crc, package = "dosresmeta")
mk <- function(d, zero_rows) { d$cases[zero_rows] <- 0; d }
cvd <- alcohol_cvd; cvd$type <- as.character(cvd$type)
crc <- alcohol_crc; crc$type <- as.character(crc$type); crc$n <- crc$peryears; crc$id <- as.character(crc$id)
sets <- list(
 cvd_z1 = mk(cvd, which(cvd$id==1 & cvd$dose==27)),
 cvd_z2 = mk(cvd, c(which(cvd$id==2 & cvd$dose>40), which(cvd$id==5 & cvd$dose==18))),
 crc_z1 = mk(crc, which(crc$id==crc$id[1] & crc$se>0)[2])
)
res <- list()
for (nm in names(sets)) { d <- sets[[nm]]
 for (model in c("linear","quadratic","rcs3")) for (proc in c("2stage","1stage")) for (method in c("reml","ml","fixed")) {
  fo <- switch(model, linear=logrr~dose, quadratic=logrr~dose+I(dose^2), rcs3=logrr~rms::rcs(dose, quantile(d$dose,c(.1,.5,.9))))
  fit <- tryCatch(dosresmeta(fo, id=id, type=type, se=se, cases=cases, n=n, data=d, covariance="h", proc=proc, method=method), error=identity)
  ok <- !inherits(fit,"error")
  res[[length(res)+1]] <- list(set=nm, model=model, proc=proc, method=method, ok=ok,
    knots=if(model=="rcs3") unname(quantile(d$dose,c(.1,.5,.9))) else NULL,
    coef=if(ok) unname(coef(fit)) else NULL, vcov=if(ok) unname(vcov(fit)) else NULL,
    Psi=if(ok && method!="fixed") unname(fit$Psi) else NULL,
    error=if(!ok) conditionMessage(fit) else NULL)
 }}
write_json(list(R = R.version.string, dosresmeta = as.character(packageVersion("dosresmeta")), sets=lapply(sets, function(d) d[,c("id","type","dose","cases","n","logrr","se")]), fits=res), "hub/shared/tests/unit/dose-response-b2-zero-cases-multidose-reference.json", auto_unbox=TRUE, digits=NA, null="null", na="null")
for (r in res) cat(r$set, r$model, r$proc, r$method, r$ok, r$coef, r$error, "\n")
