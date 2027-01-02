# R side: meta::metabias Peters and Harbord on real 2x2 data (metadat). Output: 01_peters_harbord_R.csv
suppressMessages({library(meta)})
cat(R.version.string, "| meta", as.character(packageVersion("meta")), "\n")
out <- NULL
for (f in c("bcg_2x2.csv","yusuf1985_t6_2x2.csv","yusuf1985_t9_2x2.csv")) {
  d <- read.csv(f)
  m <- metabin(e1, n1, e2, n2, data = d, sm = "OR", method = "Inverse", incr = 0.5, studlab = study)
  for (mb in c("Peters","Harbord")) {
    r <- metabias(m, method.bias = mb, k.min = 3)
    out <- rbind(out, data.frame(data = f, method = mb, k = m$k, statistic = unname(r$statistic), df = unname(r$df), p = unname(r$pval)))
  }
}
print(out, digits = 12); write.csv(out, "01_peters_harbord_R.csv", row.names = FALSE)
