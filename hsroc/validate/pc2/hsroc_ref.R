## pc2: page's bivariate engine vs HSROC 2.1.9 (Rutter-Gatsonis Gibbs sampler) and mada::reitsma. Usage: Rscript hsroc_ref.R
## NOTE: this script wrote hsroc_ref.json (raw chain files, 900 KB, not committed). hsroc_summary.json was extracted from the "Summary for N = 40000 .txt" lines in it (S overall / C overall / THETA / LAMBDA / beta / sigma rows). Its mada block used the wrong coefficient index and was replaced by mada_ref.R.
suppressMessages({library(HSROC);library(mada);library(jsonlite)})
sets <- list(tiny=read.csv("../../tests/fixtures/hsroc-tiny.csv"), AuditC={data("AuditC",package="mada",envir=environment()); AuditC[,c("TP","FP","FN","TN")]})
out <- list(meta=list(R=R.version.string,HSROC=as.character(packageVersion("HSROC")),mada=as.character(packageVersion("mada"))))
for (nm in names(sets)) {
  d <- sets[[nm]]; dat <- as.matrix(d[,c("TP","FP","FN","TN")]); storage.mode(dat) <- "integer"
  td <- file.path(tempdir(),nm); dir.create(td,showWarnings=FALSE)
  set.seed(36); owd <- setwd(td)
  invisible(capture.output(HSROC(data=dat, iter.num=60000, path=td, refresh=100000)))
  invisible(capture.output(HSROCSummary(data=dat, burn_in=10000, iter.keep=50000, point_estimate="mean", summary.path=td, chain=td, print_plot=FALSE)))
  files <- list.files(td); cat(nm, "files:", paste(files,collapse=","), "\n")
  sm <- list(); for (f in files[grepl("summary|Summary|\\.txt$",files) & !grepl("^(PI|iter|model)",files)]) sm[[f]] <- tryCatch(readLines(file.path(td,f)),error=function(e)NA)
  setwd(owd)
  fit <- reitsma(d, correction.control="single")
  cf <- coef(fit); sm_f <- summary(fit)
  out[[nm]] <- list(k=nrow(d), HSROC=sm,
     mada=list(muSe=unname(cf[1]), muFPR=unname(cf[3]), se=sm_f$coefficients[,"Std. Error"][c(1,3)] , sens=plogis(unname(cf[1])), spec=1-plogis(unname(cf[3])),
               tau=fit$Psi[c(1,4)], rho=cov2cor(fit$Psi)[1,2], AUC=unlist(AUC(fit))[1]))
}
write_json(out,"hsroc_ref.json",digits=12,auto_unbox=TRUE,na="string",force=TRUE); cat("done\n")
