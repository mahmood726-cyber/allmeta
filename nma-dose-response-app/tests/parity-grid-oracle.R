# Synthetic network; run from repository root. No research identifiers or outcomes.
stopifnot(as.character(packageVersion('dosresmeta')) == '2.2.0',
          as.character(packageVersion('netmeta')) == '3.7.0')
library(netmeta)
n <- netmeta(c(.1,.2,.3,.15), rep(.2,4), c('A','B','A','A'),
             c('B','C','C','B'), studlab=paste0('synthetic-',1:4))
cases <- lapply(c(0,.5,1,2,4), function(size) {
  z <- netgraph(n, figure=FALSE, points=TRUE, cex.points=size,
                col.points='#abcdef', col='#123456', thickness='equal')
  list(style=list(nodeColor='#abcdef',edgeColor='#123456',nodeSize=size),
       nodes=z$nodes[,c('trts','cex','col')],
       edges=z$edges[,c('treat1','treat2','n.stud','col')])
})
jsonlite::write_json(cases,'nma-dose-response-app/tests/fixtures/parity-grid.json',
                    auto_unbox=TRUE, pretty=TRUE, digits=NA)
cat('dosresmeta',as.character(packageVersion('dosresmeta')),
    'netmeta',as.character(packageVersion('netmeta')),'\n')
cat('netgraph.netmeta: five node sizes, node/edge colours and study counts\n')
