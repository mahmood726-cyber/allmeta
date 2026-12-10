suppressPackageStartupMessages(library(metafor))
stopifnot(as.character(packageVersion('metafor'))=='5.2.1')
cat('R',as.character(getRversion()),'metafor',as.character(packageVersion('metafor')),'\n')
g <- gosh(rma(c(-.7,.1,.9,-.2),c(.04,.09,.16,.0625),method='DL'),progbar=FALSE)
.borders <- list(); .widths <- list()
trace('rect',where=asNamespace('graphics'),tracer=quote({.borders[[length(.borders)+1]] <<- border}),print=FALSE)
trace('lines.default',where=asNamespace('graphics'),tracer=quote({.widths[[length(.widths)+1]] <<- list(...)$lwd}),print=FALSE)
cases <- list()
for(width in list(2,c(0,3.5),c(-1,.25),c(1,0))) for(border in list(c('#123456','#abcdef'),c(NA,NA))) {
 .borders <- list(); .widths <- list()
 pdf(tempfile(fileext='.pdf'))
 plot(g,out=1,border=border,lwd=width)
 dev.off()
 cases[[length(cases)+1]] <- list(width=width,border=ifelse(is.na(border),'none',border),
   borders=lapply(.borders,function(b) ifelse(is.na(b),'none',b)),widths=unlist(.widths))
}
untrace('rect',where=asNamespace('graphics'));untrace('lines.default',where=asNamespace('graphics'))
jsonlite::write_json(list(version=as.character(packageVersion('metafor')),cases=cases),
 'gosh/tests/fixtures/p33-style.json',digits=17,auto_unbox=TRUE,pretty=TRUE)
cat('Captured border and density lwd from',length(cases),'plot.gosh.rma calls.\n')
