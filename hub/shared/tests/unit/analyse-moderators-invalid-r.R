# Synthetic review regression fixture, not research data.
# Rscript --vanilla analyse-moderators-invalid-r.R output.json
suppressPackageStartupMessages(library(metafor))
suppressPackageStartupMessages(library(jsonlite))
yi <- c(.1,.3,.2,.8,.5,.9)
vi <- c(.01,.04,.01,.09,.02,.03)
moderator <- c("1","2","3","oops","5","6")
x <- suppressWarnings(as.numeric(moderator))
keep <- is.finite(x)
fit <- rma(yi[keep], vi[keep], mods=~x[keep], method="REML", test="knha",
           control=list(threshold=1e-10, maxiter=10000))
out <- list(source="Synthetic review fixture; non-numeric row 4 excluded before metafor fit",
            R=R.version.string, metafor=as.character(packageVersion("metafor")),
            yi=yi, vi=vi, moderator=moderator, category=c("a","a","a","b","b","b"),
            excludedRows=which(!keep), k=fit$k, slope=unname(coef(fit)[2]),
            tau2=fit$tau2, QM=fit$QM, R2=fit$R2)
writeLines(toJSON(out,auto_unbox=TRUE,digits=16,pretty=TRUE),commandArgs(TRUE)[1],useBytes=TRUE)
