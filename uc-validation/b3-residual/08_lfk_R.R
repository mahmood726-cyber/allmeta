# R side for the LFK index: (1) metasens::lfkindex (the package), (2) an independent re-implementation of the published recipe.
suppressMessages(library(metasens))
cat(R.version.string, "| metasens", as.character(packageVersion("metasens")), "\n")
lfk_indep <- function(te, se) {
  # INDEPENDENT R IMPLEMENTATION, NOT A PACKAGE: the recipe of Furuya-Kanamori, Barendregt & Doi (2018) written out with
  # cumsum/vectorised steps (the package uses a loop). Steps: sort by effect; relative precision N_i = 100*max(var)/var_i;
  # mid-rank of the cumulative precision; percentile = (mid - 0.5)/sum(N); Z = qnorm(percentile); reference effect = effect at
  # the smallest |Z|; the doi-plot asymmetry is the summed vertical gap between Z and the straight line that joins the
  # extremes (slope (Zmax - Zmin)/range(effect - ref)); LFK = 5/(2K) times that sum.
  o <- order(te); te <- te[o]; se <- se[o]; v <- se^2; N <- 100 * max(v)/v
  mid <- cumsum(N) - N/2 + c(0, head(N, -1)) * 0   # = N1/2, then + (N[i-1]+N[i])/2
  z <- qnorm((mid - 0.5)/sum(N)); ref <- te[which.min(abs(z))]
  slope <- (max(z) - min(z)) / (max(te - ref) - min(te - ref))
  5/(2 * length(te)) * sum(z + slope * (te - ref))
}
out <- NULL
for (f in c("hackshaw1998.csv", "bcg_logrr.csv")) {
  d <- read.csv(f); for (n in c(nrow(d), 12)) { dd <- d[seq_len(n), ]
    x <- lfkindex(dd$yi, dd$sei)
    out <- rbind(out, data.frame(data = sub("\\.csv", "", f), k = n, lfkindex_metasens = x$lfkindex, interpretation = x$interpretation, independent_R_recipe = lfk_indep(dd$yi, dd$sei)))
  } }
print(out, digits = 8); write.csv(out, "08_lfk_R.csv", row.names = FALSE)
