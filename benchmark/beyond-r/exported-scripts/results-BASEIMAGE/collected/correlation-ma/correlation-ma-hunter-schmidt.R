# Hunter-Schmidt meta-analysis exported from allmeta correlation-ma.
# Requires psychmeta: install.packages("psychmeta")
suppressPackageStartupMessages(library(psychmeta))
dat <- data.frame(
  label = c("Study A", "Study B", "Study C", "Study D", "Study E", "Study F", "Study G", "Study H"),
  r = c(0.45, 0.3, 0.55, 0.2, 0.38, 0.62, 0.28, 0.5),
  n = c(40, 55, 30, 80, 65, 25, 90, 45),
  stringsAsFactors = FALSE)
ma <- ma_r(rxyi = r, n = n, data = dat, ma_method = "bb")
print(ma$meta_tables[[1]]$barebones)
