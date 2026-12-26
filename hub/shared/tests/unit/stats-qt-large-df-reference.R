# Reference values of pt() and qt() from R 4.5.1 for shared/stats-qt.js (run in the folder of this file).
dfs <- c(0.5,1,2,3,10,100,1e3,1e4,1e5,1e6,1e7,1e8,1e9,1e10,1e11,1e12,1e13,1e14,1e15,1e16,1e20,1e100,1e300,Inf)
ts <- c(0.5,2,3,6,30); ps <- c(0.6,0.975,0.9999,1e-10)
out <- list()
for (df in dfs) { for (t in ts) out[[length(out)+1]] <- sprintf('{"f":"pt","x":%s,"df":%s,"v":%.17g}', format(t), if (is.finite(df)) format(df, scientific=TRUE) else '"Inf"', pt(t, df))
  for (p in ps) out[[length(out)+1]] <- sprintf('{"f":"qt","x":%s,"df":%s,"v":%.17g}', format(p, scientific=TRUE), if (is.finite(df)) format(df, scientific=TRUE) else '"Inf"', qt(p, df)) }
writeLines(paste0("[", paste(unlist(out), collapse=",\n"), "]"), "stats-qt-large-df-reference.json")
cat(R.version.string, length(out), "\n"); cat(qt(1e-300,3), pt(1e154,2), "\n")
