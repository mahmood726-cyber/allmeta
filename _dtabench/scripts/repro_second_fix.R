## re-checks of D10 (distr="normal") and B25 (warning raised at render time, not build time)
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
suppressPackageStartupMessages({library(diagmeta); library(ggplot2)})
data(Schneider2017, package = "diagmeta"); S <- Schneider2017
out <- NULL
for (dist in c("logistic", "normal")) for (mod in c("CI","DI","CS","DS","CICS","DICS","CIDS","DIDS")) {
  f <- try_(suppressWarnings(diagmeta(tpos, fpos, tneg, fneg, cutpoint, studlab = paste(author, year), data = S, distr = dist, equalvar = TRUE, model = mod, silent = TRUE)))
  out <- rbind(out, data.frame(distr = dist, model = mod, AUC = if (is_err(f)) NA else f$AUC, AIC = if (is_err(f)) NA else f$AIC))
}
print(out)
write.csv(out, file.path(BENCH, "results", "D10_equalvar_models.csv"), row.names = FALSE)
set.seed(1); x <- rbeta(6000, 40, 1.2); bw <- 0.03
gp <- ggplot(data.frame(v = x), aes(x = v)) + geom_histogram(colour = "black", binwidth = bw) + xlim(0, 1)
w <- NULL; pdf(NULL); withCallingHandlers(print(gp), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") }); dev.off()
cat("B25 render warnings:", paste(w, collapse = " | "), "\n")
bd <- layer_data(gp); cat("bars:", nrow(bd), " bar xmin range:", range(bd$xmin), " last bars xmax:", tail(bd$xmax, 2), "\n")
