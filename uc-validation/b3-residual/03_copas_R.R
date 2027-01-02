# R side: metasens::copas on dat.hackshaw1998 (REML, ngrid 20, sign.rsb 0.1): the orthogonal-line sensitivity rows
# and the full gamma0 x gamma1 TE.contour grid (400 profile-ML estimates). Output: 03_copas_R_line.csv, 03_copas_R_grid.csv
suppressMessages({library(meta); library(metasens)})
cat(R.version.string, "| meta", as.character(packageVersion("meta")), "| metasens", as.character(packageVersion("metasens")), "\n")
d <- read.csv("hackshaw1998.csv")
m <- metagen(d$yi, d$sei, method.tau = "REML")
f <- copas(m, ngrid = 20, sign.rsb = 0.1)
line <- data.frame(publprob = f$publprob, TE = f$TE.slope, seTE = f$seTE.slope, lower = f$lower.slope, upper = f$upper.slope,
                   rho = f$rho.slope, tau = f$tau.slope, pval.rsb = f$pval.rsb, N.unpubl = f$N.unpubl)
print(line, digits = 10)
cat(sprintf("main: TE.adjust %.12g  pval.rsb.adj %.12g  N.unpubl.adj %.12g  slope %.12g\n", f$TE.adjust, f$pval.rsb.adj, f$N.unpubl.adj, f$slope))
write.csv(line, "03_copas_R_line.csv", row.names = FALSE)
g <- expand.grid(i = seq_along(f$gamma0), j = seq_along(f$gamma1))
g$gamma0 <- f$gamma0[g$i]; g$gamma1 <- f$gamma1[g$j]; g$TE <- f$TE.contour[cbind(g$i, g$j)]
cat("grid dim", dim(f$TE.contour), " finite cells:", sum(is.finite(g$TE)), "\n")
write.csv(g, "03_copas_R_grid.csv", row.names = FALSE)
