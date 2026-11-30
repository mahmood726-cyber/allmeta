# Observe primitives passed by the default metafor plot, without a browser.
suppressPackageStartupMessages(library(metafor))
stopifnot(as.character(packageVersion('metafor'))=='5.2.1')
g <- gosh(rma(rep(c(-.7,.1,.9,-.2),5),rep(c(.04,.09,.16,.0625),5),method='FE'),subsets=10000,seed=42,progbar=FALSE)
observed <- integer()
trace('plot.xy',where=asNamespace('graphics'),tracer=quote({observed <<- c(observed,length(xy$x))}),print=FALSE)
pdf('_cx/p31-r-default-plot.pdf')
plot(g)
dev.off()
untrace('plot.xy',where=asNamespace('graphics'))
stopifnot(10000 %in% observed)
jsonlite::write_json(list(version=as.character(packageVersion('metafor')),fits=nrow(g$res),plotXYLengths=observed),
 'gosh/tests/fixtures/p31-advantage.json',pretty=TRUE,auto_unbox=TRUE)
cat('Default plot passes one point per fit:',paste(observed,collapse=','),'\n')
