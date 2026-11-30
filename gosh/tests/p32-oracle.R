# Synthetic software fixtures; run from the repository root, no network.
suppressPackageStartupMessages(library(metafor))
stopifnot(as.character(packageVersion('metafor')) == '5.2.1')
cat('R', as.character(getRversion()), 'metafor', as.character(packageVersion('metafor')), '\n')
cases <- list()
for (method in c('FE','DL')) for (sampled in c(FALSE,TRUE)) {
  k <- if(sampled) 16 else 4
  g <- gosh(rma(rep(c(-.7,.1,.9,-.2),length.out=k), rep(c(.04,.09,.16,.0625),length.out=k),method=method),
            subsets=if(sampled) 73 else 2^k-1, seed=42, progbar=FALSE)
  for(axis in c('estimate','I2')) for(adjust in c(.5,1,2)) {
    x <- g$res[[axis]]
    d <- density(x,adjust=adjust)
    cases[[length(cases)+1]] <- list(method=method,sampled=sampled,axis=axis,values=x,adjust=adjust,x=d$x,y=d$y,bw=d$bw)
    # Execute the named oracle as well as its numerical density primitive.
    pdf(tempfile(fileext='.pdf'))
    plot(g,adjust=adjust,xhist=FALSE,yhist=FALSE)
    dev.off()
  }
}
for(x in list(rep(0,7),rep(-2,7),c(0,0,0,0,1),c(-1,1))) {
 d <- density(x)
 cases[[length(cases)+1]] <- list(values=x,adjust=1,x=d$x,y=d$y,bw=d$bw)
}
jsonlite::write_json(list(version=as.character(packageVersion('metafor')),cases=cases),
 'gosh/tests/fixtures/p32-density.json',digits=17,auto_unbox=TRUE,pretty=TRUE)
cat('Completed',length(cases),'density fixtures and plot.gosh.rma calls.\n')
cat('Default R invalid-value diagnostic:',tryCatch(density(c(1,2,NaN)),error=function(e) conditionMessage(e)), '\n')
