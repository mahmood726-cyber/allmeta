# Run from the repository root. Fixtures are synthetic inputs, not research results.
stopifnot(as.character(packageVersion('dosresmeta')) == '2.2.0',
          as.character(packageVersion('netmeta')) == '3.7.0')
library(jsonlite)
out <- 'nma-dose-response-app/tests/fixtures'
dir.create(out, showWarnings=FALSE)
save_fixture <- function(name, x) write_json(x, file.path(out, paste0(name,'.json')),
  auto_unbox=TRUE, digits=NA, pretty=TRUE, na='string', null='null')
d <- data.frame(TE=c(.1,.2,.3,.4,.5,.6),seTE=rep(.1,6),
 treat1=c('A','B','A','B','C','A'),treat2=c('B','A','B','C','D','D'),
 studlab=paste0('fixture',1:6),v=c(2,4,4,8,10,7))
n <- netmeta::netmeta(TE,seTE,treat1,treat2,studlab,data=d,sm='MD')
metadata <- list()
for (f in c('mean','sum','min','max','median','mode')) for(tie in c('first','last')) {
 y <- netmeta::netmatrix(n,v,func=f,ties.method=tie)
 metadata[[length(metadata)+1]] <- list(input=list(labels=rownames(y),
 rows=lapply(seq_len(nrow(d)),function(i) list(from=d$treat1[i],to=d$treat2[i],value=d$v[i])),
 func=f,ties=tie),values=unname(y))
}
# A tie demonstrates the benefit of making the choice explicit and repeatable.
d$v <- c(2,4,6,8,10,7)
n <- netmeta::netmeta(TE,seTE,treat1,treat2,studlab,data=d,sm='MD')
set.seed(610)
random <- replicate(40,netmeta::netmatrix(n,v)['A','B'])
save_fixture('parity-ties',list(random=random,first=netmeta::netmatrix(n,v,ties.method='first')['A','B'],
 last=netmeta::netmatrix(n,v,ties.method='last')['A','B']))
for(tie in c('first','last')) metadata[[length(metadata)+1]] <- list(input=list(labels=n$trts,
 rows=lapply(seq_len(nrow(d)),function(i) list(from=d$treat1[i],to=d$treat2[i],value=d$v[i])),func='mode',ties=tie),
 values=unname(netmeta::netmatrix(n,v,ties.method=tie)))
for(f in c('mean','mode')) {
 d$v <- c(NA,4,4,8,10,7)
 n <- netmeta::netmeta(TE,seTE,treat1,treat2,studlab,data=d,sm='MD')
 metadata[[length(metadata)+1]] <- list(input=list(labels=n$trts,
 rows=lapply(seq_len(nrow(d)),function(i) list(from=d$treat1[i],to=d$treat2[i],value=if(is.na(d$v[i])) NULL else d$v[i])),func=f,ties='first'),
 values=unname(netmeta::netmatrix(n,v,func=f,ties.method='first')))
}
levels <- c(2,4,7,8,10); labs <- c('two','four','seven','eight','ten')
metadata[[length(metadata)+1]] <- list(input=list(labels=n$trts,
 rows=lapply(seq_len(nrow(d)),function(i) list(from=d$treat1[i],to=d$treat2[i],value=if(is.na(d$v[i])) NULL else d$v[i])),
 func='mode',ties='first',levels=levels,valueLabels=labs),
 values=unname(netmeta::netmatrix(n,v,levels=levels,labels=labs,ties.method='first')))
save_fixture('parity-metadata',metadata)
refusals <- lapply(list(list(func='unknown'),list(ties.method='invalid'),list(var=rep('high',6))),function(a) {
 args <- list(x=n,var=d$v,ties.method='first')
 for(k in names(a)) args[[k]] <- a[[k]]
 list(options=a,error=tryCatch({do.call(netmeta::netmatrix,args);NULL},error=function(e) conditionMessage(e)))
})
stopifnot(all(vapply(refusals,function(x) !is.null(x$error),logical(1))))
save_fixture('parity-metadata-refusals',refusals)

cat('dosresmeta',as.character(packageVersion('dosresmeta')),'netmeta',as.character(packageVersion('netmeta')),'\n')
