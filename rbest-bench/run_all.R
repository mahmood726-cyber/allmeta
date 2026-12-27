options(warn=1)
suppressMessages(library(RBesT))
cat("RBesT", as.character(packageVersion("RBesT")), R.version.string, "\n")
args <- commandArgs(TRUE); dir <- if (length(args)) args[1] else "rbest-bench/rows"
for (f in sort(list.files(dir, "\\.R$", full.names=TRUE))) {
  cat("\n===== ", sub("\\.R$","",basename(f)), " =====\n", sep="")
  tryCatch(withCallingHandlers(source(f, echo=TRUE, max.deparse.length=Inf, local=new.env()),
    warning=function(w){cat("WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")}),
    error=function(e) cat("ERROR:", conditionMessage(e), "\n"))
}
