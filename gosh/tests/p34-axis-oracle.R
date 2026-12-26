# Synthetic software fixture. Run from repository root; no network.
suppressPackageStartupMessages(library(metafor))
stopifnot(as.character(packageVersion('metafor')) == '5.2.1')
cat('R', as.character(getRversion()), 'metafor', as.character(packageVersion('metafor')), '\n')
g <- gosh(rma(c(-.7,.1,.9,-.2), vi=c(.04,.09,.16,.0625), method='DL'), progbar=FALSE)
captured <- NULL
trace('plot.default', where=asNamespace('graphics'), print=FALSE,
      tracer=quote(captured <<- list(x=as.character(xlab), y=as.character(ylab))))
pdf(tempfile(fileext='.pdf'))
strings <- function(x) {
 if(is.character(x)) return(x)
 if(is.call(x) || is.pairlist(x) || is.expression(x)) return(unlist(lapply(as.list(x),strings)))
 character()
}
measures <- sort(unique(c('GEN', strings(body(metafor:::.setlab)))))
measures <- measures[grepl('^[A-Z][A-Z0-9]*$', measures) & measures != 'FALSE']
# Exclude display abbreviations (e.g. SD), which are not measure codes.
measures <- measures[vapply(measures, function(m) m == 'GEN' ||
 metafor:::.setlab(m,'FALSE','FALSE',2) != 'Overall Estimate', logical(1))]
cases <- list(); catalog <- list()
for(m in measures) {
 g$measure <- m
 plot(g, xhist=FALSE, yhist=FALSE)
 catalog[[m]] <- captured$x
 cases[[length(cases)+1]] <- list(measure=m, het='I2', expected=captured)
}
for(h in c('QE','I2','I^2','H2','H^2','tau2','tau^2','tau')) {
 g$measure <- 'GEN'; plot(g, het=h, xhist=FALSE, yhist=FALSE)
 cases[[length(cases)+1]] <- list(measure='GEN',het=h,expected=captured)
}
for(labels in list(c('Custom x','Custom y'),c('',''),c('<script>&"','two\nlines'),c('0','1'))) {
 plot(g,labels=labels,xhist=FALSE,yhist=FALSE)
 cases[[length(cases)+1]] <- list(measure='GEN',het='I2',labels=labels,expected=captured)
}
errors <- list()
for(h in c('bad','', 'tau3')) errors[[length(errors)+1]] <- list(het=h,
 message=tryCatch({plot(g,het=h,xhist=FALSE,yhist=FALSE); NA_character_}, error=function(e)conditionMessage(e)))
dev.off(); untrace('plot.default', where=asNamespace('graphics'))
jsonlite::write_json(list(version=as.character(packageVersion('metafor')),catalog=catalog,cases=cases,errors=errors,
 rows=g$res), 'gosh/tests/fixtures/p34-axis.json',auto_unbox=TRUE,pretty=TRUE,digits=17)
cat('Executed plot.gosh.rma for',length(cases),'label cases and',length(errors),'refusals.\n')
cat('R default plot is a static graphic; changing input data does not invalidate an earlier plot.\n')
