# Synthetic software fixtures, not research findings. Run from repository root.
suppressPackageStartupMessages(library(metafor))
stopifnot(as.character(packageVersion('metafor')) == '5.2.1')
cat('R', as.character(getRversion()), 'metafor', as.character(packageVersion('metafor')), '\n')
cases <- list()
for (method in c('FE','DL')) for (sampled in c(FALSE,TRUE)) {
 k <- if(sampled) 16 else 4
 g <- gosh(rma(rep(c(-.7,.1,.9,-.2),length.out=k),rep(c(.04,.09,.16,.0625),length.out=k),method=method),
           subsets=if(sampled) 79 else 2^k-1,seed=42,progbar=FALSE)
 for (axis in c('estimate','I2','QE','H2',if(method=='DL') c('tau2','tau'))) for(out in c(1,2.5,k)) {
  selected <- round(out)
  v <- g$res[[axis]]
  h <- hist(v,plot=FALSE)
  groups <- lapply(c(FALSE,TRUE),function(include) {
   a <- v[g$incl[,selected]==include]
   hh <- hist(a,breaks=h$breaks,plot=FALSE)
   d <- density(a)
   list(included=include,n=length(a),counts=hh$counts,density=hh$density,x=d$x,y=d$y,bw=d$bw)
  })
  rows <- lapply(seq_len(nrow(g$res)),function(i) list(members=which(g$incl[i,]),value=v[i]))
  cases[[length(cases)+1]] <- list(method=method,sampled=sampled,k=k,axis=axis,out=out,selected=selected,rows=rows,breaks=h$breaks,groups=groups)
  pdf(tempfile(fileext='.pdf'))
  plot(g,out=out,het=if(axis=='estimate') 'I2' else axis,xhist=TRUE,yhist=TRUE)
  dev.off()
 }
}
pdf(tempfile(fileext='.pdf'))
invalid <- lapply(c(0,99),function(out) list(out=out,error=tryCatch({plot(g,out=out);''},error=function(e) conditionMessage(e))))
dev.off()
jsonlite::write_json(list(version=as.character(packageVersion('metafor')),cases=cases,invalid=invalid),
 'gosh/tests/fixtures/p33-split.json',digits=17,auto_unbox=TRUE,pretty=TRUE)
cat('Completed',length(cases),'split fixtures and plot.gosh.rma calls.\n')
cat('Default R invalid study diagnostic:',invalid[[2]]$error,'\n')
