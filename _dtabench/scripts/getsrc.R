.libPaths(c("F:/claude-temp/dtabench/rlib", .libPaths()))
options(repos=c(CRAN="https://cloud.r-project.org"))
for (p in c("mada","bamdit","diagmeta")) { f <- download.packages(p, "F:/claude-temp/dtabench/src", type="source")[,2]; untar(f, exdir="F:/claude-temp/dtabench/src") }
