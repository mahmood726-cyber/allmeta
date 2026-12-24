s7 <- data.frame(e1=c(5,0,21,7,7,6,9,14,9),n1=c(55,78,95,100,168,96,125,107,82),e2=c(62,5,22,0,20,3,25,10,18),n2=c(183,20,114,171,78,30,186,145,199))
s8 <- data.frame(e1=c(6,0,30,7,58,0,3,4,21,4,2,2,7,46),n1=c(55,160,91,156,190,18,97,23,138,82,74,28,36,191),e2=c(3,4,8,0,19,0,22,3,3,56,14,28,11,6),n2=c(10,194,104,150,161,59,152,60,76,181,70,130,128,113))
s9 <- data.frame(e1=c(13,0,87,4,3,4),n1=c(55,52,87,23,23,129),e2=c(0,11,95,0,10,29),n2=c(28,178,95,128,55,89))
suppressMessages(library(meta))
for (id in c('s7','s8','s9')) { x <- get(id)
  drop <- (x$e1 + x$e2 == 0) | (x$e1 == x$n1 & x$e2 == x$n2); x <- x[!drop, ]
  m <- metabin(e1, n1, e2, n2, data = x, sm = 'OR', method = 'Inverse', method.tau = 'DL')
  for (mb in c('Egger','Begg','Peters','Harbord','Schwarzer','Macaskill','Deeks','Pustejovsky')) {
    r <- tryCatch(metabias(m, method.bias = mb, k.min = 3), error = function(e) NULL)
    if (is.null(r) || is.null(r$statistic)) cat(id, mb, 'NA\n') else cat(id, mb, sprintf('%.10f %.10f', r$statistic, r$pval), '\n') }
  a <- metabin(e1, n1, e2, n2, data = x, sm = 'ASD', method.tau = 'DL'); r <- metabias(a, method.bias = 'Egger', k.min = 3)
  cat(id, 'Rucker', sprintf('%.10f %.10f', r$statistic, r$pval), '\n') }
