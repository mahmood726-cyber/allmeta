# Export real published 2x2 data sets from metadat for the page (events1, n1, events2, n2).
suppressMessages({library(metadat); library(metafor)})
w <- function(d, nm) write.csv(d, nm, row.names = FALSE)
b <- dat.bcg
w(data.frame(study=paste(b$author,b$year), e1=b$tpos, n1=b$tpos+b$tneg, e2=b$cpos, n2=b$cpos+b$cneg), "bcg_2x2.csv")
y <- dat.yusuf1985
for (tb in c("6","9")) { z <- y[y$table == tb, ]; z <- z[complete.cases(z[, c("ai","n1i","ci","n2i")]), ]
  w(data.frame(study=paste(z$trial, z$id), e1=z$ai, n1=z$n1i, e2=z$ci, n2=z$n2i), paste0("yusuf1985_t", tb, "_2x2.csv")) }
# generic yi/sei set from the BCG vaccine trials (log risk ratio), for LFK and registry-pubbias
e <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
write.csv(data.frame(study = paste(dat.bcg$author, dat.bcg$year), yi = as.numeric(e$yi), sei = sqrt(as.numeric(e$vi))), "bcg_logrr.csv", row.names = FALSE)
