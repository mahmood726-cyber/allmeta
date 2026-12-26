# Run from the repository root. Fixtures are synthetic inputs, not research results.
stopifnot(as.character(packageVersion('dosresmeta')) == '2.2.0',
          as.character(packageVersion('netmeta')) == '3.7.0')
library(jsonlite)
out <- 'nma-dose-response-app/tests/fixtures'
dir.create(out, showWarnings=FALSE)
save_fixture <- function(name, x) write_json(x, file.path(out, paste0(name,'.json')),
  auto_unbox=TRUE, digits=NA, pretty=TRUE, na='string')
graphs <- list(list(labels=c('A','B','C','D'),edges=list(c('A','B'),c('B','C'))),
 list(labels=c('D','C','B','A'),edges=list(c('A','B'),c('B','C'),c('C','D'),c('D','A'),c('A','B'))),
 list(labels=c('A','B','C'),edges=list(c('A','B'))))
distance <- lapply(graphs,function(g) {
 a <- matrix(0,length(g$labels),length(g$labels),dimnames=list(g$labels,g$labels))
 for(e in g$edges) { a[e[1],e[2]] <- a[e[1],e[2]]+1; a[e[2],e[1]] <- a[e[2],e[1]]+1 }
 list(input=g,values=unname(as.matrix(netmeta::netdistance(a))))
})
save_fixture('parity-distance',distance)

cat('dosresmeta',as.character(packageVersion('dosresmeta')),'netmeta',as.character(packageVersion('netmeta')),'\n')
