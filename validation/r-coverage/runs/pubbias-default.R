# Recreate the recorded default trim-and-fill fits and their augmented inputs.
args <- commandArgs(TRUE)
suppressPackageStartupMessages(library(metafor))
suppressPackageStartupMessages(library(jsonlite))
cases <- fromJSON(file.path(args[1], 'inputs.json'), simplifyVector=FALSE)$cases
out <- list()
for (c in cases) if (c$id %in% c('ordinary', 'zero_cell')) {
  y <- unlist(c$y); v <- unlist(c$v)
  if (!is.null(c$rows)) {
    a <- do.call(rbind, lapply(c$rows, unlist))
    e <- escalc(measure='OR', ai=a[,1], bi=a[,2]-a[,1], ci=a[,3], di=a[,4]-a[,3],
                add=.5, to='only0', drop00=TRUE)
    y <- e$yi; v <- e$vi
  }
  f <- trimfill(rma(y, vi=v, method='REML'))
  out[[c$id]] <- list(default_R=list(mu=unname(coef(f)[1]), se=unname(f$se),
                                    tau2=f$tau2, k0=f$k0),
                      augmented_y=f$yi, augmented_v=f$vi)
}
write_json(out, file.path(args[1], 'pubbias-default-and-augmented.json'),
           auto_unbox=TRUE, pretty=TRUE, digits=17, na='string', null='null')
