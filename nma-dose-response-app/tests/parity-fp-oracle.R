# Run from the repository root. Fixtures are synthetic inputs, not research results.
stopifnot(as.character(packageVersion('dosresmeta')) == '2.2.0',
          as.character(packageVersion('netmeta')) == '3.7.0')
library(jsonlite)
out <- 'nma-dose-response-app/tests/fixtures'
dir.create(out, showWarnings=FALSE)
save_fixture <- function(name, x) write_json(x, file.path(out, paste0(name,'.json')),
  auto_unbox=TRUE, digits=NA, pretty=TRUE, na='string')
capture <- function(a) tryCatch({
  y <- do.call(dosresmeta::fracpol, a)
  list(input=a, values=unname(y), scaling=attr(y,'scaling'))
}, error=function(e) list(input=a, error=conditionMessage(e)))
fp <- list()
for (p in list(c(1,1),c(0,0),c(-2,.5),c(0,3),c(.5,.5),c(1.3,-.7))) {
  for (x in list(c(0,1,10),c(-5,0,5),c(.1,.2,.4),c(1,10,100)))
    fp[[length(fp)+1]] <- capture(list(x=x,p=p))
  fp[[length(fp)+1]] <- capture(list(x=c(-1,2,9),p=p,shift=2,scale=3))
  fp[[length(fp)+1]] <- capture(list(x=c(1,2,9),p=p,shift=100,scale=8,scaling=FALSE))
}
for(a in list(list(x=c(0,1),p=c(0,1),scaling=FALSE),
 list(x=c(1,2),p=c(1)),list(x=c(1,2),p=c(1,2,3)),
 list(x=c(-1,2),p=c(.5,1),shift=0),list(x=c(1,2),p=c(1,2),scale=0),
 list(x=c(0,0),p=c(1,1)),list(x=c(1,2),p=c(1,2),scale=-1))) fp[[length(fp)+1]] <- capture(a)
save_fixture('parity-fp',fp)

cat('dosresmeta',as.character(packageVersion('dosresmeta')),'netmeta',as.character(packageVersion('netmeta')),'\n')
